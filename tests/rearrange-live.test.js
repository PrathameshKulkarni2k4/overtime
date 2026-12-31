import { describe, it, expect } from 'vitest';
import { CONFIG } from '../src/config.js';
import { FLOORS } from '../src/world/World.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';
import { createRearrangeState, pathLength, trySwap } from '../src/world/Rearrange.js';
import {
  cellKey,
  cellOfPoint,
  protectedCells,
  rearrangeStep,
  rearrangesOnFloor,
  trySwapGuarded,
} from '../src/world/RearrangeGuard.js';
import { collides, moveWithCollision } from '../src/world/Collision.js';
import { createTaskSystem } from '../src/systems/TaskSystem.js';

const CELL = CONFIG.cell;
const cell = (cx, cz) => ({ cx, cz });

// A room split in two by a wall down column 5. The player stands at the left
// bottom, the objective at the left top, so the route never crosses the wall.
const ROOM = [
  '##############',
  '#....#.......#',
  '#....#.......#',
  '#....#.......#',
  '##############',
];

// One wall column with an open room either side: two legal swaps, both into
// column 6.
const HALL = [
  '##########',
  '#....#...#',
  '#....#...#',
  '##########',
];

const PLAYER = cell(1, 3);
const OBJECTIVE = cell(1, 1);

/** The cells the game needs walkable on a floor, from its own layout meta. */
function sourcesFor(floorNumber, playerCell, managerCell) {
  const entry = FLOORS[floorNumber];
  return {
    lift: entry.lift,
    hides: entry.hides,
    taskObject: entry.task,
    player: playerCell,
    manager: managerCell,
    patrol: entry.patrol,
  };
}

describe('rearrange: the protected cells', () => {
  it('collects the lift, the hiding spots, the task object, the player, the Manager and the patrol', () => {
    const keys = protectedCells({
      lift: cell(3, 2),
      hides: [cell(19, 2), cell(3, 13)],
      taskObject: cell(4, 4),
      player: cell(9, 9),
      manager: cell(2, 7),
      patrol: [cell(11, 12), cell(20, 12)],
    });
    expect(keys.has(cellKey(cell(3, 2)))).toBe(true);
    expect(keys.has(cellKey(cell(19, 2)))).toBe(true);
    expect(keys.has(cellKey(cell(3, 13)))).toBe(true);
    expect(keys.has(cellKey(cell(4, 4)))).toBe(true);
    expect(keys.has(cellKey(cell(9, 9)))).toBe(true);
    expect(keys.has(cellKey(cell(2, 7)))).toBe(true);
    expect(keys.has(cellKey(cell(11, 12)))).toBe(true);
    expect(keys.size).toBe(8);
  });

  it('never lands a wall on a protected cell', () => {
    // The rule's own first pick is the wall at (5,1) with the open (6,1).
    const plain = trySwap(ROOM, PLAYER, OBJECTIVE, 0, createRearrangeState(CONFIG.rearrange), CONFIG.rearrange);
    expect(plain.swapped).toBe(true);
    expect(plain.b).toEqual(cell(6, 1));

    // Protect that cell: the guard must refuse it and take the next legal one.
    const state = createRearrangeState(CONFIG.rearrange);
    const guarded = trySwapGuarded(
      ROOM, PLAYER, OBJECTIVE, 0, state, CONFIG.rearrange, protectedCells({ player: cell(6, 1) }),
    );
    expect(guarded.swapped).toBe(true);
    expect(guarded.b).not.toEqual(cell(6, 1));
    expect(guarded.b).toEqual(cell(6, 2));
    expect(state.swaps).toBe(1);
  });

  it('refuses every swap when each candidate cell is protected, and spends no cooldown', () => {
    const state = createRearrangeState(CONFIG.rearrange);
    const keys = protectedCells({ hides: [cell(6, 1), cell(6, 2)] });
    const result = trySwapGuarded(HALL, cell(1, 1), cell(3, 1), 0, state, CONFIG.rearrange, keys);
    expect(result.swapped).toBe(false);
    expect(result.reason).toBe('no safe swap');
    expect(state.swaps).toBe(0);
    expect(state.canSwap(0)).toBe(true);
  });

  it('keeps the lift, a hiding spot and a patrol waypoint out of the walls on the real floor 2', () => {
    const entry = FLOORS[2];
    const playerCell = entry.lift;
    const objectiveCell = cellOfPoint(CONFIG.props.printer, CELL);
    const state = createRearrangeState(CONFIG.rearrange);
    const sources = sourcesFor(2, playerCell, entry.patrol[0]);
    const keys = protectedCells(sources);

    const result = rearrangeStep(entry.map, 2, playerCell, objectiveCell, 0, state, sources, CONFIG);
    expect(result.swapped).toBe(true);
    expect(keys.has(cellKey(result.b))).toBe(false);
    expect(keys.has(cellKey(result.a))).toBe(false);
    // The route the swap was validated against is still open.
    expect(Number.isFinite(pathLength(result.grid, playerCell, objectiveCell))).toBe(true);
  });
});

