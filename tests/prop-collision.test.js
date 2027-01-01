import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { collides, moveWithCollision, solidAt } from '../src/world/Collision.js';
import { World, FLOORS, SOLID_PROPS } from '../src/world/World.js';
import { escalatedRoute } from '../src/entities/Manager.js';
import { Player } from '../src/player/Player.js';
import { CONFIG } from '../src/config.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

const CELL = 2;

/** The World Game builds for a floor: the map, and the feature cells it passes. */
function worldFor(entry) {
  return new World(new THREE.Scene(), entry.map, {
    lift: entry.lift,
    task: entry.task,
    hides: entry.hides,
  });
}

/**
 * The cells a straight leg between two patrol waypoints passes through, in
 * cell units (a cell is centred on its own coordinates). The Manager walks the
 * leg in a straight line and has no pathfinding, so this is exactly the ground
 * he covers between two waypoints.
 */
function legCells(a, b) {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.cx - a.cx, b.cz - a.cz) * 2));
  const cells = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    cells.push([Math.round(a.cx + (b.cx - a.cx) * t), Math.round(a.cz + (b.cz - a.cz) * t)]);
  }
  return cells;
}

/** Every leg of a closed patrol loop, as pairs of waypoints. */
function loopLegs(route) {
  return route.map((a, i) => [a, route[(i + 1) % route.length]]);
}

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

describe('the Manager is never blocked on his patrol (v1.0.1 item 6)', () => {
  it('no patrol waypoint is in world.blocked, on any floor', () => {
    for (const key of Object.keys(FLOORS)) {
      const entry = FLOORS[key];
      const world = worldFor(entry);
      for (const point of entry.patrol) {
        const cell = `${point.cx},${point.cz}`;
        expect(world.blocked.has(cell), `floor ${key} waypoint ${cell}`).toBe(false);
      }
    }
  });

  it('no leg between consecutive waypoints passes through a blocked cell', () => {
    for (const key of Object.keys(FLOORS)) {
      const entry = FLOORS[key];
      const world = worldFor(entry);
      for (const [a, b] of loopLegs(entry.patrol)) {
        for (const [cx, cz] of legCells(a, b)) {
          const cell = `${cx},${cz}`;
          expect(world.blocked.has(cell), `floor ${key} leg ${a.cx},${a.cz}->${b.cx},${b.cz} crosses ${cell}`).toBe(false);
        }
      }
    }
  });

  it('the same holds for every shortened route escalation builds', () => {
    // A filed task takes one waypoint off the loop, so the loop closes on a new
    // leg - a diagonal one, where a plain loop's legs are straight.
    for (const key of Object.keys(FLOORS)) {
      const entry = FLOORS[key];
      const world = worldFor(entry);
      for (let filed = 0; filed <= entry.patrol.length; filed++) {
        const route = escalatedRoute(entry.patrol, filed);
        expect(route.length, `floor ${key} filed ${filed}`).toBeGreaterThanOrEqual(CONFIG.manager.routeWaypointsMin);
        for (const [a, b] of loopLegs(route)) {
          for (const [cx, cz] of legCells(a, b)) {
            const cell = `${cx},${cz}`;
            expect(world.blocked.has(cell), `floor ${key} filed ${filed} leg ${a.cx},${a.cz}->${b.cx},${b.cz} crosses ${cell}`).toBe(false);
          }
        }
      }
    }
  });

  it('no solid prop stands on the patrol corridor', () => {
    // The rule behind the three tests above: placeProps keeps the props that
    // block their cell off the corridor, so the clearance is not an accident of
    // how the dressing happens to fall today.
    for (const key of Object.keys(FLOORS)) {
      const entry = FLOORS[key];
      const world = worldFor(entry);
      const corridor = world.patrolCorridor();
      expect(corridor.size, `floor ${key} corridor`).toBeGreaterThan(entry.patrol.length);
      for (const point of entry.patrol) expect(corridor.has(`${point.cx},${point.cz}`)).toBe(true);
      for (const p of world.propPlacements) {
        if (!SOLID_PROPS.has(p.type) || p.trim || p.y > 0) continue;
        const cell = `${p.cx},${p.cz}`;
        expect(corridor.has(cell), `floor ${key}: ${p.type} at ${cell} is on the patrol corridor`).toBe(false);
      }
    }
  });
});

describe('the player starts on a cell no prop blocks', () => {
  it('every floor spawns the player on an unblocked cell and he can walk off it', () => {
    const input = { moveAxis: { forward: 1, strafe: 0 }, crouching: false, sprinting: false };
    for (const key of Object.keys(FLOORS)) {
      const entry = FLOORS[key];
      const world = worldFor(entry);
      const spawn = world.spawnCell();
      const cell = `${spawn.cx},${spawn.cz}`;
      expect(world.blocked.has(cell), `floor ${key} spawn ${cell}`).toBe(false);
      // And he is not trapped in it: a frame of walking forward moves him.
      // Floor 1 spawns at findSpawn()'s first open cell, which v1.0.1 had a
      // solid prop standing on - the player could not leave it at all.
      const at = world.center(spawn);
      const player = new Player(new THREE.Scene(), at);
      player.update(1 / 60, input, entry.map, world.blocked);
      const moved = Math.hypot(player.position.x - at.x, player.position.z - at.z);
      expect(moved, `floor ${key} walked off the spawn cell`).toBeGreaterThan(0);
    }
  });

  it('floor 1 has no spawn cell on its map, so the reserved one is the cell findSpawn picks', () => {
    const world = worldFor(FLOORS[1]);
    expect(FLOORS[1].spawn).toBeNull();
    expect(world.spawnCell()).toEqual({ cx: 1, cz: 1 });
    expect(world.reservedCells().has('1,1')).toBe(true);
  });
});
