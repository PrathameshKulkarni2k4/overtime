import { collides, moveWithCollision } from '../world/Collision.js';

/**
 * Q6 — the Manager off his patrol. In PATROL he walks a straight leg between
 * two waypoints, and the prop placement keeps those legs clear
 * (tests/prop-collision.test.js). In CHASE and INVESTIGATE he is walking at a
 * player or a noise that can be anywhere, so one cell of furniture on the
 * straight line stopped him dead: he has no pathfinding.
 *
 * This is the small thing that fixes it - a greedy side-step:
 *  - the straight step is tried first, exactly as before;
 *  - if a furniture cell (the `blocked` set) is what stands in it, he takes a
 *    step along the perpendicular instead, on whichever side is free, and
 *    remembers that side for a moment so he keeps hugging the obstacle instead
 *    of flipping from side to side every frame;
 *  - if it is the map itself - a wall - that blocks him, nothing changes: he
 *    walks the straight line and stops as he always did. Walking round a wall
 *    needs real pathfinding and is not part of this item.
 *
 * Every step goes through moveWithCollision()/collides() with the same radius,
 * so he still cannot stand in a wall or a furniture cell.
 */

/**
 * How long he keeps his chosen side, in seconds. While it is running the
 * remembered side is tried first; a side-step refreshes it.
 *
 * NOTE: this is a tunable and by the role's convention it belongs in
 * src/config.js (CONFIG.manager.sideStepSeconds). config.js is outside Q6's
 * file ownership (this item owns src/entities/**, src/systems/** and
 * src/world/Collision.js), so it is exported here and the move is recorded in
 * the Q6 report.
 */
export const SIDE_HOLD_SECONDS = 0.75;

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
 * stands in that step, a step along the perpendicular.
 * @param {string[]} grid the floor's map
 * @param {number} cell CONFIG.cell
 * @param {{x:number,z:number}} pos his position; moved in place
 * @param {number} dirX unit direction to the target, x
 * @param {number} dirZ unit direction to the target, z
 * @param {number} step how far this frame's step is, in metres
 * @param {number} radius his collision radius
 * @param {Set<string>|null} [blocked] the "cx,cz" cells a prop blocks
 * @param {{side:number, hold:number}} [memory] the side memory, updated in place
 * @returns {{moved: boolean, sidestepped: boolean, side: number}}
 */
export function stepAround(grid, cell, pos, dirX, dirZ, step, radius, blocked = null, memory = newSideMemory()) {
  const fromX = pos.x;
  const fromZ = pos.z;
  const aimX = fromX + dirX * step;
  const aimZ = fromZ + dirZ * step;

  // Is it furniture that stops the straight step, or the map itself?
  const furnitureInTheWay = blocked !== null
    && collides(grid, cell, aimX, aimZ, radius, blocked)
    && !collides(grid, cell, aimX, aimZ, radius, null);

  if (furnitureInTheWay) {
    // Step along the perpendicular. The remembered side is tried first so he
    // does not jitter between the two, and the side step goes through
    // moveWithCollision too, so its two axes are tried apart the way the
    // straight step's are: a side step stopped on one axis still moves him on
    // the other.
    const perpX = -dirZ;
    const perpZ = dirX;
    // While the hold runs he keeps his side and only his side: if that side is
    // blocked too he waits the hold out rather than flipping across the
    // obstacle, which is what made him jitter. Once it has expired he chooses
    // again.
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
    // Boxed in on both sides (a wall on each hand): he stays where he is.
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
