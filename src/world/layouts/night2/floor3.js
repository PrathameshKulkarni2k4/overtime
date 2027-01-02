/**
 * Night 2, floor 3 — Theatre. One big room with the table in it, and everything
 * else kept out.
 *
 * The theatre is the room the task cell stands in, the widest room on the
 * floor; the two small rooms either side are the scrub room and the anaesthetic
 * room. The lift opens into the mid corridor, as it does on the first night's
 * floors 3 to 5.
 *
 * '#' wall, '.' floor. 'T' the task object, 'H' a hiding spot.
 */
import { THEATRE_DRESSING } from './dressing.js';

export const THEATRE = [
  '########################',
  '#......#.......#.......#',
  '#..H...#...T...#...H...#',
  '#......#.......#.......#',
  '#......#.......#.......#',
  '#......#.......#.......#',
  '####.###...###.###.#####',
  '#......................#',
  '#..####.........####...#',
  '#..#..#.........#..#...#',
  '#..#..#.........#..#...#',
  '#..#..#.........#..#...#',
  '#......................#',
  '#...H.....H......H.....#',
  '#......................#',
  '########################',
];

export const THEATRE_PATROL = [
  { cx: 2, cz: 7 },
  { cx: 2, cz: 12 },
  { cx: 11, cz: 12 },
  { cx: 20, cz: 12 },
  { cx: 20, cz: 7 },
  { cx: 14, cz: 7 },
  { cx: 8, cz: 7 },
];

export const THEATRE_META = {
  floor: 3,
  name: 'Theatre',
  // The map marks no P: you step out of the lift into the mid corridor.
  spawn: { cx: 11, cz: 7 },
  lift: { cx: 11, cz: 7 },
  task: { cx: 11, cz: 2 },
  hides: [
    { cx: 3, cz: 2 },
    { cx: 19, cz: 2 },
    { cx: 4, cz: 13 },
    { cx: 10, cz: 13 },
    { cx: 17, cz: 13 },
  ],
  lamps: [
    { cx: 2, cz: 7 },
    { cx: 11, cz: 12 },
    { cx: 20, cz: 7 },
  ],
  dressing: THEATRE_DRESSING,
  // Q14, the cubicle screens. One in the north-west room, two in the middle of
  // the big open-plan floor, one in the south-east room.
  partitions: [
    { cx: 4, cz: 3 },
    { cx: 12, cz: 9 },
    { cx: 15, cz: 10 },
    { cx: 16, cz: 13 },
  ],
};
