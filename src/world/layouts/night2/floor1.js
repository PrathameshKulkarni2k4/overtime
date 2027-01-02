/**
 * Night 2, floor 1 — Triage. The waiting room, and the desk you are called to.
 *
 * The second building is the Annexe: the disused ward block the office shares a
 * lift shaft with. The lift opens into the waiting room, so this is the floor
 * you arrive on and the floor you leave from.
 *
 * '#' wall, '.' floor. 'P' the lift-arrival cell (the spawn), 'T' the task
 * object, 'H' a hiding spot. 16 rows of 24, as the first night's maps are.
 */
import { TRIAGE_DRESSING } from './dressing.js';

export const TRIAGE = [
  '########################',
  '#........#.....#.......#',
  '#..P.....#..T..#...H...#',
  '#........#.....#.......#',
  '#...##...#.....#.......#',
  '#........#.....#.......#',
  '####..####.##..##..#####',
  '#......................#',
  '#..####..####..####....#',
  '#..#..#..#..#..#..#....#',
  '#..#..#..#..#..#..#....#',
  '#..##.#..#.##..#.##..#.#',
  '#......................#',
  '#...H......H......H....#',
  '#......................#',
  '########################',
];

export const TRIAGE_PATROL = [
  { cx: 2, cz: 7 },
  { cx: 2, cz: 12 },
  { cx: 11, cz: 12 },
  { cx: 20, cz: 12 },
  { cx: 20, cz: 7 },
  { cx: 14, cz: 7 },
  { cx: 8, cz: 7 },
];

export const TRIAGE_META = {
  floor: 1,
  name: 'Triage',
  // 'P' on the map: the cell the lift opens onto.
  spawn: { cx: 3, cz: 2 },
  lift: { cx: 3, cz: 2 },
  task: { cx: 12, cz: 2 },
  hides: [
    { cx: 19, cz: 2 },
    { cx: 4, cz: 13 },
    { cx: 11, cz: 13 },
    { cx: 18, cz: 13 },
  ],
  lamps: [
    { cx: 2, cz: 7 },
    { cx: 11, cz: 12 },
    { cx: 20, cz: 7 },
  ],
  dressing: TRIAGE_DRESSING,
  // Q14, the cubicle screens of the open plan. One stands in the north-west
  // waiting room, one in a bay of the open plan, one in the south-east room, a
  // cell in from the corridor. The Annexe is a hospital wing, so these read as
  // the fabric privacy screens the bays were divided with.
  partitions: [
    { cx: 7, cz: 2 },
    { cx: 13, cz: 9 },
    { cx: 20, cz: 13 },
  ],
};
