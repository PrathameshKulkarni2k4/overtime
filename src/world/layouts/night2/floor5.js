/**
 * Night 2, floor 5 — Records. The archive on the top floor, where the file is.
 *
 * The stacks run in two rows of pillars through the south half; the records
 * office the task cell stands in is the wide room at the top of the map, and
 * the lift opens into the mid corridor.
 *
 * '#' wall, '.' floor. 'T' the task object, 'H' a hiding spot.
 */
import { RECORDS_DRESSING } from './dressing.js';

export const RECORDS = [
  '########################',
  '#.....#........#.......#',
  '#..H..#...T....#...H...#',
  '#.....#........#.......#',
  '#.....#........#.......#',
  '#.....#........#.......#',
  '###.###...##...###..####',
  '#......................#',
  '#..##..##..##..##..##..#',
  '#......................#',
  '#..##..##..##..##..##..#',
  '#......................#',
  '#..H.......H.......H...#',
  '#......................#',
  '#......................#',
  '########################',
];

export const RECORDS_PATROL = [
  { cx: 2, cz: 7 },
  { cx: 2, cz: 13 },
  { cx: 11, cz: 13 },
  { cx: 21, cz: 13 },
  { cx: 21, cz: 7 },
  { cx: 14, cz: 7 },
  { cx: 8, cz: 7 },
];

export const RECORDS_META = {
  floor: 5,
  name: 'Records',
  // The map marks no P: you step out of the lift into the mid corridor.
  spawn: { cx: 11, cz: 7 },
  lift: { cx: 11, cz: 7 },
  task: { cx: 10, cz: 2 },
  hides: [
    { cx: 3, cz: 2 },
    { cx: 19, cz: 2 },
    { cx: 3, cz: 12 },
    { cx: 11, cz: 12 },
    { cx: 19, cz: 12 },
  ],
  lamps: [
    { cx: 2, cz: 7 },
    { cx: 11, cz: 13 },
    { cx: 21, cz: 7 },
  ],
  dressing: RECORDS_DRESSING,
  // Q14, the cubicle screens. One in the north-west room, two on the open
  // archive floor, either side of the mid corridor.
  partitions: [
    { cx: 2, cz: 2 },
    { cx: 14, cz: 9 },
    { cx: 18, cz: 11 },
  ],
};
