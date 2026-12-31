/**
 * Floor 2 — HR. The filing cabinets, the archive and your own file.
 * '#' wall, '.' floor. 'P' marks the lift-arrival cell (the spawn), 'H' a hiding spot.
 */
export const FLOOR_2 = [
  '########################',
  '#.....#........#.......#',
  '#..P..#..###...#...H...#',
  '#.....#..#.#...#.......#',
  '#.....#..###...#.......#',
  '#.....#........#.......#',
  '###.###........###..####',
  '#......................#',
  '#..####..####..####....#',
  '#..#..#..#..#..#..#....#',
  '#..#..#..#..#..#..#....#',
  '#..####..####..####....#',
  '#......................#',
  '#..H...........H.......#',
  '#......................#',
  '########################',
];

export const FLOOR_2_PATROL = [
  { cx: 2, cz: 7 },
  { cx: 2, cz: 12 },
  { cx: 11, cz: 12 },
  { cx: 20, cz: 12 },
  { cx: 20, cz: 7 },
  { cx: 13, cz: 7 },
  { cx: 7, cz: 7 },
];

export const FLOOR_2_META = {
  floor: 2,
  name: 'HR',
  // 'P' on the map: the cell the lift opens onto.
  spawn: { cx: 3, cz: 2 },
  lift: { cx: 3, cz: 2 },
  // The map marks no T: the archive cabinet is the desk cell in the HR room.
  task: { cx: 4, cz: 4 },
  hides: [
    { cx: 19, cz: 2 },
    { cx: 3, cz: 13 },
    { cx: 15, cz: 13 },
  ],
  lamps: [
    { cx: 3, cz: 7 },
    { cx: 11, cz: 12 },
    { cx: 20, cz: 7 },
  ],
};
