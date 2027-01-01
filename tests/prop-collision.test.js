import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { collides, moveWithCollision, solidAt } from '../src/world/Collision.js';
import { World } from '../src/world/World.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

const CELL = 2;

describe('prop collision', () => {
  it('a blocked cell is solid even when the map says floor', () => {
    expect(solidAt(FLOOR_1, 5, 5)).toBe(false);
    expect(solidAt(FLOOR_1, 5, 5, new Set(['5,5']))).toBe(true);
    expect(collides(FLOOR_1, CELL, 11, 11, 0.3, new Set(['5,5']))).toBe(true);
  });

  it('the player cannot walk into a blocked cell', () => {
    const blocked = new Set(['5,5']);
    const pos = { x: 10, z: 11 };            // centre of cell (5,5)
    moveWithCollision(FLOOR_1, CELL, pos, 0, 0, 0.3, blocked);
    expect(pos.x).toBe(10);
    const p2 = { x: 9.5, z: 11 };            // just outside, walking in
    moveWithCollision(FLOOR_1, CELL, p2, 1.0, 0, 0.3, blocked);
    expect(p2.x).toBeLessThan(10);
  });

  it('a floor blocks the cells of its floor-standing furniture and nothing the floor needs', () => {
    const world = new World(new THREE.Scene(), FLOOR_1, {});
    expect(world.blocked.size).toBeGreaterThan(0);
    const reserved = world.reservedCells();
    for (const key of world.blocked) expect(reserved.has(key), key).toBe(false);
    // every blocked cell is a floor cell on the map, never a wall
    for (const key of world.blocked) {
      const [cx, cz] = key.split(',').map(Number);
      expect(FLOOR_1[cz][cx], key).toBe('.');
    }
  });

  it('Game passes the blocked set to the player and the Manager', () => {
    const src = readFileSync(new URL('../src/core/Game.js', import.meta.url), 'utf8');
    expect(src).toContain('this.player.update(dt, this.input, this.map, this.world ? this.world.blocked : null)');
    expect(src).toContain('manager.blocked = this.world.blocked');
  });
});
