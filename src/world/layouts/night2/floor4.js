/**
 * Night 2, floor 4 — Pharmacy. The dispensary, and the stacks between the aisles.
 *
 * The south half is open floor broken by four pairs of pillars, so the aisles
 * read as shelving; the north rooms are the dispensary, the stock room and the
 * cold store.
 *
 * '#' wall, '.' floor. 'P' the lift-arrival cell (the spawn), 'T' the task
 * object, 'H' a hiding spot.
 */
import { PHARMACY_DRESSING } from './dressing.js';

export const PHARMACY = [
  '########################',
  '#.....#........#.......#',
  '#..P..#..##....#...T...#',
  '#.....#..##....#.......#',
  '#.....#..##....#.......#',
  '#.....#........#.......#',
  '##.#####..###..####.####',
  '#......................#',
  '#..##..#..##..#..##....#',
  '#......................#',
  '#..##..#..##..#..##....#',
  '#......................#',
  '#..H.......H.......H...#',
  '#......................#',
  '#......................#',
  '########################',
];

export const PHARMACY_PATROL = [
  { cx: 2, cz: 7 },
  { cx: 2, cz: 13 },
  { cx: 11, cz: 13 },
  { cx: 20, cz: 13 },
  { cx: 20, cz: 7 },
  { cx: 14, cz: 7 },
  { cx: 8, cz: 7 },
];

export const PHARMACY_META = {
  floor: 4,
  name: 'Pharmacy',
  // 'P' on the map: the cell the lift opens onto.
  spawn: { cx: 3, cz: 2 },
  lift: { cx: 3, cz: 2 },
  task: { cx: 19, cz: 2 },
  hides: [
    { cx: 3, cz: 12 },
    { cx: 11, cz: 12 },
    { cx: 19, cz: 12 },
  ],
  lamps: [
    { cx: 2, cz: 7 },
    { cx: 11, cz: 13 },
    { cx: 20, cz: 7 },
  ],
  dressing: PHARMACY_DRESSING,
  // Q14, the cubicle screens. One in the north-west room, two across the
  // dispensary floor either side of the mid corridor, one in the south room.
  partitions: [
    { cx: 4, cz: 2 },
    { cx: 12, cz: 9 },
    { cx: 16, cz: 11 },
    { cx: 20, cz: 14 },
  ],
};
