/**
 * Floor 5 — Executive. The corner office and the Manager's home loop.
 * '#' wall, '.' floor. 'T' marks the task object, 'H' a hiding spot.
 */
export const FLOOR_5 = [
  '########################',
  '#.....#........#.......#',
  '#..H..#..####..#...T...#',
  '#.....#..#..#..#.......#',
  '#.....#..#..#..#.......#',
  '#.....#..####..#.......#',
  '#....###.......#.......#',
  '#......................#',
  '#..####........####....#',
  '#..#..#........#..#....#',
  '#..#..#........#..#....#',
  '#..####........####....#',
  '#......................#',
  '#....H.....H......H....#',
  '#......................#',
  '########################',
];

export const FLOOR_5_PATROL = [
  { cx: 2, cz: 7 },
  { cx: 2, cz: 12 },
  { cx: 11, cz: 12 },
  { cx: 20, cz: 12 },
  { cx: 20, cz: 7 },
  { cx: 14, cz: 7 },
  { cx: 8, cz: 7 },
];

export const FLOOR_5_META = {
  floor: 5,
  name: 'Executive',
  // The map marks no P: you step out of the lift into the mid corridor.
  spawn: { cx: 11, cz: 7 },
  lift: { cx: 11, cz: 7 },
  task: { cx: 19, cz: 2 },
  hides: [
    { cx: 3, cz: 2 },
    { cx: 5, cz: 13 },
    { cx: 11, cz: 13 },
    { cx: 18, cz: 13 },
  ],
  lamps: [
    { cx: 2, cz: 7 },
    { cx: 11, cz: 12 },
    { cx: 20, cz: 7 },
  ],
  // Q14, the open-plan cubicles. Two screens divide the north-west desk cluster
  // (the desks at cz 1), one stands in the middle of the open-plan bullpen the
  // corridor runs round, and one in the south-east room.
  partitions: [
    { cx: 2, cz: 3 },
    { cx: 5, cz: 5 },
    { cx: 12, cz: 8 },
    { cx: 16, cz: 13 },
  ],
};
