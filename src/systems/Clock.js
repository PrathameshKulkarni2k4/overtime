import { CONFIG } from '../config.js';

/**
 * Game minutes as the building clock's label: '8:14 pm'. Minutes past midnight,
 * so 24:00 + 540 (the end of the night) reads '9:00 am'.
 * @param {number} minutes
 * @returns {string}
 */
export function formatClockLabel(minutes) {
  const total = ((Number(minutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(total / 60);
  const m = Math.floor(total % 60);
  const suffix = h24 >= 12 ? 'pm' : 'am';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export class Clock {
  constructor({ startMinutes, endMinutes, minutesPerSecond } = CONFIG.clock) {
    this.startMinutes = startMinutes;
    this.endMinutes = endMinutes;
    this.minutesPerSecond = minutesPerSecond;
    this.minutes = startMinutes;
  }

  tick(dt) {
    this.minutes = Math.min(this.endMinutes, this.minutes + dt * this.minutesPerSecond);
  }

  /**
   * Jump the clock forward by game minutes (filing a task, being caught).
   * @param {number} minutes
   */
  advance(minutes) {
    this.minutes = Math.min(this.endMinutes, this.minutes + minutes);
  }

  get progress() {
    return (this.minutes - this.startMinutes) / (this.endMinutes - this.startMinutes);
  }

  get done() {
    return this.minutes >= this.endMinutes;
  }

  get label() {
    return formatClockLabel(this.minutes);
  }
}

/* ------------------------------------------------------------------- Q5
 * The night's real duration, and the best time on this device.
 * The Clock above is the building's clock (8:14 pm to 9:00 am at 0.4 game
 * minutes a second). NightTimer is the player's: wall-clock seconds from the
 * title overlay going down (Game.startNight) to the ending (Game.endNight).
 * The two are unrelated on purpose - filing a task jumps the building's clock
 * forty minutes and the run time does not move. Pausing counts: the brief asks
 * for wall-clock from the start of the night to the ending.
 */

/** The localStorage key the best time on this device is kept under. */
export const BEST_TIME_STORAGE_KEY = 'overtime.bestTime.v1';

/** Wall-clock milliseconds. Injected into NightTimer so a test can drive it. */
function wallClockNow() {
  return Date.now();
}

/**
 * A wall-clock stopwatch for one night. `now` returns milliseconds and
 * defaults to Date.now(); a test passes its own and steps it.
 */
export class NightTimer {
  /**
   * @param {{now?: () => number}} [options]
   */
  constructor({ now = wallClockNow } = {}) {
    this.now = typeof now === 'function' ? now : wallClockNow;
    this.startedAt = null;
    this.stoppedAt = null;
  }

  /** The night begins. Safe to call twice: the first start is the one kept. */
  start() {
    if (this.startedAt === null) this.startedAt = this.now();
    this.stoppedAt = null;
    return this.startedAt;
  }

  /**
   * The night ends.
   * @returns {number|null} the run in seconds, or null when the night never started
   */
  stop() {
    if (this.startedAt === null) return null;
    if (this.stoppedAt === null) this.stoppedAt = this.now();
    return this.elapsedSeconds;
  }

  /** Back to not-started, for a fresh night in the same page. */
  reset() {
    this.startedAt = null;
    this.stoppedAt = null;
  }

  /**
   * Q19: pick the stopwatch up from a saved run. The night carries on from the
   * seconds it had when it was left, so the ending's run time is the whole
   * night across both sittings rather than only the last one.
   * @param {number} [seconds] the run so far, in seconds; anything that is not
   *        a positive number is a fresh start
   * @returns {number} startedAt, in milliseconds
   */
  resume(seconds = 0) {
    const value = Number(seconds);
    const already = Number.isFinite(value) && value > 0 ? value : 0;
    this.startedAt = this.now() - already * 1000;
    this.stoppedAt = null;
    return this.startedAt;
  }

  /** True between start() and stop(). */
  get running() {
    return this.startedAt !== null && this.stoppedAt === null;
  }

  /** Seconds so far, 0 before the start. Never negative, never NaN. */
  get elapsedSeconds() {
    if (this.startedAt === null) return 0;
    const end = this.stoppedAt === null ? this.now() : this.stoppedAt;
    const ms = Number(end) - Number(this.startedAt);
    return Number.isFinite(ms) ? Math.max(0, ms / 1000) : 0;
  }
}

/**
 * Format real seconds as a speedrun clock: '12:34' under an hour, '1:02:34'
 * past one. Whole seconds, the way a stopwatch on a wall reads.
 * @param {number} seconds
 * @returns {string}
 */
export function formatRunTime(seconds) {
  const value = Number(seconds);
  const total = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}`
    : `${minutes}:${rest}`;
}

/**
 * The best time saved on this device, in seconds.
 * A missing key, a corrupt value, a value that is not a positive number, or a
 * storage that throws all read as "no best yet" (null).
 * @param {object|null} [storage] localStorage, or a test double of it
 * @returns {number|null}
 */
export function readBestSeconds(storage) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  let raw = null;
  try {
    raw = storage.getItem(BEST_TIME_STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw === null || raw === undefined || raw === '') return null;
  let saved = null;
  try {
    saved = JSON.parse(raw);
  } catch {
    return null;
  }
  const value = saved && typeof saved === 'object' ? saved.seconds : saved;
  // A number, or a string that reads as one. A boolean, a null or a word is
  // not a time: 'true' is not 1 second.
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const seconds = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return seconds;
}

/**
 * Save a best time. Anything that is not a positive number, and any storage
 * that refuses the write, is silently dropped - the ending screen must never
 * break over a score.
 * @param {object|null} [storage]
 * @param {number} seconds
 * @returns {number|null} what was written, or null when nothing was
 */
export function writeBestSeconds(storage, seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (!storage || typeof storage.setItem !== 'function') return null;
  try {
    storage.setItem(BEST_TIME_STORAGE_KEY, JSON.stringify({ seconds: value }));
  } catch {
    return null;
  }
  return value;
}

/**
 * Record a finished run against the best on this device.
 * The faster of the two is what stays saved, and what the ending screen shows.
 * @param {object|null} [storage]
 * @param {number|null} seconds the run that just ended
 * @returns {{best: number|null, improved: boolean}}
 */
export function recordBestTime(storage, seconds) {
  const run = Number(seconds);
  if (seconds === null || seconds === undefined || !Number.isFinite(run) || run <= 0) {
    return { best: readBestSeconds(storage), improved: false };
  }
  const previous = readBestSeconds(storage);
  if (previous === null || run < previous) {
    writeBestSeconds(storage, run);
    return { best: run, improved: true };
  }
  return { best: previous, improved: false };
}
