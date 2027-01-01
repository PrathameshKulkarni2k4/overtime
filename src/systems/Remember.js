import { CONFIG } from '../config.js';

/**
 * The second night (docs/story/twists.md 5): one line of state, written once
 * at the ending and read once at boot. Nothing else in the game writes it.
 */

/** The record an absent key reads as: night 1, nothing remembered. */
export function emptyRemember() {
  return { nights: 0, ending: null, floor: null, filed: [] };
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
 * Read what the building remembers. A missing key, a corrupt value or a
 * storage that throws all read as night 1, so the hook only ever reads.
 * @param {object|null} [storage] localStorage, or a test double of it
 * @param {string} [key]
 * @returns {{nights: number, ending: string|null, floor: number|null, filed: string[]}}
 */
export function readRemember(storage = defaultStorage(), key = CONFIG.remember.key) {
  const blank = emptyRemember();
  if (!storage || typeof storage.getItem !== 'function') return blank;
  let raw = null;
  try {
    raw = storage.getItem(key);
  } catch {
    return blank;
  }
  if (!raw) return blank;
  let saved = null;
  try {
    saved = JSON.parse(raw);
  } catch {
    return blank;
  }
  if (!saved || typeof saved !== 'object') return blank;
  const nights = Number.isFinite(Number(saved.nights)) ? Math.max(0, Math.round(Number(saved.nights))) : 0;
  const floor = Number.isFinite(Number(saved.floor)) ? Number(saved.floor) : null;
  return {
    nights,
    ending: typeof saved.ending === 'string' ? saved.ending : null,
    floor,
    filed: Array.isArray(saved.filed) ? saved.filed.filter((id) => typeof id === 'string') : [],
  };
}

/**
 * Write the night down, just before the ending screen. nights counts up.
 * @param {object|null} [storage]
 * @param {{nights?: number, ending?: string, floor?: number, filed?: string[]}} record
 * @param {string} [key]
 * @returns {{nights: number, ending: string|null, floor: number|null, filed: string[]}} what was written
 */
export function writeRemember(storage = defaultStorage(), record = {}, key = CONFIG.remember.key) {
  const out = {
    nights: Number.isFinite(Number(record.nights)) ? Math.max(0, Math.round(Number(record.nights))) : 1,
    ending: typeof record.ending === 'string' ? record.ending : null,
    floor: Number.isFinite(Number(record.floor)) ? Number(record.floor) : null,
    filed: Array.isArray(record.filed) ? record.filed.slice() : [],
  };
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(key, JSON.stringify(out));
    } catch {
      // A full or refused store is not the end of the night.
    }
  }
  return out;
}
