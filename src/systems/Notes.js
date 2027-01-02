import { CONFIG } from '../config.js';
import { STRINGS } from '../ui/strings.js';
import { TASK_STATE } from './TaskSystem.js';

/**
 * The five story notes (docs/story/twists.md 2): one per floor, one reveal
 * each, and the order is fixed. Pure: no three.js, no DOM, no clock. Game
 * shows the text with hud.showNote() and owns the two flags this system sets.
 */

/** The string key of each floor's note, in floor order. */
export const NOTE_KEYS = {
  1: 'note.reception',
  2: 'note.record',
  3: 'note.sheet',
  4: 'note.server',
  5: 'note.pad',
};

/** The floor-2 record's back page: the second hold, and the only way to Ending D. */
export const NOTE_RECORD_BACK = 'note.record.back';
/** The second night's record: 'Signed by: you / Filed: last night'. */
export const NOTE_RECORD_AGAIN = 'note.record.again';
/** The pad's completion line, shown when the signature completes. */
export const NOTE_PAD_SIGNED = 'note.pad.signed';

/**
 * R2: the Annexe's own five notes, in floor order. Night 2 is the hospital
 * wing, and its five floors carry the Annexe's text, not the office's: the
 * notice at the triage desk, the admission card on the ward's drug trolley,
 * the theatre list, the dispensary label and the file on the records shelf.
 * The same five beats and the same five reveals as NOTE_KEYS, told from the
 * hospital's side. NOTE_KEYS stays night 1's five, untouched.
 */
export const NOTE_KEYS_NIGHT_2 = {
  1: 'note.night2.triage',
  2: 'note.night2.trolley',
  3: 'note.night2.theatre',
  4: 'note.night2.dispensary',
  5: 'note.night2.records',
};

/** The Annexe's floor-2 card turned over: the second hold, and Ending D's knowledge. */
export const NOTE_RECORD_BACK_NIGHT_2 = 'note.night2.trolley.back';
/** The Annexe's card on a night the building remembers: 'Signed for by: you'. */
export const NOTE_RECORD_AGAIN_NIGHT_2 = 'note.night2.trolley.again';

/** The prompt shown while the player stands at the note, per floor. */
export const NOTE_PROMPTS = {
  1: 'hud.note.read',
  2: 'hud.record.read',
  3: 'hud.note.read',
  4: 'hud.note.read',
  5: 'hud.note.read',
};

/** How many holds each floor's note has: the record is read, then turned over. */
const NOTE_STAGES = {
  1: [NOTE_KEYS[1]],
  2: [NOTE_KEYS[2], NOTE_RECORD_BACK],
  3: [NOTE_KEYS[3]],
  4: [NOTE_KEYS[4]],
  5: [NOTE_KEYS[5]],
};

/** The Annexe's holds per floor: the ward's card is read, then turned over. */
const NOTE_STAGES_NIGHT_2 = {
  1: [NOTE_KEYS_NIGHT_2[1]],
  2: [NOTE_KEYS_NIGHT_2[2], NOTE_RECORD_BACK_NIGHT_2],
  3: [NOTE_KEYS_NIGHT_2[3]],
  4: [NOTE_KEYS_NIGHT_2[4]],
  5: [NOTE_KEYS_NIGHT_2[5]],
};

/** The floors that carry a note, in the order they may be read. */
export const NOTE_FLOORS = [1, 2, 3, 4, 5];

/** The two keys that set flags.seenNotice: the office's notice and the Annexe's. */
const NOTICE_KEYS = new Set([NOTE_KEYS[1], NOTE_KEYS_NIGHT_2[1]]);
/** The two back pages that set flags.readRecord: the office's and the Annexe's. */
const RECORD_BACK_KEYS = new Set([NOTE_RECORD_BACK, NOTE_RECORD_BACK_NIGHT_2]);

/**
 * The floors whose task is done: every floor whose job has been filed, plus the
 * floor the player is standing on once its job has been worked.
 * @param {number} index the task system's index (0..4)
 * @param {string} state the task system's state
 * @returns {Set<number>} floor numbers
 */
export function doneFloors(index, state) {
  const done = new Set();
  for (let i = 0; i < index; i++) done.add(i + 1);
  if (state === TASK_STATE.COMPLETE || state === TASK_STATE.FILED) done.add(index + 1);
  return done;
}

/**
 * The note system: five notes, each opened once, in floor order, and only once
 * that floor's task is done - except floor 5, whose note is the pad itself and
 * is read on approach, before the signature.
 * @param {{strings?: object, night?: number, nightId?: number, flags?: object}} [options]
 *        strings: the string table (STRINGS); night: the remembered night count,
 *        which swaps the record for note.record.again; nightId: the night being
 *        played - 2 is the Annexe, which reads its own five notes (R2); flags:
 *        the object the seenNotice and readRecord flags are set on
 */
