import { describe, it, expect } from 'vitest';
import {
  pathLength,
  applySwap,
  canRearrange,
  validateSwap,
  trySwap,
  createRearrangeState,
  REARRANGE_DEFAULTS,
} from '../src/world/Rearrange.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

const cell = (cx, cz) => ({ cx, cz });

// A 14 x 3 corridor: one open row between two wall rows.
const LINE = [
  '##############',
  '#............#',
  '##############',
];

// Two rooms with no way between them.
const SPLIT = [
  '#######',
  '#..#..#',
  '#######',
];

// A 20 x 5 floor: a long main corridor with a parallel detour underneath.
const ROOM = [
  '####################',
  '#..................#',
  '#.################.#',
  '#..................#',
  '####################',
];

// A short route (5 cells) with a long way round: blocking it makes the path
// 9 cells, which is 1.8 times the old one — over the 1.6 limit.
const RATIO = [
  '################',
  '#......#.......#',
  '#.####.#.#######',
  '#..............#',
  '################',
];

describe('pathLength', () => {
  it('counts the cells on the shortest route', () => {
    expect(pathLength(LINE, cell(1, 1), cell(5, 1))).toBe(4);
    expect(pathLength(LINE, cell(1, 1), cell(1, 1))).toBe(0);
  });

  it('is Infinity when there is no route, or a cell is solid', () => {
    expect(pathLength(SPLIT, cell(1, 1), cell(5, 1))).toBe(Infinity);
    expect(pathLength(LINE, cell(1, 1), cell(3, 0))).toBe(Infinity);
  });

  it('walks the real floor layout from spawn to the far corner', () => {
    // FLOOR_1: the top-left room to the bottom-right room is 9 + 20 cells
    // of corridor away at most; just check the route is open and symmetric.
    const from = cell(2, 1);
    const to = cell(21, 14);
    const there = pathLength(FLOOR_1, from, to);
    expect(Number.isFinite(there)).toBe(true);
    expect(there).toBe(pathLength(FLOOR_1, to, from));
  });
});

describe('applySwap', () => {
  it('returns a new grid and never mutates the input', () => {
    const before = LINE.slice();
    const after = applySwap(LINE, cell(3, 0), cell(3, 1));
    expect(after).not.toBe(LINE);
    expect(LINE).toEqual(before);
    expect(after[1][3]).toBe('#');
    expect(after[0][3]).toBe('.');
  });
});

describe('validateSwap', () => {
  it('accepts a swap that keeps the route open and short enough', () => {
    const result = validateSwap(ROOM, cell(1, 1), cell(18, 1), cell(10, 0), cell(10, 1));
    expect(result.ok).toBe(true);
    expect(result.oldLength).toBe(17);
    expect(result.newLength).toBe(21);
    expect(result.newLength).toBeLessThanOrEqual(result.oldLength * 1.6);
  });

  it('rejects a swap that blocks the only route', () => {
    const result = validateSwap(LINE, cell(1, 1), cell(12, 1), cell(8, 0), cell(8, 1));
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('swap blocks the route');
    expect(pathLength(applySwap(LINE, cell(8, 0), cell(8, 1)), cell(1, 1), cell(12, 1))).toBe(Infinity);
  });

  it('rejects a swap that makes the route longer than 1.6 times the old one', () => {
    const result = validateSwap(RATIO, cell(1, 1), cell(6, 1), cell(5, 0), cell(5, 1));
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('route too long');
    expect(REARRANGE_DEFAULTS.maxPathRatio).toBe(1.6);
    // the swap is legal geometry, it is the ratio that stops it
    expect(pathLength(RATIO, cell(1, 1), cell(6, 1))).toBe(5);
    expect(pathLength(applySwap(RATIO, cell(5, 0), cell(5, 1)), cell(1, 1), cell(6, 1))).toBe(9);
    expect(9 / 5).toBeGreaterThan(1.6);
  });

  it('rejects a swap within 8 m of the player', () => {
    // cells are 2 m, so 8 m is 4 cells away from both swapped cells
    const close = validateSwap(ROOM, cell(1, 1), cell(18, 1), cell(3, 0), cell(3, 1));
    expect(close.ok).toBe(false);
    expect(close.reason).toBe('too close to the player');
    expect(REARRANGE_DEFAULTS.minPlayerDistance).toBe(8);
    expect(REARRANGE_DEFAULTS.cellSize).toBe(2);
  });

  it('rejects a swap that changes nothing', () => {
    expect(validateSwap(ROOM, cell(1, 1), cell(18, 1), cell(10, 0), cell(11, 0)).reason).toBe('noop');
  });
});

describe('cooldown and cap', () => {
  it('allows one swap every 20 s', () => {
    const state = createRearrangeState();
    expect(state.cooldownSeconds).toBe(20);
    expect(canRearrange(ROOM, cell(1, 1), cell(18, 1), 0, state)).toBe(true);

    const first = trySwap(ROOM, cell(1, 1), cell(18, 1), 0, state);
    expect(first.swapped).toBe(true);
    expect(state.swaps).toBe(1);

    expect(canRearrange(first.grid, cell(1, 1), cell(18, 1), 19.9, state)).toBe(false);
    expect(state.cooldownRemaining(19.9)).toBeCloseTo(0.1, 6);
    expect(trySwap(first.grid, cell(1, 1), cell(18, 1), 19.9, state).swapped).toBe(false);

    expect(canRearrange(first.grid, cell(1, 1), cell(18, 1), 20, state)).toBe(true);
    expect(state.cooldownRemaining(20)).toBe(0);
  });

  it('stops after 12 swaps on a floor', () => {
    const state = createRearrangeState();
    expect(state.maxSwaps).toBe(12);
    expect(REARRANGE_DEFAULTS.maxSwapsPerFloor).toBe(12);

    for (let i = 0; i < 12; i++) state.record(i * 20);
    expect(state.swaps).toBe(12);
    expect(state.cooldownRemaining(1000)).toBe(Infinity);
    expect(canRearrange(ROOM, cell(1, 1), cell(18, 1), 1000, state)).toBe(false);
    expect(trySwap(ROOM, cell(1, 1), cell(18, 1), 1000, state).swapped).toBe(false);
  });

  it('refuses when there is no route to the objective at all', () => {
    const state = createRearrangeState();
    expect(canRearrange(SPLIT, cell(1, 1), cell(5, 1), 0, state)).toBe(false);
  });
});

describe('trySwap', () => {
  it('finds a legal swap deterministically and applies it', () => {
    const state = createRearrangeState();
    const result = trySwap(ROOM, cell(1, 1), cell(18, 1), 0, state);
    expect(result.swapped).toBe(true);
    expect(result.newLength).toBeLessThanOrEqual(result.oldLength * 1.6);

    // the route is still open, and the swap really happened
    expect(Number.isFinite(pathLength(result.grid, cell(1, 1), cell(18, 1)))).toBe(true);
    expect(result.grid).not.toEqual(ROOM);
    expect(pathLength(result.grid, cell(1, 1), cell(18, 1))).toBe(result.newLength);

    // the same inputs pick the same cells
    const again = trySwap(ROOM, cell(1, 1), cell(18, 1), 0, createRearrangeState());
    expect(again.a).toEqual(result.a);
    expect(again.b).toEqual(result.b);
  });
});
