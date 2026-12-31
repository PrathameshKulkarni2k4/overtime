import { CONFIG } from '../config.js';

/**
 * The hiding spots of the floor the player is on.
 *
 * A spot is a cell the floor's layout marks `hides`: a desk you get under or a
 * server rack you get inside. Pressing the interact key within reach enters it;
 * pressing it again leaves. While hidden the player is not seen, and the spot
 * they used is remembered for the rest of that floor.
 *
 * A noise event within CONFIG.hiding.revealRadius of a spot gives the spot
 * away: update() hands it back so the Manager can walk over and look inside.
 */
export class Hiding {
  constructor() {
    /** @type {Array<{id:string,kind:string,x:number,z:number}>} */
    this.spots = [];
    /** The spot the player is in, or null. */
    this.spot = null;
    /** floor number -> the spot last used on that floor. */
    this.remembered = new Map();
  }

  /**
   * Load a floor's spots.
   * @param {Array<{id:string,kind:string,x:number,z:number}>} spots
   */
  setSpots(spots) {
    this.spots = spots ?? [];
    this.spot = null;
  }

  /** True while the player is inside a spot. */
  get hidden() {
    return this.spot !== null;
  }

  /**
   * The spot within reach of a point: the one remembered on this floor if it is
   * still in reach, otherwise the nearest.
   * @param {{x:number,z:number}} pos
   * @param {number} floorNumber
   * @returns {object|null}
   */
  nearest(pos, floorNumber) {
    const reach = CONFIG.hiding.reach;
    const remembered = this.remembered.get(floorNumber) ?? null;
    let best = null;
    let bestDist = reach;
    for (const spot of this.spots) {
      const d = Math.hypot(spot.x - pos.x, spot.z - pos.z);
      if (d > reach) continue;
      if (spot.id === remembered?.id) return spot;
      if (d <= bestDist) {
        bestDist = d;
        best = spot;
      }
    }
    return best;
  }

  /**
   * Get into a spot and remember it for this floor.
   * @param {object} spot
   * @param {number} floorNumber
   */
  enter(spot, floorNumber) {
    this.spot = spot;
    this.remembered.set(floorNumber, spot);
  }

  /** Get out of the spot. The floor still remembers it. */
  leave() {
    this.spot = null;
  }

  /**
   * The spot a noise event gives away, if any: a live noise whose origin is
   * within revealRadius of a spot. The loudest case is the same spot twice.
   * @param {import('./NoiseField.js').NoiseField} noise
   * @returns {object|null} the spot the Manager should check
   */
  revealedBy(noise) {
    if (!noise || noise.level <= 0) return null;
    const radius = CONFIG.hiding.revealRadius;
    let best = null;
    let bestDist = radius;
    for (const spot of this.spots) {
      const d = Math.hypot(spot.x - noise.origin.x, spot.z - noise.origin.z);
      if (d <= bestDist) {
        bestDist = d;
        best = spot;
      }
    }
    return best;
  }
}
