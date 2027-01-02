/**
 * S2 — Something random in the desks.
 *
 * The drawers in the office are not all the same. Each desk and filing cabinet
 * the dressing places has one drawer in it, and what is in that drawer comes
 * off a table the run was given: a spare battery, a keycard upgrade, a note —
 * and sometimes a desk phone that rings and gives you away.
 *
 * The table is seeded per run so it can be tested. Nothing here is random in
 * the Math.random sense: the seed is an integer the game derives from the run
 * (the night and the night count the save holds) and passes in, and the same
 * seed always lays out the same drawers — the same index gives the same entry
 * on every machine, every boot, every test run.
 *
 * Pure: no three.js, no DOM, no state. The hash is src/art/noise.js's own
 * integer hash, the one the rest of the game's seeded work is built on.
 */
import { hash2i } from '../art/noise.js';

/** The four things a drawer can hold, in the order the roll walks them. */
export const DRAWER_KINDS = Object.freeze(['battery', 'keycard', 'note', 'phone']);

/**
 * How often each one turns up, in parts of 100. The battery is the common one
 * (it is a spare for the torch), the note is the flavour, the keycard is the
 * good night, and the phone — the one that gives you away — is rare: one drawer
 * in ten.
 */
export const DRAWER_WEIGHTS = Object.freeze({ battery: 40, keycard: 20, note: 30, phone: 10 });

/** The id prefix the drawers go into the interact list under. */
export const DRAWER_ID_PREFIX = 'drawer:';

/**
 * The run's seed, in integer form: the night being played and the run value
 * the save already holds (remember.nights, the number of nights the building
 * remembers). Both are in the save, so a night picked up again has the same
 * seed and the same drawers it had before it was left.
 * @param {{night?: number, run?: number}} [run]
 * @returns {number} a 32-bit unsigned integer
 */
export function runSeed({ night = 1, run = 0 } = {}) {
  const n = Math.round(Number(night) || 0);
  const r = Math.round(Number(run) || 0);
  let h = Math.imul(n | 0, 0x9e3779b1) ^ Math.imul(r | 0, 0x85ebca6b) ^ 0x51ed270b;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}

/**
 * The index one drawer has in the run's table: the floor it stands on and its
 * place in that floor's row of drawers. Every floor's drawers are therefore a
 * different row of the same table, and none of them collides with another's.
 * @param {number} floor 1..5
 * @param {number} ordinal 0-based position in the floor's drawer list
 * @returns {number}
 */
export function drawerIndex(floor, ordinal) {
  const f = Math.max(0, Math.round(Number(floor) || 0));
  const o = Math.max(0, Math.round(Number(ordinal) || 0));
  return f * 1000 + o;
}

/** The id a drawer's interactable carries. */
export function drawerItemId(index) {
  return `${DRAWER_ID_PREFIX}${Math.round(Number(index) || 0)}`;
}

/**
 * What is in one drawer. The same seed and the same index always give the same
 * entry; two seeds give two different tables.
 * @param {number} seed the run's seed (runSeed())
 * @param {number} index the drawer's index in the table (drawerIndex())
 * @returns {{kind: string, index: number, id: string, labelKey: string}}
 *          kind is one of DRAWER_KINDS; labelKey is the string table key the
 *          card it shows is read from (src/ui/strings.js)
 */
export function drawerLoot(seed, index) {
  const i = Math.round(Number(index) || 0);
  const roll = hash2i(i, 0, Math.round(Number(seed) || 0)) * 100;
  const total = DRAWER_KINDS.reduce((sum, kind) => sum + DRAWER_WEIGHTS[kind], 0);
  let edge = (roll / 100) * total;
  let kind = DRAWER_KINDS[DRAWER_KINDS.length - 1];
  for (const candidate of DRAWER_KINDS) {
    edge -= DRAWER_WEIGHTS[candidate];
    if (edge < 0) {
      kind = candidate;
      break;
    }
  }
  return { kind, index: i, id: drawerItemId(i), labelKey: `loot.${kind}` };
}

/**
 * A whole floor's row of drawers at once — the same entries drawerLoot() gives,
 * one per drawer, in order. Handy for a test and for reading the table.
 * @param {number} seed
 * @param {number} floor
 * @param {number} count how many drawers the floor has
 * @returns {Array<{kind: string, index: number, id: string, labelKey: string}>}
 */
export function drawerTable(seed, floor, count) {
  const n = Math.max(0, Math.round(Number(count) || 0));
  const out = [];
  for (let ordinal = 0; ordinal < n; ordinal++) {
    out.push(drawerLoot(seed, drawerIndex(floor, ordinal)));
  }
  return out;
}
