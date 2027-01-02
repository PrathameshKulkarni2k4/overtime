/**
 * Floor 3 — Finance. The expense sheet, the stamp, the humming lights.
 * '#' wall, '.' floor. 'T' marks the task object, 'H' a hiding spot.
 */
export const FLOOR_3 = [
  '########################',
  '#....#.........#.......#',
  '#.T..#..####...#...H...#',
  '#....#..#..#...#.......#',
  '#....#..####...#.......#',
  '#....#.........#.......#',
  '#....###...#####...#####',
  '#......................#',
  '#..##..##..##..##..##..#',
  '#......................#',
  '#..H.......H.......H...#',
  '#......................#',
  '#....#.........#.......#',
  '#....#.........#.......#',
  '#....#.........#.......#',
  '########################',
];

export const FLOOR_3_PATROL = [
  { cx: 2, cz: 7 },
  { cx: 2, cz: 9 },
  { cx: 2, cz: 11 },
  { cx: 11, cz: 11 },
  { cx: 21, cz: 11 },
  { cx: 21, cz: 9 },
  { cx: 21, cz: 7 },
  { cx: 14, cz: 7 },
];

export const FLOOR_3_META = {
  floor: 3,
  name: 'Finance',
  // The map marks no P: you step out of the lift into the mid corridor.
  spawn: { cx: 11, cz: 7 },
  lift: { cx: 11, cz: 7 },
  task: { cx: 2, cz: 2 },
  hides: [
    { cx: 19, cz: 2 },
    { cx: 3, cz: 10 },
    { cx: 11, cz: 10 },
    { cx: 19, cz: 10 },
  ],
  lamps: [
    { cx: 2, cz: 7 },
    { cx: 11, cz: 9 },
    { cx: 21, cz: 11 },
  ],
  // Q14, the open-plan cubicles. One screen divides the north-west desk cluster
  // (the row of desks at cz 1) from the task desk, two stand on the open-plan
  // floor either side of the mid corridor, and one in the south-east room.
  partitions: [
    { cx: 3, cz: 3 },
    { cx: 4, cz: 9 },
    { cx: 15, cz: 9 },
    { cx: 19, cz: 13 },
  ],
};
