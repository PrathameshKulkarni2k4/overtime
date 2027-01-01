/**
 * The safety the pure rearrangement rule cannot know about: the cells the game
 * still needs to be walkable. Rearrange.js is not ours to change, so this
 * module wraps it — trySwap is run first, a wall that would land on a
 * protected cell is refused, and then the same scan order and the same
 * validator are used to look for the next legal swap. The cooldown is only
 * spent when a swap is actually accepted.
 */
import { CONFIG } from '../config.js';
import { DIRS, createRearrangeState, trySwap, validateSwap } from './Rearrange.js';

/** The cell a point in world metres stands in. */
export function cellOfPoint(point, cellSize = CONFIG.cell) {
  return { cx: Math.floor(point.x / cellSize), cz: Math.floor(point.z / cellSize) };
}

/** A stable key for one cell, for the protected set. */
export function cellKey(cell) {
  return `${cell.cx},${cell.cz}`;
}

/**
 * The cells a wall must never land on: the lift, the hiding spots, the task
 * object, the player, the Manager and the Manager's patrol waypoints.
 * @param {{lift?: object, hides?: object[], taskObject?: object, player?: object,
 *          manager?: object, patrol?: object[]}} sources cells, {cx, cz}
 * @param {string[]} [protect] which of them count; CONFIG.rearrange.protect
 * @returns {Set<string>} cell keys
 */
export function protectedCells(sources, protect = CONFIG.rearrange.protect) {
  const keys = new Set();
  const add = (cell) => { if (cell) keys.add(cellKey(cell)); };
  if (protect.includes('lift')) add(sources.lift);
  if (protect.includes('taskObject')) add(sources.taskObject);
  if (protect.includes('player')) add(sources.player);
  if (protect.includes('manager')) add(sources.manager);
  if (protect.includes('hides')) (sources.hides ?? []).forEach(add);
  if (protect.includes('patrol')) (sources.patrol ?? []).forEach(add);
  return keys;
}

/** Floor 1 is the safe hub: only the floors above it rearrange. */
export function rearrangesOnFloor(floorNumber, config = CONFIG) {
  return floorNumber >= config.rearrange.firstFloor;
}

/**
 * Twist 1's tell (twists.md 3): no swap is ever applied on the floor the
 * Manager stands on. The building only moves when nobody is looking, and he is
 * always looking. A caller that names no managerFloor (a test of the rule
 * alone) is not blind.
 * @param {object} sources see protectedCells; sources.managerFloor is his floor
 * @param {number} floorNumber the floor being scanned
 * @param {object} [config]
 * @returns {boolean}
 */
export function managerBlind(sources, floorNumber, config = CONFIG) {
  if (!config.rearrange.blindFloor) return false;
  const his = sources ? sources.managerFloor : undefined;
  return typeof his === 'number' && his === floorNumber;
}

/**
 * One legal swap, with the protected cells refused.
 * @param {string[]} grid
 * @param {{cx:number,cz:number}} playerCell
 * @param {{cx:number,cz:number}} objectiveCell
 * @param {number} now game seconds
 * @param {object} state from createRearrangeState; omit to ignore the cooldown
 * @param {object} [config] rearrange options
 * @param {Set<string>} protectedKeys from protectedCells
 */
export function trySwapGuarded(grid, playerCell, objectiveCell, now, state, config, protectedKeys) {
  const opts = config ?? {};
  const s = state ?? createRearrangeState(opts);

  // Let the rule pick first, but hold its record() back: a refused swap must
  // not spend the cooldown.
  let pending = null;
  const probe = {
    canSwap: (t) => s.canSwap(t),
    cooldownRemaining: (t) => s.cooldownRemaining(t),
    record: (t) => { pending = t; },
  };
  const first = trySwap(grid, playerCell, objectiveCell, now, probe, opts);
  if (!first.swapped) return first;
  if (!protectedKeys.has(cellKey(first.b))) {
    s.record(pending);
    return first;
  }

  // The rule's pick lands on a cell the game needs walkable: scan on, in the
  // same order, with the same validator, skipping the protected cells.
  if (!s.canSwap(now)) return { swapped: false, reason: 'not now' };
  for (let cz = 1; cz < grid.length - 1; cz++) {
    for (let cx = 1; cx < grid[cz].length - 1; cx++) {
      if (grid[cz][cx] !== '#') continue;
      for (const [dx, dz] of DIRS) {
        const b = { cx: cx + dx, cz: cz + dz };
        if (protectedKeys.has(cellKey(b))) continue;
        if ((grid[b.cz] ?? '')[b.cx] !== '.') continue;
        const result = validateSwap(grid, playerCell, objectiveCell, { cx, cz }, b, opts);
        if (!result.ok) continue;
        s.record(now);
        return {
          swapped: true,
          a: { cx, cz },
          b,
          grid: result.grid,
          oldLength: result.oldLength,
          newLength: result.newLength,
        };
      }
    }
  }
  return { swapped: false, reason: 'no safe swap' };
}

/**
 * One frame of the building's rearrangement: floors 2 to 5 only, a protected
 * cell never covered by a wall, one swap every cooldownSeconds.
 * @param {string[]} grid
 * @param {number} floorNumber
 * @param {{cx:number,cz:number}} playerCell
 * @param {{cx:number,cz:number}} objectiveCell
 * @param {number} now game seconds
 * @param {object} state from createRearrangeState
 * @param {object} sources the cells the game needs walkable, see protectedCells
 * @param {object} [config] CONFIG, or a test double of it
 */
export function rearrangeStep(grid, floorNumber, playerCell, objectiveCell, now, state, sources, config = CONFIG) {
  if (!rearrangesOnFloor(floorNumber, config)) {
    return { swapped: false, reason: 'floor does not rearrange' };
  }
  // The tell: a floor he stands on never swaps.
  if (managerBlind(sources, floorNumber, config)) {
    return { swapped: false, reason: 'the manager is on this floor' };
  }
  const protectedKeys = protectedCells(sources, config.rearrange.protect);
  return trySwapGuarded(grid, playerCell, objectiveCell, now, state, config.rearrange, protectedKeys);
}
