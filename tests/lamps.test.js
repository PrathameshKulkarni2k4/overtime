import { describe, it, expect } from 'vitest';
import { FLOORS } from '../src/world/World.js';

/**
 * BUG-02 (docs/qa/m5-report.md): two of floor 1's three lamps sat inside wall
 * cells - (13, 8) and (7, 13) are '#' on FLOOR_1 - so the lamp and its light
 * were buried in a wall. The test that fails if a lamp ever lands in a wall
 * again is the first one here: every lamp cell on every floor is a '.' cell.
 */

const FLOOR_NUMBERS = [1, 2, 3, 4, 5];

/** The character a map holds at a cell, or '#' off the map. */
function at(map, { cx, cz }) {
  return map[cz]?.[cx] ?? '#';
}

describe('the lamp cells', () => {
  it('are open cells on every floor', () => {
    for (const n of FLOOR_NUMBERS) {
      const { map, lamps } = FLOORS[n];
      expect(lamps.length, `floor ${n} lamp count`).toBeGreaterThan(0);
      for (const [i, lamp] of lamps.entries()) {
        expect(
          at(map, lamp),
          `floor ${n} lamp ${i} at (${lamp.cx}, ${lamp.cz}) is ${at(map, lamp)}`,
        ).toBe('.');
      }
    }
  });

  it('are inside the map', () => {
    for (const n of FLOOR_NUMBERS) {
      const { map, lamps } = FLOORS[n];
      for (const lamp of lamps) {
        expect(lamp.cz, `floor ${n} lamp row`).toBeGreaterThanOrEqual(0);
        expect(lamp.cz, `floor ${n} lamp row`).toBeLessThan(map.length);
        expect(lamp.cx, `floor ${n} lamp column`).toBeGreaterThanOrEqual(0);
        expect(lamp.cx, `floor ${n} lamp column`).toBeLessThan(map[0].length);
      }
    }
  });

  it('are distinct cells on every floor', () => {
    for (const n of FLOOR_NUMBERS) {
      const keys = FLOORS[n].lamps.map((l) => `${l.cx},${l.cz}`);
      expect(new Set(keys).size, `floor ${n} lamps`).toBe(keys.length);
    }
  });

  it('keeps three lamps on floor 1, and none of them on a wall cell', () => {
    const { map, lamps } = FLOORS[1];
    expect(lamps).toHaveLength(3);
    // The two M1 positions that were inside walls are no longer used.
    expect(lamps.map((l) => `${l.cx},${l.cz}`)).not.toContain('13,8');
    expect(lamps.map((l) => `${l.cx},${l.cz}`)).not.toContain('7,13');
    expect(lamps.every((l) => at(map, l) === '.')).toBe(true);
  });
});
