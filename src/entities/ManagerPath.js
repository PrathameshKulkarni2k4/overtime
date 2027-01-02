import { moveWithCollision, solidAt } from '../world/Collision.js';
import { CONFIG } from '../config.js';

/**
 * R7 — the Manager round a furniture cluster (src/entities/ManagerStep.js is
 * the caller). Q6's greedy side-step gets him past one cell; a multi-cell
 * cluster (floor 1's reception desk) boxes him in, because the straight step
 * and both perpendiculars end up blocked at once.
 *
 * This is the bounded search that replaces "he waits there forever": a
 * four-connected breadth-first walk over the grid with the walls and the
 * `blocked` cells solid, expanding at most CONFIG.manager.pathBudgetCells
 * cells, and giving up when the goal is further off than that. The point is a
 * walk round a desk cluster, not a route across the building.
 *
 * Cost: one expansion tests four neighbours, so a run is at most
 * 4 x pathBudgetCells solidAt calls (plus the two entry checks), and the
 * caller only plans once per CONFIG.manager.pathReplanSeconds.
 */

/** The "cx,cz" key a cell is held under in a blocked set. */
const key = (cx, cz) => `${cx},${cz}`;
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * A path memory — the cells still to walk, the goal cell they were planned for,
 * the cooldown on the next plan, and the two cost counters: how many searches
 * he has run, and how many cells the last one expanded.
 * @returns {{cells: {cx:number, cz:number}[], targetKey: string|null,
 *   cooldown: number, runs: number, expanded: number}}
 */
export function newPathMemory() {
  return { cells: [], targetKey: null, cooldown: 0, runs: 0, expanded: 0 };
}

/** One frame of the path memory: the cooldown on the next plan runs down. */
export function tickPathMemory(memory, dt) {
  if (!(memory.cooldown > 0)) return memory;
  memory.cooldown = Math.max(0, memory.cooldown - dt);
  return memory;
}

/** Forget the path: a wall in the way, a patrol leg, a path that led nowhere. */
export function clearPath(memory) {
  if (!memory) return memory;
  memory.cells = [];
  memory.targetKey = null;
  return memory;
}

/** The cell a world position stands in. */
export function cellOf(x, z, cell) {
  return { cx: Math.floor(x / cell), cz: Math.floor(z / cell) };
}

/**
 * The cell a path should aim for: the goal cell itself, or the nearest open
 * cell in the two-cell ring around it — the goal a noise names can be inside
 * furniture, and a cell the map walls off is not somewhere he can walk to.
 * @param {string[]} grid
 * @param {Set<string>|null} blocked "cx,cz" cells a prop blocks
 * @param {{cx:number, cz:number}} goal
 * @returns {{cx:number, cz:number}|null} null when nothing in the ring is open
 */
export function openGoalCell(grid, blocked, goal) {
  if (!solidAt(grid, goal.cx, goal.cz, blocked)) return { cx: goal.cx, cz: goal.cz };
  for (let ring = 1; ring <= 2; ring++) {
    let best = null;
    let bestD = Infinity;
    for (let dz = -ring; dz <= ring; dz++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        if (solidAt(grid, goal.cx + dx, goal.cz + dz, blocked)) continue;
        const d = dx * dx + dz * dz;
        if (d < bestD) {
          bestD = d;
          best = { cx: goal.cx + dx, cz: goal.cz + dz };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/**
 * A bounded, four-connected breadth-first search over the grid, walls and
 * `blocked` cells solid. At most `budget` cells are expanded; a goal further
 * off than that yields no path at all, and the caller falls back on Q6.
 * @param {string[]} grid
 * @param {Set<string>|null} blocked "cx,cz" cells a prop blocks
 * @param {{cx:number, cz:number}} start the cell he stands in
 * @param {{cx:number, cz:number}} goal an open cell (openGoalCell)
 * @param {number} [budget] cells to expand before giving up
 * @returns {{cells: {cx:number, cz:number}[], expanded: number}} the cells to
 *   walk — the start excluded, the goal last; [] when there is no path
 */
export function boundedPath(grid, blocked, start, goal, budget = CONFIG.manager.pathBudgetCells) {
  const startKey = key(start.cx, start.cz);
  const goalKey = key(goal.cx, goal.cz);
  if (startKey === goalKey) return { cells: [], expanded: 0 };
  if (solidAt(grid, start.cx, start.cz, blocked)) return { cells: [], expanded: 0 };
  if (solidAt(grid, goal.cx, goal.cz, blocked)) return { cells: [], expanded: 0 };

  const from = new Map();
  const seen = new Set([startKey]);
  const queue = [{ cx: start.cx, cz: start.cz }];
  let expanded = 0;
  while (queue.length && expanded < budget) {
    const cur = queue.shift();
    expanded++;
    if (key(cur.cx, cur.cz) === goalKey) {
      const cells = [];
      let at = cur;
      while (key(at.cx, at.cz) !== startKey) {
        cells.unshift({ cx: at.cx, cz: at.cz });
        at = from.get(key(at.cx, at.cz));
      }
      return { cells, expanded };
    }
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = cur.cx + dx;
      const nz = cur.cz + dz;
      const k = key(nx, nz);
      if (seen.has(k) || solidAt(grid, nx, nz, blocked)) continue;
      seen.add(k);
      from.set(k, cur);
      queue.push({ cx: nx, cz: nz });
    }
  }
  return { cells: [], expanded };
}

/**
 * One frame along a planned path: a step toward the centre of cells[0], and the
 * cell is dropped once he stands in it.
 * @returns {boolean} true when it moved him
 */
export function followPath(grid, cell, pos, path, step, radius, blocked) {
  const next = path.cells[0];
  const toX = (next.cx + 0.5) * cell - pos.x;
  const toZ = (next.cz + 0.5) * cell - pos.z;
  const d = Math.hypot(toX, toZ);
  const fromX = pos.x;
  const fromZ = pos.z;
  if (d > 1e-6) moveWithCollision(grid, cell, pos, (toX / d) * step, (toZ / d) * step, radius, blocked);
  const now = cellOf(pos.x, pos.z, cell);
  if (now.cx === next.cx && now.cz === next.cz) path.cells.shift();
  return pos.x !== fromX || pos.z !== fromZ;
}
