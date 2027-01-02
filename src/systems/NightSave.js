import { CONFIG } from '../config.js';
import { taskOrderFor } from './TaskSystem.js';
import { LOUD_CAUSES } from './NightRecord.js';

/**
 * Q19: the night that can be left and picked up.
 *
 * One small JSON object in localStorage, under CONFIG.save.key, written when
 * the night changes (the floor, a task filed, the keycard, a note) and deleted
 * when the night ends. Read once at boot, to put the continue line on the
 * title, and again when the player presses it.
 *
 * The shape, and nothing else:
 *
 *   {
 *     "v": 1,                       the save format (CONFIG.save.version)
 *     "night": 1,                   1 the office, 2 the Annexe
 *     "floor": 3,                   the floor the player was on
 *     "taskId": "stamp",            the task they were on
 *     "filed": 2,                   how many are filed (index or index + 1)
 *     "keycard": 2,                 the keycard level
 *     "minutes": 741.5,             the building's clock, in game minutes
 *     "flags": { "seenNotice": false, "readRecord": false, "replied": false },
 *     "notes": { "stages": { "1": 1 }, "padSigned": false },
 *     "remember": 0,                the night count the title line reads
 *     "runSeconds": 143.2,          the wall-clock run so far
 *     "record": { "caught": 1, "minutesLost": 20,   R5: the night's record
 *                 "peakNoise": 12, "loudest": "sprint" }   (Q20, so far)
 *   }
 *
 * A missing key, a corrupt value, a save from another version, or a field out
 * of range all read as no save at all - the title simply has no continue line.
 * The five soft fields (the flags, the notes, the remember count, the run
 * timer and the record) are read defensively rather than rejected: they can
 * only ever come back as their safe empty value. A v1 save written before R5
 * has no `record` on it and reads with every counter at zero - the same shape
 * this build writes.
 */

/** The save format this build writes and reads (CONFIG.save.version). */
export const SAVE_VERSION = CONFIG.save.version;

/** What an absent or unusable save reads as: there is no night to continue. */
export function emptySave() {
  return null;
}

/** A whole number, and only a whole number - '3', null, NaN and 3.5 are not. */
const whole = (value) => (typeof value === 'number' && Number.isInteger(value) ? value : null);

