import { collides, moveWithCollision } from '../world/Collision.js';
import { CONFIG } from '../config.js';
import {
  boundedPath,
  cellOf,
  clearPath,
  followPath,
  openGoalCell,
} from './ManagerPath.js';

// R7: the bounded path lives in ManagerPath.js (ManagerStep.js would otherwise
// run past the role's 200-line limit). Re-exported so the step API is still one
// import: `import { stepAround, boundedPath } from './ManagerStep.js'`.
export {
  boundedPath,
  cellOf,
  clearPath,
  newPathMemory,
  openGoalCell,
  tickPathMemory,
} from './ManagerPath.js';

/**
 * Q6 — the Manager off his patrol. In PATROL he walks a straight leg between
 * two waypoints, and the prop placement keeps those legs clear
 * (tests/prop-collision.test.js). In CHASE and INVESTIGATE he is walking at a
 * player or a noise that can be anywhere, so one cell of furniture on the
 * straight line stopped him dead: he has no pathfinding.
 *
 * Q6 was the greedy side-step: the straight step first; if a furniture cell
 * (the `blocked` set) stands in it, a step along the perpendicular on whichever
 * side is free, remembering that side for a moment.
 *
 * R7 — a multi-cell cluster (floor 1's reception desk) still boxes him in: the
 * greedy step slides him along the cluster's edge into a corner where the
 * straight step and both perpendiculars are blocked, and he waits there. So
 * when the greedy step moves him nowhere, he plans a bounded path round the
 * furniture and walks it (ManagerPath.js).
 *
 * WALLS are unchanged: if the map itself blocks the straight step he walks the
 * straight line and stops, exactly as in Q6 — and any path he held is dropped.
 */

/**
 * How long he keeps his chosen side, in seconds. While it is running the
 * remembered side is tried first; a side-step refreshes it. R7: moved into
 * CONFIG.manager.sideStepSeconds, which closes Q6's "belongs in config" note.
 */
export const SIDE_HOLD_SECONDS = CONFIG.manager.sideStepSeconds;

/** A side memory: which perpendicular side he is hugging (+1, -1, or 0 none). */
export function newSideMemory() {
  return { side: 0, hold: 0 };
}

/**
 * One frame of the side memory: the hold runs down with the clock, and the
 * side is forgotten when it expires.
 * @param {{side:number, hold:number}} memory
 * @param {number} dt seconds
 */
export function tickSideMemory(memory, dt) {
  if (!(memory.hold > 0)) return memory;
  memory.hold -= dt;
  if (memory.hold <= 0) {
    memory.hold = 0;
    memory.side = 0;
  }
  return memory;
}

/**
 * Walk him one frame toward a target: straight at it, and when furniture
 * stands in that step, round it — the greedy side-step, then a bounded path.
 * @param {string[]} grid the floor's map
 * @param {number} cell CONFIG.cell
 * @param {{x:number,z:number}} pos his position; moved in place
 * @param {number} dirX unit direction to the target, x
 * @param {number} dirZ unit direction to the target, z
 * @param {number} step how far this frame's step is, in metres
 * @param {number} radius his collision radius
 * @param {Set<string>|null} [blocked] the "cx,cz" cells a prop blocks
 * @param {{side:number, hold:number}} [memory] the side memory, updated in place
 * @param {object} [path] R7: the path memory (newPathMemory), updated in place;
 *   omitted, there is no pathfinding and this is exactly Q6
 * @param {{x:number, z:number}} [goal] R7: the target he is walking at, in
 *   world metres — the cell it stands in is the one a path aims for
 * @returns {{moved: boolean, sidestepped: boolean, side: number}}
 */