export function createNoteSystem({ strings = STRINGS, night = 0, nightId = 0, flags = {} } = {}) {
  // floor -> how many holds have been spent on it
  const stages = new Map();
  let padSigned = false;
  // R2: which building's notes this is. 2 is the Annexe; anything else is the
  // office, and the office's five notes are unchanged.
  const annexe = Number(nightId) === CONFIG.night.annexe;

  const spent = (floor) => stages.get(floor) ?? 0;

  /** The keys this floor's note opens with, in order, for this night. */
  function keysFor(floor) {
    if (annexe) {
      return (NOTE_STAGES_NIGHT_2[floor] ?? []).map((key) =>
        (key === NOTE_KEYS_NIGHT_2[2] && night >= 1 ? NOTE_RECORD_AGAIN_NIGHT_2 : key));
    }
    return (NOTE_STAGES[floor] ?? []).map((key) =>
      (key === NOTE_KEYS[2] && night >= 1 ? NOTE_RECORD_AGAIN : key));
  }

  /**
   * Can the note on this floor be opened right now?
   * @param {number} floor 1..5
   * @param {Set<number>} done the floors whose task is done
   * @returns {boolean}
   */
  function available(floor, done) {
    const keys = keysFor(floor);
    if (keys.length === 0) return false;
    if (spent(floor) >= keys.length) return false;       // each note opens once
    for (let f = 1; f < floor; f++) {                    // and in floor order
      if (spent(f) === 0) return false;
    }
    // The floor's task is done - but floor 5's note is the pad itself, read on
    // approach, so it is not held back by the signature it asks for.
    if (floor !== 5 && !(done && typeof done.has === 'function' && done.has(floor))) return false;
    return true;
  }

  /**
   * Hold E on the floor's note: spend the hold and hand back the key to show.
   * @param {number} floor 1..5
   * @param {Set<number>} done the floors whose task is done
   * @returns {{floor:number, stage:number, key:string, text:string, last:boolean}|null}
   */
  function read(floor, done) {
    if (!available(floor, done)) return null;
    const keys = keysFor(floor);
    const stage = spent(floor);
    const key = keys[stage];
    stages.set(floor, stage + 1);
    // The two flags, each set by the one note that earns it - on either
    // building: the office's notice and the Annexe's, the office's back page
    // and the Annexe's card turned over.
    if (NOTICE_KEYS.has(key)) flags.seenNotice = true;
    if (RECORD_BACK_KEYS.has(key)) flags.readRecord = true;
    return { floor, stage, key, text: strings[key] ?? '', last: stage + 1 >= keys.length };
  }

  /** The pad's completion line, once: the signature has been signed. */
  function signedPad() {
    if (padSigned) return null;
    padSigned = true;
    return { key: NOTE_PAD_SIGNED, text: strings[NOTE_PAD_SIGNED] ?? '' };
  }

  return {
    available,
    read,
    signedPad,
    /** The prompt key for a floor's note. */
    promptFor: (floor) => NOTE_PROMPTS[floor] ?? NOTE_PROMPTS[1],
    /** The keys a floor's note opens with, for a test or a HUD. */
    keysFor,
    /** The floors whose note has been opened, in floor order. */
    get opened() {
      return [...stages.keys()].sort((a, b) => a - b);
    },
    /**
     * Q19: which notes are already read, for the save: one number per floor,
     * how many holds that floor's note has spent (0-2), plus the pad's line.
     * @returns {{stages: Record<string, number>, padSigned: boolean}}
     */
    get stages() {
      const out = {};
      for (const floor of [...stages.keys()].sort((a, b) => a - b)) out[String(floor)] = stages.get(floor);
      return { stages: out, padSigned };
    },
    /**
     * Q19: put the notes read back, from a save. A floor that is not one of the
     * five, or a count that is not a positive whole number, is ignored; a count
     * past the floor's own number of holds is held to it, so a note can never
     * read more times than it has text.
     * @param {{stages?: Record<string, number>, padSigned?: boolean}} [saved]
     * @returns {number[]} the floors whose note has been opened
     */
    restore(saved = {}) {
      const raw = saved && typeof saved === 'object' ? saved.stages : null;
      stages.clear();
      for (const [floor, count] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
        const f = Number(floor);
        const c = Number(count);
        if (!Number.isInteger(f) || f < 1 || f > NOTE_FLOORS.length) continue;
        if (!Number.isFinite(c) || c <= 0) continue;
        stages.set(f, Math.min(Math.round(c), (NOTE_STAGES[f] ?? []).length));
      }
      padSigned = saved && saved.padSigned === true;
      return [...stages.keys()].sort((a, b) => a - b);
    },
    get holdSeconds() { return CONFIG.notes.holdSeconds; },
  };
}