describe('rearrange: the grid the player collides against', () => {
  it('moves the wall in the grid the collision helper reads', () => {
    const state = createRearrangeState(CONFIG.rearrange);
    const result = trySwapGuarded(
      ROOM, PLAYER, OBJECTIVE, 0, state, CONFIG.rearrange, protectedCells({ player: cell(6, 1) }),
    );
    expect(result.swapped).toBe(true);
    const a = result.a; // the wall cell
    const b = result.b; // the cell the wall moved to
    const ax = (a.cx + 0.5) * CELL;
    const az = (a.cz + 0.5) * CELL;
    const bx = (b.cx + 0.5) * CELL;
    const bz = (b.cz + 0.5) * CELL;

    // Before: b is open, a is solid.
    expect(collides(ROOM, CELL, bx, bz, CONFIG.player.radius)).toBe(false);
    expect(collides(ROOM, CELL, ax, az, CONFIG.player.radius)).toBe(true);
    // After: the wall stands where the floor was, and the old cell is open.
    expect(collides(result.grid, CELL, bx, bz, CONFIG.player.radius)).toBe(true);
    expect(collides(result.grid, CELL, ax, az, CONFIG.player.radius)).toBe(false);
  });

  it('blocks the player walking into the new wall and lets them into the old one', () => {
    const state = createRearrangeState(CONFIG.rearrange);
    const result = trySwapGuarded(
      ROOM, PLAYER, OBJECTIVE, 0, state, CONFIG.rearrange, protectedCells({ player: cell(6, 1) }),
    );
    expect(result.swapped).toBe(true);
    const b = result.b;
    const a = result.a;

    // The player stands in the cell the wall just left, and walks right.
    const pos = { x: (a.cx + 0.5) * CELL, z: (a.cz + 0.5) * CELL };
    moveWithCollision(result.grid, CELL, pos, CELL, 0, CONFIG.player.radius);
    expect(pos.x).toBe((a.cx + 0.5) * CELL); // blocked by the wall now in b

    // On the old grid the same step was free.
    const before = { x: pos.x, z: pos.z };
    moveWithCollision(ROOM, CELL, before, CELL, 0, CONFIG.player.radius);
    expect(before.x).toBeGreaterThan(pos.x);
    expect(b.cx).toBe(a.cx + 1);
  });
});

