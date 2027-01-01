import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { solidAt, moveWithCollision, findSpawn } from '../src/world/Collision.js';
import { World, FLOORS } from '../src/world/World.js';
import { CONFIG } from '../src/config.js';

const CELL = CONFIG.cell;

/**
 * The shortest cell path between two cells, the blocked cells solid, or null
 * when there is none: the same walk as reachableCells() but it keeps the
 * parent of each cell so the route can be replayed.
 * @returns {Array<{cx:number,cz:number}>|null}
 */
function cellPath(grid, blocked, from, to) {
  const key = (c) => `${c.cx},${c.cz}`;
  if (solidAt(grid, from.cx, from.cz, blocked)) return null;
  const parent = new Map([[key(from), null]]);
  const queue = [from];
  while (queue.length) {
    const c = queue.shift();
    if (c.cx === to.cx && c.cz === to.cz) {
      const path = [];
      for (let at = c; at; at = parent.get(key(at))) path.unshift(at);
      return path;
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { cx: c.cx + dx, cz: c.cz + dz };
      const k = key(n);
      if (parent.has(k) || solidAt(grid, n.cx, n.cz, blocked)) continue;
      parent.set(k, c);
      queue.push(n);
    }
  }
  return null;
}

/**
 * Walk a cell path the way the player walks it: one frame of movement per step
 * through the collision helper, with the player's own radius and walk speed.
 * @returns {boolean} true when he arrives at the end of the path
 */
function walkPath(grid, blocked, path) {
  const dt = 1 / 60;
  const step = CONFIG.player.walkSpeed * dt;
  const pos = {
    x: (path[0].cx + 0.5) * CELL,
    z: (path[0].cz + 0.5) * CELL,
  };
  for (const cell of path) {
    const tx = (cell.cx + 0.5) * CELL;
    const tz = (cell.cz + 0.5) * CELL;
    for (let i = 0; i < 240; i++) {
      const dx = tx - pos.x;
      const dz = tz - pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) break;
      const s = Math.min(d, step);
      moveWithCollision(grid, CELL, pos, (dx / d) * s, (dz / d) * s, CONFIG.player.radius, blocked);
    }
    if (Math.hypot(tx - pos.x, tz - pos.z) > 0.1) return false;
  }
  return true;
}

/** The World Game builds for a floor: the map, and the feature cells it passes. */
function worldFor(entry) {
  return new World(new THREE.Scene(), entry.map, {
    lift: entry.lift,
    task: entry.task,
    hides: entry.hides,
  });
}

/**
 * Breadth-first walk over the floor's open cells with the blocked cells solid:
 * every cell the player can actually stand on, from the cell he starts in.
 * @returns {Set<string>} the "cx,cz" keys of the cells he can reach
 */
function reachableCells(grid, blocked, start) {
  const key = (cx, cz) => `${cx},${cz}`;
  const seen = new Set();
  if (solidAt(grid, start.cx, start.cz, blocked)) return seen;
  const queue = [start];
  seen.add(key(start.cx, start.cz));
  while (queue.length) {
    const { cx, cz } = queue.shift();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const nz = cz + dz;
      const k = key(nx, nz);
      if (seen.has(k) || solidAt(grid, nx, nz, blocked)) continue;
      seen.add(k);
      queue.push({ cx: nx, cz: nz });
    }
  }
  return seen;
}

/** The cell a world position stands in. */
function cellOf(x, z) {
  return { cx: Math.floor(x / CELL), cz: Math.floor(z / CELL) };
}

/**
 * Can the player get to this cell - or, if the cell itself is blocked, close
 * enough to it to use it? The interact range is 2.2 m, measured between the
 * player and the object, so standing in a neighbouring cell is enough.
 * @returns {{ok: boolean, how: string}}
 */
function canReach(reach, grid, blocked, target) {
  if (reach.has(`${target.cx},${target.cz}`)) return { ok: true, how: 'stands on it' };
  const tx = (target.cx + 0.5) * CELL;
  const tz = (target.cz + 0.5) * CELL;
  for (const k of reach) {
    const [cx, cz] = k.split(',').map(Number);
    const d = Math.hypot((cx + 0.5) * CELL - tx, (cz + 0.5) * CELL - tz);
    if (d <= CONFIG.interact.range) return { ok: true, how: `within ${CONFIG.interact.range} m of ${k}` };
  }
  return { ok: false, how: 'out of reach' };
}

