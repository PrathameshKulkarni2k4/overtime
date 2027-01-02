/**
 * Q20: the night's record - what the run actually did.
 *
 * Five counters, and every one of them is written by the run itself, at the
 * moment the thing happens:
 *
 *   fields filed   Game.filedTasks.length (the task system's own count)
 *   times caught   noteCaught(), called from Game.caught() - the moment the
 *                  Manager has the player
 *   minutes lost   the minutes the building's clock actually moved when that
 *                  catch advanced it (CONFIG.clock.caughtPenalty, clamped by
 *                  the end of the night)
 *   the loudest    the peak radius ever handed to the noise field by the
 *                  player's own action, kept with its cause (a sprint, a phone,
 *                  the printer, the lift, ...)
 *   the ending     pickEnding()'s answer, passed in at endNight()
 *
 * Nothing here invents a number: an untouched record reads its own zeros, and
 * the view is what the ending screen prints.
 *
 * This module is pure - no three.js, no DOM, no string table. The words live in
 * src/ui/strings.js, under `end.record.*`.
 */

/**
 * The causes the record can name. Every one of them has an
 * `end.record.loud.<cause>` line in the string table.
 */
export const LOUD_CAUSES = [
  'sprint',    // the player's own sprint (CONFIG.noise.sprint, scaled)
  'walk',      // the player's own walk
  'crouch',    // the player's own crouch
  'phone',     // a desk phone ringing on the floor (PHONE_NOISE_RADIUS)
  'printer',   // holding E at the printer (the night-1 task object)
  'lift',      // the lift's call button, its travel and its ding
  'work',      // the hold pulses and any other task object (CONFIG.interact.workNoise)
  'reply',     // the reply to the blank sender (CONFIG.task.replyNoiseRadius)
  'battery',   // swapping a torch battery (CONFIG.torch.swapNoiseRadius)
  'other',     // a cause the record does not have a word for
];

/** The cause a record that never heard a noise reads as: 'nothing'. */
export const NO_LOUD_CAUSE = 'none';

/** A number that can be counted: a finite number, or nothing (0). */
function count(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * One night's record. Built once per Game; written to as the night runs.
 */
export class NightRecord {
  constructor() {
    /** Times the Manager caught the player. */
    this.caught = 0;
    /** Game minutes the clock lost to those catches. */
    this.minutesLost = 0;
    /** The loudest radius ever emitted by the player's own action, in metres. */
    this.peakNoise = 0;
    /** The cause of that peak: one of LOUD_CAUSES, or null when nothing was loud. */
    this.loudest = null;
  }

  /**
   * The player's own action made a noise. The loudest one stands, and its cause
   * is kept with it; a quieter noise afterwards does not replace it.
   * @param {number} radius how far it carried, in metres (already scaled)
   * @param {string} cause one of LOUD_CAUSES
   * @returns {number} the peak so far
   */
  noteNoise(radius, cause) {
    const value = Number(radius);
    if (!Number.isFinite(value) || value <= 0) return this.peakNoise;
    if (value > this.peakNoise) {
      this.peakNoise = value;
      this.loudest = LOUD_CAUSES.includes(cause) ? cause : 'other';
    }
    return this.peakNoise;
  }

  /**
   * The Manager caught the player, and the clock lost `minutes` to it.
   * @param {number} minutes the minutes the clock actually moved
   * @returns {number} the catches so far
   */
  noteCaught(minutes) {
    this.caught += 1;
    this.minutesLost += count(minutes);
    return this.caught;
  }

  /**
   * R5: put a saved record back on this one - the catches, the minutes the
   * clock lost, the loudest noise and its cause. A night picked up again
   * carries the record of the whole night, both sittings.
   *
   * Read defensively, like the save's own soft fields: no record at all (a v1
   * save written before R5), a field that is not a number, a negative, a cause
   * the record has no word for - each reads as its own honest zero, and never
   * as a dead save. The save has already held the numbers to their range
   * (NightSave.js's cleanRecord); this only refuses nonsense.
   * @param {object|null|undefined} saved the record as the save holds it
   * @returns {this}
   */
  restore(saved) {
    const src = saved && typeof saved === 'object' ? saved : {};
    this.caught = Math.round(count(src.caught));
    this.minutesLost = count(src.minutesLost);
    this.peakNoise = count(src.peakNoise);
    this.loudest = LOUD_CAUSES.includes(src.loudest) ? src.loudest : null;
    return this;
  }

  /** Back to an untouched record: a fresh night. */
  reset() {
    this.caught = 0;
    this.minutesLost = 0;
    this.peakNoise = 0;
    this.loudest = null;
    return this;
  }

  /**
   * The record as the ending screen reads it.
   * @param {{filed?: number, filedTotal?: number, ending?: string|null}} [extra]
   *        what the game already knows: the task system's count and the night's
   *        own total, and the ending pickEnding() answered
   * @returns {{filed:number, filedTotal:number, caught:number, minutesLost:number,
   *            loudest:string, peakNoise:number, ending:string|null}}
   */
  view({ filed = 0, filedTotal = 0, ending = null } = {}) {
    return recordView(this, { filed, filedTotal, ending });
  }
}

/**
 * The record as the ending screen reads it, from anything that might be one.
 * A Game-shaped object in a test with no record on it, a record with a
 * nonsense value on it, or nothing at all all read as an untouched record -
 * every counter at its honest zero.
 * @param {object|null|undefined} record a NightRecord, or nothing
 * @param {{filed?: number, filedTotal?: number, ending?: string|null}} [extra]
 * @returns {{filed:number, filedTotal:number, caught:number, minutesLost:number,
 *            loudest:string, peakNoise:number, ending:string|null}}
 */
export function recordView(record, { filed = 0, filedTotal = 0, ending = null } = {}) {
  const src = record && typeof record === 'object' ? record : {};
  return {
    filed: Math.round(count(filed)),
    filedTotal: Math.round(count(filedTotal)),
    caught: Math.round(count(src.caught)),
    minutesLost: Math.round(count(src.minutesLost)),
    loudest: LOUD_CAUSES.includes(src.loudest) ? src.loudest : NO_LOUD_CAUSE,
    peakNoise: count(src.peakNoise),
    ending: typeof ending === 'string' ? ending : null,
  };
}