describe('rearrange: which floors rearrange', () => {
  it('never rearranges floor 1, the safe hub', () => {
    expect(rearrangesOnFloor(1, CONFIG)).toBe(false);
    for (const floor of [2, 3, 4, 5]) expect(rearrangesOnFloor(floor, CONFIG)).toBe(true);

    const entry = FLOORS[1];
    const playerCell = entry.lift;
    const objectiveCell = cellOfPoint(CONFIG.props.printer, CELL);
    const state = createRearrangeState(CONFIG.rearrange);
    const sources = sourcesFor(1, playerCell, entry.patrol[0]);
    const result = rearrangeStep(FLOOR_1, 1, playerCell, objectiveCell, 0, state, sources, CONFIG);

    expect(result.swapped).toBe(false);
    expect(result.reason).toBe('floor does not rearrange');
    expect(state.swaps).toBe(0);
    expect(result.grid).toBeUndefined();
  });

  it('does rearrange floor 2 once the cooldown has run out', () => {
    const entry = FLOORS[2];
    const state = createRearrangeState(CONFIG.rearrange);
    const sources = sourcesFor(2, entry.lift, entry.patrol[0]);
    const objectiveCell = cellOfPoint(CONFIG.props.printer, CELL);
    const result = rearrangeStep(entry.map, 2, entry.lift, objectiveCell, 0, state, sources, CONFIG);
    expect(result.swapped).toBe(true);
  });
});

describe('rearrange: the cooldown across frames', () => {
  it('holds for 20 s of game time and lets the next swap through after it', () => {
    const state = createRearrangeState(CONFIG.rearrange);
    const keys = protectedCells({ player: cell(6, 1) });
    let grid = ROOM;
    const step = (now) => {
      const result = trySwapGuarded(grid, PLAYER, OBJECTIVE, now, state, CONFIG.rearrange, keys);
      if (result.swapped) grid = result.grid; // the floor keeps the wall it moved
      return result;
    };

    const first = step(0);
    expect(first.swapped).toBe(true);
    expect(state.swaps).toBe(1);

    // Frames 1 s, 5 s and 19 s later: nothing moves, and the state is untouched.
    for (const now of [1, 5, 19]) {
      const later = step(now);
      expect(later.swapped).toBe(false);
      expect(later.reason).toBe('not now');
    }
    expect(state.swaps).toBe(1);

    // At 20 s the next swap is allowed, and it moves a different wall.
    const next = step(CONFIG.rearrange.cooldownSeconds);
    expect(next.swapped).toBe(true);
    expect(next.grid).not.toEqual(first.grid);
    expect(state.swaps).toBe(2);
  });

  it('stops after maxSwapsPerFloor swaps on one floor', () => {
    const state = createRearrangeState({ ...CONFIG.rearrange, maxSwapsPerFloor: 1 });
    const keys = protectedCells({ player: cell(6, 1) });
    expect(trySwapGuarded(ROOM, PLAYER, OBJECTIVE, 0, state, CONFIG.rearrange, keys).swapped).toBe(true);
    const again = trySwapGuarded(ROOM, PLAYER, OBJECTIVE, 100, state, CONFIG.rearrange, keys);
    expect(again.swapped).toBe(false);
  });
});

describe('rearrange: the objective cell', () => {
  it('is the task origin in metres, converted with CONFIG.cell', () => {
    expect(cellOfPoint(CONFIG.props.printer, CELL)).toEqual(cell(12, 13)); // 25, 27
    expect(cellOfPoint({ x: 16, z: 26 }, CELL)).toEqual(cell(8, 13));
    expect(cellOfPoint({ x: 0, z: 0 }, CELL)).toEqual(cell(0, 0));
    expect(cellOfPoint({ x: CELL, z: CELL }, CELL)).toEqual(cell(1, 1));
  });

  it('is the cell of the current task origin the task system holds', () => {
    const tasks = createTaskSystem(CONFIG);
    const origin = tasks.task.origin;
    expect(origin).toEqual({ x: CONFIG.props.printer.x, z: CONFIG.props.printer.z }); // the printer, the first task
    const objectiveCell = cellOfPoint(origin, CELL);
    expect(objectiveCell).toEqual(cell(12, 13));
    // The centre of that cell is inside the cell, and the round trip is stable.
    const centre = { x: (objectiveCell.cx + 0.5) * CELL, z: (objectiveCell.cz + 0.5) * CELL };
    expect(cellOfPoint(centre, CELL)).toEqual(objectiveCell);
    expect(centre.x).toBeGreaterThan(origin.x - CELL);
  });
});