describe("the player's route with the blocked cells applied", () => {
  it('the lift, the task, every hiding spot and the spawn are reachable on every floor', () => {
    for (const floorKey of Object.keys(FLOORS)) {
      const entry = FLOORS[floorKey];
      const world = worldFor(entry);
      const blocked = world.blocked;
      const spawn = world.spawnCell();
      const reach = reachableCells(entry.map, blocked, spawn);
      expect(reach.size, `floor ${floorKey}: nothing reachable from the spawn`).toBeGreaterThan(0);

      // What the player has to get to on this floor. Floor 1's task is the
      // printer Props builds at CONFIG.props.printer, not a layout cell.
      const targets = [
        ['the lift', entry.lift],
        ['the spawn', spawn],
        ...(entry.task ? [['the task', entry.task]] : []),
        ...(floorKey === '1' ? [['the printer', cellOf(CONFIG.props.printer.x, CONFIG.props.printer.z)]] : []),
        ...(entry.hides ?? []).map((hide, i) => [`hide-${i}`, hide]),
      ];

      for (const [name, cell] of targets) {
        if (!cell) continue;
        const { ok, how } = canReach(reach, entry.map, blocked, cell);
        expect(ok, `floor ${floorKey}: ${name} at ${cell.cx},${cell.cz} - ${how}`).toBe(true);
      }
    }
  });

  it('every hiding spot the game registers is a cell the player can stand in', () => {
    for (const floorKey of Object.keys(FLOORS)) {
      const entry = FLOORS[floorKey];
      const world = worldFor(entry);
      const spawn = world.spawnCell();
      const reach = reachableCells(entry.map, world.blocked, spawn);
      for (const spot of world.hideSpots) {
        const cell = cellOf(spot.x, spot.z);
        expect(world.blocked.has(`${cell.cx},${cell.cz}`), `floor ${floorKey} ${spot.id}`).toBe(false);
        expect(reach.has(`${cell.cx},${cell.cz}`), `floor ${floorKey} ${spot.id} reachable`).toBe(true);
      }
    }
  });

  it('the player can walk off the spawn and the lift cell is not cut off from it', () => {
    // The spawn is where a catch puts the player back (Game.applyCatch ->
    // player.respawn()), and the lift is the only way off the floor: neither may
    // be walled in by furniture.
    for (const floorKey of Object.keys(FLOORS)) {
      const entry = FLOORS[floorKey];
      const world = worldFor(entry);
      const spawn = world.spawnCell();
      const lift = entry.lift;
      const reach = reachableCells(entry.map, world.blocked, spawn);
      const liftReach = reachableCells(entry.map, world.blocked, lift);
      expect(liftReach.has(`${spawn.cx},${spawn.cz}`), `floor ${floorKey}: lift to spawn`).toBe(true);
      expect(liftReach.has(`${lift.cx},${lift.cz}`), `floor ${floorKey}: lift cell itself`).toBe(true);
    }
  });

  it('the player can walk the route from the lift to the task, not just stand next to it', () => {
    // The grid walk says the cells connect; this says the collision helper lets
    // the player's own body through - a prop two cells wide can leave a gap the
    // grid calls open and the player cannot fit in.
    for (const floorKey of Object.keys(FLOORS)) {
      const entry = FLOORS[floorKey];
      const world = worldFor(entry);
      const blocked = world.blocked;
      const from = world.spawnCell();
      const to = entry.task
        ?? cellOf(CONFIG.props.printer.x, CONFIG.props.printer.z);
      const path = cellPath(entry.map, blocked, from, to);
      expect(path, `floor ${floorKey}: a cell path from the lift to the task`).not.toBeNull();
      expect(walkPath(entry.map, blocked, path), `floor ${floorKey}: walking the path`).toBe(true);
    }
  });

  it('the floor 1 spawn is the first open cell findSpawn picks, and it is not blocked', () => {
    const world = worldFor(FLOORS[1]);
    const at = findSpawn(FLOORS[1].map, CELL);
    const cell = cellOf(at.x, at.z);
    expect(world.spawnCell()).toEqual(cell);
    expect(world.blocked.has(`${cell.cx},${cell.cz}`)).toBe(false);
  });
});
