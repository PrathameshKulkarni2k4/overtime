/**
 * Night 2, floor 2 — Ward. Two bays of beds, and the drug trolley at the far end.
 *
 * The bays are the open pillars across the middle of the map; the three side
 * rooms along the bottom are the linen store, the sluice and the sister's
 * office.
 *
 * '#' wall, '.' floor. 'P' the lift-arrival cell (the spawn), 'T' the task
 * object, 'H' a hiding spot.
 */
import { WARD_DRESSING } from './dressing.js';

export const WARD = [
  '########################',
  '#.......#......#.......#',
  '#.P.....#..H...#...T...#',
  '#.......#......#.......#',
  '#.......#......#.......#',
  '#.......#......#.......#',
  '###.#####..##..####.####',
  '#......................#',
  '#...##....##....##.....#',
  '#...##....##....##.....#',
  '#......................#',
  '#..####..####..####....#',
  '#..#..#..#..#..#..#....#',
  '#..H.#..#H.#..#..#...H.#',
  '#......................#',
  '########################',
];

export const WARD_PATROL = [
  { cx: 2, cz: 7 },
  { cx: 2, cz: 10 },
  { cx: 11, cz: 10 },
  { cx: 20, cz: 10 },
  { cx: 20, cz: 7 },
  { cx: 14, cz: 7 },
  { cx: 8, cz: 7 },
];

export const WARD_META = {
  floor: 2,
  name: 'Ward',
  // 'P' on the map: the cell the lift opens onto.
  spawn: { cx: 2, cz: 2 },
  lift: { cx: 2, cz: 2 },
  task: { cx: 19, cz: 2 },
  hides: [
    { cx: 11, cz: 2 },
    { cx: 3, cz: 13 },
    { cx: 9, cz: 13 },
    { cx: 21, cz: 13 },
  ],
  lamps: [
    { cx: 2, cz: 7 },
    { cx: 11, cz: 10 },
    { cx: 20, cz: 7 },
  ],
  dressing: WARD_DRESSING,
  // Q14, the cubicle screens. One in the north-west ward, one in the open plan
  // between the two bays, one in the south corridor's far room.
  partitions: [
    { cx: 6, cz: 2 },
    { cx: 13, cz: 8 },
    { cx: 19, cz: 14 },
  ],
};
