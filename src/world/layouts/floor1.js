export const FLOOR_1 = [
  '########################',
  '#......#........#......#',
  '#......#........#......#',
  '#......#........#......#',
  '#..##..#...##...#..##..#',
  '#......#........#......#',
  '#......#........#......#',
  '#......#........#......#',
  '###.#######.#####.####.#',
  '#......................#',
  '#..####..####..####....#',
  '#......................#',
  '#......#........#......#',
  '#......#........#......#',
  '#......#........#......#',
  '########################',
];

export const FLOOR_1_PATROL = [
  { cx: 2, cz: 9 },
  { cx: 20, cz: 9 },
  { cx: 20, cz: 11 },
  { cx: 2, cz: 11 },
];

/**
 * Floor 1 — Reception. The map shipped in M1 without a meta block, so its
 * spawn, lift lobby, lamp cells and fixtures are recorded here.
 *
 * The lamp cells are the three positions M1 placed relative to the spawn, in
 * cells. BUG-02: two of them sat inside wall cells - (13, 8) on the wall row
 * between the east rooms and (7, 13) on the wall column of the south-west
 * room. They are moved one cell each onto the open cell beside them: (13, 7)
 * above the old spot and (8, 13) beside it. Still three lamps, still '.' cells
 * (tests/lamps.test.js).
 *
 * M7 (the office look pass): the reception desk stands in the lobby, on the
 * cell beside the lift lobby's east doorway, off every reserved cell.
 */
export const FLOOR_1_META = {
  floor: 1,
  name: 'Reception',
  spawn: null, // no spawn cell on the map: findSpawn picks the first floor cell
  lift: { cx: 11, cz: 7 },
  task: null, // floor 1's task is the printer, built by Props
  hides: [],
  lamps: [
    { cx: 4, cz: 3 },
    { cx: 13, cz: 7 },
    { cx: 8, cz: 13 },
  ],
  // The one piece of furniture the look pass places by cell: the lobby counter.
  fixtures: [
    { type: 'receptionDesk', cx: 13, cz: 6 },
  ],
  // Q14, the open-plan cubicles. The cells a fabric partition screen stands on.
  // Two of them divide the north-west desk cluster (the row of desks at cz 1)
  // into cubicles, and two stand in the south rooms, one cell in from the
  // corridor: a player who ducks into the row behind one is out of the
  // Manager's line of sight as he walks cz 11 past them.
  partitions: [
    { cx: 2, cz: 2 },
    { cx: 5, cz: 5 },
    { cx: 10, cz: 13 },
    { cx: 20, cz: 13 },
  ],
};
