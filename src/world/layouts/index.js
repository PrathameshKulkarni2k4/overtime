/**
 * Q14 — the partition cells of a floor, by its map.
 *
 * The Manager's sight rule needs to know which cells of the floor he stands on
 * carry a cubicle screen, and what he is handed is the map (`manager.grid`),
 * not the World: Game loads a floor into him as `manager.grid = this.map` (and
 * again after a rearrange). This module turns that map back into the floor's
 * `partitions` list, the way World.entryFor() turns it back into the floor's
 * meta.
 *
 * It is data only — no three.js, no World — so importing it costs nothing and
 * there is no cycle (World imports the layouts; the layouts import nothing).
 */
import { FLOOR_1, FLOOR_1_META } from './floor1.js';
import { FLOOR_2, FLOOR_2_META } from './floor2.js';
import { FLOOR_3, FLOOR_3_META } from './floor3.js';
import { FLOOR_4, FLOOR_4_META } from './floor4.js';
import { FLOOR_5, FLOOR_5_META } from './floor5.js';
import {
  TRIAGE, TRIAGE_META,
  WARD, WARD_META,
  THEATRE, THEATRE_META,
  PHARMACY, PHARMACY_META,
  RECORDS, RECORDS_META,
} from './night2/index.js';

/** Every floor of both buildings: its map and the meta its partitions live in. */
const FLOORS = [
  { map: FLOOR_1, meta: FLOOR_1_META },
  { map: FLOOR_2, meta: FLOOR_2_META },
  { map: FLOOR_3, meta: FLOOR_3_META },
  { map: FLOOR_4, meta: FLOOR_4_META },
  { map: FLOOR_5, meta: FLOOR_5_META },
  { map: TRIAGE, meta: TRIAGE_META },
  { map: WARD, meta: WARD_META },
  { map: THEATRE, meta: THEATRE_META },
  { map: PHARMACY, meta: PHARMACY_META },
  { map: RECORDS, meta: RECORDS_META },
];

/**
 * The partition cells of the floor whose map this is, as "cx,cz" keys.
 *
 * The map is matched by its rows, the same way World.entryFor() matches it, so
 * a caller that only has the grid still finds the right floor — and a map that
 * is no floor at all (the synthetic rooms the unit tests build) answers an
 * empty set: nothing blocks the Manager's sight there.
 *
 * The cells are the layout's list. World.placePartitions() is what decides
 * whether a listed cell may stand, and it puts the cells it placed into
 * `world.blocked`, which is the set the Manager is given; a cell the rule
 * refused is therefore not in `blocked`, and the sight rule intersects the two
 * sets — so only a screen that is actually standing blocks his sight.
 *
 * @param {string[]} layout the floor's string map
 * @returns {Set<string>} "cx,cz" keys
 */
export function partitionCellsFor(layout) {
  const out = new Set();
  if (!Array.isArray(layout)) return out;
  const floor = FLOORS.find(({ map }) => (
    map.length === layout.length && map.every((row, i) => row === layout[i])
  ));
  for (const cell of floor?.meta?.partitions ?? []) out.add(`${cell.cx},${cell.cz}`);
  return out;
}
