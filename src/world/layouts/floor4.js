/**
 * Floor 4 — IT. The server room, rack LEDs, and a lift that will not answer first time.
 * '#' wall, '.' floor. 'T' marks the task object, 'H' a hiding spot.
 */
export const FLOOR_4 = [
  '########################',
  '#.....#........#.......#',
  '#.T...#..####..#..H....#',
  '#.....#..#..#..#.......#',
  '#.....#..#..#..#.......#',
  '#.....#..####..#.......#',
  '####.###.......###..####',
  '#......................#',
  '#..####..####..####....#',
  '#..#..#..#..#..#..#....#',
  '#..#..#..#..#..#..#....#',
  '#..####..####..####....#',
  '#......................#',
  '#...H......H......H....#',
  '#......................#',
  '########################',
];

export const FLOOR_4_PATROL = [
  { cx: 2, cz: 7 },
  { cx: 2, cz: 12 },
  { cx: 11, cz: 12 },
  { cx: 20, cz: 12 },
  { cx: 20, cz: 7 },
  { cx: 13, cz: 7 },
  { cx: 7, cz: 7 },
];

export const FLOOR_4_META = {
  floor: 4,
  name: 'IT',
  // The map marks no P: you step out of the lift into the mid corridor.
  spawn: { cx: 11, cz: 7 },
  lift: { cx: 11, cz: 7 },
  task: { cx: 2, cz: 2 },
  hides: [
    { cx: 18, cz: 2 },
    { cx: 4, cz: 13 },
    { cx: 11, cz: 13 },
    { cx: 18, cz: 13 },
  ],
  lamps: [
    { cx: 2, cz: 7 },
    { cx: 11, cz: 12 },
    { cx: 20, cz: 7 },
  ],
  // Q14, the open-plan cubicles. Two screens divide the north-west desk cluster
  // (the desks at cz 1) into cubicles, one stands in a bay of the open plan and
  // one in the south-east room, a cell in from the corridor.
  partitions: [
    { cx: 5, cz: 2 },
    { cx: 4, cz: 4 },
    { cx: 14, cz: 9 },
    { cx: 20, cz: 13 },
  ],
};