export function stepAround(grid, cell, pos, dirX, dirZ, step, radius, blocked = null, memory = newSideMemory(), path = null, goal = null) {
  const fromX = pos.x;
  const fromZ = pos.z;
  const aimX = fromX + dirX * step;
  const aimZ = fromZ + dirZ * step;

  // R7: the cell a path would aim for, and whether the path he holds is still
  // for it. A goal that has moved to another cell invalidates the path.
  let goalCell = null;
  let goalKey = null;
  if (path !== null && goal !== null && blocked !== null) {
    goalCell = openGoalCell(grid, blocked, cellOf(goal.x, goal.z, cell));
    if (goalCell) goalKey = `${goalCell.cx},${goalCell.cz}`;
  }
  const live = path !== null && path.cells.length > 0 && goalKey !== null
    && path.targetKey === goalKey;

  // R7: a path he is already walking comes first — that is what carries him
  // round the cluster instead of back into the corner he was boxed in at. A
  // path is only ever planned when furniture, not a wall, blocked the straight
  // step, and the search itself keeps the walls solid, so walking it cannot
  // take him through or round a wall.
  if (live && followPath(grid, cell, pos, path, step, radius, blocked)) {
    return { moved: true, sidestepped: false, side: memory.side };
  }
  if (live) clearPath(path);          // it led nowhere: drop it and fall back

  // R7 WALL RULE: the map itself blocks the straight step, so Q6's behaviour
  // stands — he walks the straight line and stops. He does not walk round a
  // wall, and a path he was holding is dropped.
  if (collides(grid, cell, aimX, aimZ, radius, null)) {
    clearPath(path);
    moveWithCollision(grid, cell, pos, dirX * step, dirZ * step, radius, blocked);
    return { moved: pos.x !== fromX || pos.z !== fromZ, sidestepped: false, side: memory.side };
  }

  // Is it furniture that stops the straight step, or nothing at all?
  const furnitureInTheWay = blocked !== null && collides(grid, cell, aimX, aimZ, radius, blocked);

  if (furnitureInTheWay) {
    // Q6's greedy side-step, unchanged. The remembered side is tried first so
    // he does not jitter between the two, and the side step goes through
    // moveWithCollision too, so a side step stopped on one axis still moves
    // him on the other. While the hold runs he keeps his side and only his
    // side: if that side is blocked too he waits the hold out rather than
    // flipping across the obstacle.
    const perpX = -dirZ;
    const perpZ = dirX;
    const order = memory.side !== 0 ? [memory.side] : [1, -1];
    for (const s of order) {
      pos.x = fromX;
      pos.z = fromZ;
      moveWithCollision(grid, cell, pos, perpX * s * step, perpZ * s * step, radius, blocked);
      const along = ((pos.x - fromX) * perpX + (pos.z - fromZ) * perpZ) * s;
      if (along > 0) {
        memory.side = s;
        memory.hold = SIDE_HOLD_SECONDS;
        return { moved: true, sidestepped: true, side: s };
      }
    }

    // R7: boxed in on both hands. Plan a bounded path round the furniture and
    // take its first step; the cooldown spaces the plans out.
    if (path !== null && goalCell !== null && !(path.cooldown > 0)) {
      const planned = boundedPath(grid, blocked, cellOf(fromX, fromZ, cell), goalCell,
        CONFIG.manager.pathBudgetCells);
      path.runs++;
      path.expanded = planned.expanded;
      path.targetKey = goalKey;
      path.cooldown = CONFIG.manager.pathReplanSeconds;
      path.cells = planned.cells;
      if (path.cells.length && followPath(grid, cell, pos, path, step, radius, blocked)) {
        return { moved: true, sidestepped: false, side: memory.side };
      }
      if (path.cells.length === 0) clearPath(path);
    }

    // Boxed in with nowhere to go: he stays where he is.
    pos.x = fromX;
    pos.z = fromZ;
    return { moved: false, sidestepped: false, side: memory.side };
  }

  // The straight step, unchanged: moveWithCollision slides him along a wall he
  // cannot cross.
  moveWithCollision(grid, cell, pos, dirX * step, dirZ * step, radius, blocked);
  return {
    moved: pos.x !== fromX || pos.z !== fromZ,
    sidestepped: false,
    side: memory.side,
  };
}
