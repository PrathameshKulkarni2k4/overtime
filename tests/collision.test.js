import { describe, it, expect } from 'vitest';
import { collides, findSpawn, moveWithCollision, solidAt } from '../src/world/Collision.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

const CELL = 2;

describe('collision grid', () => {
  it('treats out-of-bounds as solid', () => {
    expect(solidAt(FLOOR_1, -1, 0)).toBe(true);
    expect(solidAt(FLOOR_1, 0, 999)).toBe(true);
  });

  it('reads the layout characters', () => {
    expect(solidAt(FLOOR_1, 0, 0)).toBe(true);
    expect(solidAt(FLOOR_1, 1, 1)).toBe(false);
  });

  it('blocks a move into a wall and allows a move into open space', () => {
    const pos = { x: 3, z: 3 };
    moveWithCollision(FLOOR_1, CELL, pos, -2, 0, 0.3);
    expect(pos.x).toBe(3);
    moveWithCollision(FLOOR_1, CELL, pos, 0.5, 0, 0.3);
    expect(pos.x).toBe(3.5);
  });

  it('finds a spawn inside an open cell', () => {
    const spawn = findSpawn(FLOOR_1, CELL);
    expect(collides(FLOOR_1, CELL, spawn.x, spawn.z, 0.3)).toBe(false);
  });
});
