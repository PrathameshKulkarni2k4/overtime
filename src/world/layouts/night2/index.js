/**
 * Night 2 — the second building: the Annexe, the disused hospital wing the
 * office shares a lift shaft with.
 *
 * The first night's five floors live in `src/world/layouts/floor1.js` … and are
 * keyed 1–5 in World.js's FLOORS. This building is the same data in the same
 * shape — a 16 × 24 string map, a patrol loop, and a meta block — gathered
 * under one object so the night picker and the task chain (Q9) can read a whole
 * night at once.
 *
 *   NIGHT_2.floors[1]  { map, patrol, floor, name, spawn, lift, task, hides,
 *                        lamps, dressing }
 *
 * A floor entry is exactly what FLOORS holds for the first night's floors, so
 * World reads it the same way: the same cell keys, the same characters ('#'
 * wall, '.' floor, 'P' spawn, 'T' task, 'H' hide).
 *
 * World.js exposes this same object as FLOORS_NIGHT_2 and looks in it in
 * entryFor(), so a second-night map's name, lamp cells and patrol loop resolve
 * exactly as a first-night map's do. FLOORS itself stays night 1's building,
 * keys 1–5: the lift's shaft noise walks every key of it, and a floor number
 * with no layout has to keep answering null (tests/lift-shaft.test.js).
 */
import { TRIAGE, TRIAGE_PATROL, TRIAGE_META } from './floor1.js';
import { WARD, WARD_PATROL, WARD_META } from './floor2.js';
import { THEATRE, THEATRE_PATROL, THEATRE_META } from './floor3.js';
import { PHARMACY, PHARMACY_PATROL, PHARMACY_META } from './floor4.js';
import { RECORDS, RECORDS_PATROL, RECORDS_META } from './floor5.js';

/** The five floors of the second building, keyed by the building's own floor number. */
export const NIGHT_2_FLOOR_LIST = {
  1: { map: TRIAGE, patrol: TRIAGE_PATROL, ...TRIAGE_META },
  2: { map: WARD, patrol: WARD_PATROL, ...WARD_META },
  3: { map: THEATRE, patrol: THEATRE_PATROL, ...THEATRE_META },
  4: { map: PHARMACY, patrol: PHARMACY_PATROL, ...PHARMACY_META },
  5: { map: RECORDS, patrol: RECORDS_PATROL, ...RECORDS_META },
};

/** The second building, as one object: what the night picker and Q9's task chain read. */
export const NIGHT_2 = {
  night: 2,
  building: 'The Annexe',
  theme: 'hospital wing',
  // One line per floor, in the building's own order: the floor's one idea.
  ideas: {
    1: 'Triage — the waiting room, and the desk you are called to.',
    2: 'Ward — two bays of beds, and the drug trolley at the far end.',
    3: 'Theatre — one big room with the table in it, and everything else kept out.',
    4: 'Pharmacy — the dispensary, and the stacks between the aisles.',
    5: 'Records — the archive on the top floor, where the file is.',
  },
  floors: NIGHT_2_FLOOR_LIST,
};

/**
 * The five floors again, keyed by the FLOORS keying World.js uses for the first
 * night — a plain { map, patrol, ...meta } table, so a caller that wants the
 * second night's floors without knowing about NIGHT_2 can read them the way it
 * reads FLOORS. (World.js exports this same object as FLOORS_NIGHT_2.)
 */
export const NIGHT_2_FLOORS = NIGHT_2_FLOOR_LIST;

export { TRIAGE, TRIAGE_PATROL, TRIAGE_META } from './floor1.js';
export { WARD, WARD_PATROL, WARD_META } from './floor2.js';
export { THEATRE, THEATRE_PATROL, THEATRE_META } from './floor3.js';
export { PHARMACY, PHARMACY_PATROL, PHARMACY_META } from './floor4.js';
export { RECORDS, RECORDS_PATROL, RECORDS_META } from './floor5.js';