/** A finite number inside [min, max], or null. */
function inRange(value, min, max) {
  const n = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

/** The three story flags, each only ever true or false. */
function cleanFlags(flags) {
  const src = flags && typeof flags === 'object' ? flags : {};
  return {
    seenNotice: src.seenNotice === true,
    readRecord: src.readRecord === true,
    replied: src.replied === true,
  };
}

/** The notes read: how many holds each floor's note has spent (0-2), and the pad. */
function cleanNotes(notes, config) {
  const src = notes && typeof notes === 'object' ? notes : {};
  const rawStages = src.stages && typeof src.stages === 'object' ? src.stages : {};
  const stages = {};
  for (const [floor, count] of Object.entries(rawStages)) {
    const f = Number(floor);
    const c = Number(count);
    if (!Number.isInteger(f) || f < 1 || f > config.save.maxFloor) continue;
    if (!Number.isFinite(c) || c <= 0) continue;
    stages[String(f)] = Math.min(config.save.maxNoteStages, Math.round(c));
  }
  return { stages, padSigned: src.padSigned === true };
}

/** A number held to [0, max]: nonsense and negatives read as zero, a value
 *  above the cap is held to it - a bad record never kills the save. */
function held(value, max) {
  const n = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
}

/**
 * R5: the night's record as a save holds it - the catches, the minutes the
 * clock lost, the loudest noise and its cause. Soft, like the flags: no record
 * on the save (a v1 save written before R5), a record that is not an object, a
 * field that is not a number or is negative, a cause the record has no word
 * for - each reads as its own honest zero, never as a dead save. A count over
 * CONFIG.save.maxCaught, a noise over CONFIG.save.maxPeakNoise or minutes lost
 * beyond the length of the night is held to the cap rather than rejected.
 * `loudest` is null when nothing was loud, which is what NightRecord starts at.
 */
function cleanRecord(record, config) {
  const src = record && typeof record === 'object' ? record : {};
  const nightMinutes = config.clock.endMinutes - config.clock.startMinutes;
  const caught = whole(src.caught);
  return {
    caught: caught === null || caught < 0 ? 0 : Math.min(caught, config.save.maxCaught),
    minutesLost: held(src.minutesLost, nightMinutes),
    peakNoise: held(src.peakNoise, config.save.maxPeakNoise),
    loudest: LOUD_CAUSES.includes(src.loudest) ? src.loudest : null,
  };
}

/**
 * A save as this build understands it, or null.
 * @param {unknown} raw the parsed JSON (or anything else)
 * @param {object} [config] the CONFIG object
 * @returns {object|null}
 */
export function sanitiseSave(raw, config = CONFIG) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  // A save from another version of the game is ignored, not migrated.
  if (whole(raw.v) !== config.save.version) return null;
  // The night: one of the two buildings this build has.
  const night = whole(raw.night);
  if (night !== config.night.default && night !== config.night.annexe) return null;
  // The floor: one of the five.
  const floor = whole(raw.floor);
  if (floor === null || floor < config.save.minFloor || floor > config.save.maxFloor) return null;
  // The task: one of the night's own five, in its order.
  const order = taskOrderFor(night);
  const index = typeof raw.taskId === 'string' ? order.indexOf(raw.taskId) : -1;
  if (index < 0) return null;
  // The filed count: the task's own index, or one more once it is filed.
  const filed = whole(raw.filed);
  if (filed === null || filed < index || filed > index + 1) return null;
  // The keycard: a level the game can hand out.
  const keycard = whole(raw.keycard);
  if (keycard === null || keycard < 0 || keycard > config.keycard.maxLevel) return null;
  // The clock: somewhere inside the night the clock runs.
  const minutes = inRange(raw.minutes, config.clock.startMinutes, config.clock.endMinutes);
  if (minutes === null) return null;
  // The run timer and the night count: soft, so they fall back to zero.
  const runSeconds = inRange(raw.runSeconds, 0, Number.MAX_SAFE_INTEGER) ?? 0;
  const remember = whole(raw.remember);
  return {
    v: config.save.version,
    night,
    floor,
    taskId: raw.taskId,
    filed,
    keycard,
    minutes,
    flags: cleanFlags(raw.flags),
    notes: cleanNotes(raw.notes, config),
    remember: remember === null || remember < 0 ? 0 : remember,
    runSeconds,
    record: cleanRecord(raw.record, config),
  };
}

/** The browser's localStorage, or null where there is none (a node test). */
export function defaultStorage() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return null;
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * Read the night that was left unfinished. A missing key, a corrupt value, a
 * save from another version, a field out of range, or a storage that throws
 * all read as no save.
 * @param {object|null} [storage] localStorage, or a test double of it
 * @param {string} [key]
 * @returns {object|null} the save, or null
 */
export function readSave(storage = defaultStorage(), key = CONFIG.save.key) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  let raw = null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (typeof raw !== 'string' || raw === '') return null;
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  return sanitiseSave(parsed);
}

/**
 * Write the night down. Anything this build cannot read back is not written,
 * and a storage that refuses the write is swallowed - a full or blocked store
 * must never end the night.
 * @param {object|null} [storage]
 * @param {object} record the night's state
 * @param {string} [key]
 * @returns {object|null} what was written, or null when nothing was
 */
export function writeSave(storage = defaultStorage(), record = {}, key = CONFIG.save.key) {
  const clean = sanitiseSave(record);
  if (!clean) return null;
  if (!storage || typeof storage.setItem !== 'function') return null;
  try {
    storage.setItem(key, JSON.stringify(clean));
  } catch {
    return null;
  }
  return clean;
}

/**
 * Delete the save: the night is over, or the player chose a fresh start.
 * @param {object|null} [storage]
 * @param {string} [key]
 * @returns {boolean} true when a key was removed
 */
export function clearSave(storage = defaultStorage(), key = CONFIG.save.key) {
  if (!storage || typeof storage.removeItem !== 'function') return false;
  try {
    storage.removeItem(key);
  } catch {
    return false;
  }
  return true;
}
