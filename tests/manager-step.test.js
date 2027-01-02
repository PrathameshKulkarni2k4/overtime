import { describe, it, expect } from 'vitest';
import {
  SIDE_HOLD_SECONDS,
  newSideMemory,
  stepAround,
  tickSideMemory,
} from '../src/entities/ManagerStep.js';
import { collides } from '../src/world/Collision.js';

/** Q6 — the greedy side-step itself (src/entities/ManagerStep.js). */

const GRID = [
  '##################',
  '#................#',
  '#................#',
  '#................#',
  '#................#',
  '#................#',
  '#................#',
  '#................#',
  '#................#',
  '##################',
];

/** One open corridor with a wall above and below it. */
const CORRIDOR = [
  '##########',
  '#........#',
  '##########',
];

const CELL = 2;
const RADIUS = 0.35;
const STEP = 0.05;

describe('stepAround — the side-step', () => {
  it('walks the straight step when nothing is in the way', () => {
    const pos = { x: 7, z: 11 };
    const memory = newSideMemory();
    const res = stepAround(GRID, CELL, pos, 1, 0, STEP, RADIUS, null, memory);
    expect(res.sidestepped).toBe(false);
    expect(res.moved).toBe(true);
    expect(pos.x).toBeCloseTo(7 + STEP, 9);
    expect(pos.z).toBeCloseTo(11, 9);
    expect(memory.side).toBe(0);
  });

  it('steps along the perpendicular when furniture is in the way', () => {
    const blocked = new Set(['5,5']);        // cell (5,5) spans x 10..12, z 10..12
    const pos = { x: 9.6, z: 11 };
    const memory = newSideMemory();
    const res = stepAround(GRID, CELL, pos, 1, 0, STEP, RADIUS, blocked, memory);
    expect(res.sidestepped).toBe(true);
    expect(Math.abs(res.side)).toBe(1);
    expect(pos.x).toBeCloseTo(9.6, 9);                      // no headway east
    expect(Math.abs(pos.z - 11)).toBeCloseTo(STEP, 9);       // one step to the side
    expect(memory.side).toBe(res.side);
    expect(memory.hold).toBe(SIDE_HOLD_SECONDS);
  });

  it('keeps the same side on the next frame while the hold runs', () => {
    const blocked = new Set(['5,5']);
    const pos = { x: 9.6, z: 11 };
    const memory = newSideMemory();
    const first = stepAround(GRID, CELL, pos, 1, 0, STEP, RADIUS, blocked, memory);
    const second = stepAround(GRID, CELL, pos, 1, 0, STEP, RADIUS, blocked, memory);
    expect(second.side).toBe(first.side);
    expect(second.sidestepped).toBe(true);
  });

  it('forgets the side when the hold runs out', () => {
    const memory = { side: -1, hold: SIDE_HOLD_SECONDS };
    tickSideMemory(memory, SIDE_HOLD_SECONDS / 2);
    expect(memory.side).toBe(-1);
    tickSideMemory(memory, SIDE_HOLD_SECONDS);
    expect(memory.side).toBe(0);
    expect(memory.hold).toBe(0);
  });

  it('never puts him inside the furniture cell or a wall, whatever the heading', () => {
    const blocked = new Set(['5,5', '6,6']);
    const memory = newSideMemory();
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      const pos = { x: 9.6, z: 11 };
      for (let i = 0; i < 200; i++) {
        stepAround(GRID, CELL, pos, Math.cos(ang), Math.sin(ang), STEP, RADIUS, blocked, memory);
        expect(collides(GRID, CELL, pos.x, pos.z, RADIUS, blocked)).toBe(false);
      }
    }
  });

  it('does not step around a wall: a wall stops the straight step as before', () => {
    const pos = { x: 33.6, z: 3 };           // up against the east wall of the map
    const memory = newSideMemory();
    const res = stepAround(GRID, CELL, pos, 1, 0, STEP, RADIUS, null, memory);
    expect(res.sidestepped).toBe(false);
    expect(pos.x).toBeCloseTo(33.6, 9);
    expect(pos.z).toBeCloseTo(3, 9);
    expect(memory.side).toBe(0);
  });

  it('cannot get past furniture in a one-wide corridor, and never walks into the walls', () => {
    const blocked = new Set(['4,1']);        // a furniture cell in a one-wide corridor
    const pos = { x: 7.6, z: 3 };
    const memory = newSideMemory();
    for (let i = 0; i < 400; i++) {
      stepAround(CORRIDOR, CELL, pos, 1, 0, STEP, RADIUS, blocked, memory);
      tickSideMemory(memory, 1 / 60);
      expect(collides(CORRIDOR, CELL, pos.x, pos.z, RADIUS, blocked)).toBe(false);
      expect(pos.x).toBeLessThan(8);         // the furniture cell starts at x = 8
    }
  });
});
