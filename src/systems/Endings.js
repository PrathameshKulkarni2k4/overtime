import { CONFIG } from '../config.js';
import { FLOOR_5_META } from '../world/layouts/floor5.js';

/**
 * The four endings (docs/story/twists.md 4). Evaluated once, at 9:00 am, in
 * this order, first match wins. Pure: no three.js, no DOM.
 */

/** The four ending keys, in the order they are evaluated. */
export const ENDING_ORDER = ['left', 'appointed', 'disputed', 'filed'];

/** The corner office: the floor-5 task cell, in world metres. */
export function cornerOfficeCentre(config = CONFIG) {
  return {
    x: (FLOOR_5_META.task.cx + 0.5) * config.cell,
    z: (FLOOR_5_META.task.cz + 0.5) * config.cell,
  };
}

/**
 * Is the player inside the corner office - the room the Manager never enters?
 * @param {{x:number, z:number}} position the player's position, in world metres
 * @param {object} [config]
 * @returns {boolean} within CONFIG.endings.cornerOfficeRadius of the task cell centre
 */
export function inCornerOffice(position, config = CONFIG) {
  if (!position) return false;
  const centre = cornerOfficeCentre(config);
  return Math.hypot(position.x - centre.x, position.z - centre.z) <= config.endings.cornerOfficeRadius;
}

/**
 * Which ending the night earns. The four rows of twists.md 4, in order:
 *   1. left       fewer than five fields filed
 *   2. appointed  five filed, the record read, on floor 5 in the corner office
 *   3. disputed   five filed, the reply sent to the blank sender
 *   4. filed      five filed - everything else
 * @param {{filed?: number, flags?: object, floorNumber?: number, corner?: boolean}} [night]
 *        filed: how many tasks were filed; flags: { readRecord, replied };
 *        floorNumber: the floor the player was on at 9:00 am; corner: inCornerOffice()
 * @returns {'filed'|'left'|'disputed'|'appointed'}
 */
export function pickEnding({ filed = 0, flags = {}, floorNumber = 0, corner = false } = {}) {
  if (filed < 5) return 'left';
  if (flags.readRecord && floorNumber === 5 && corner) return 'appointed';
  if (flags.replied) return 'disputed';
  return 'filed';
}
