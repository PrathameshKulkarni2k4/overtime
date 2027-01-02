/**
 * R8 — a wall blocks the Manager's line of sight.
 *
 * Q14 gave him a third sight term: a grid DDA between his eye and the player's
 * against the cubicle partitions standing on the floor (Manager.sightBlockers).
 * The map's own `#` cells were not part of it, so he saw through every wall of
 * the building: a player in the next room, 8 m away in the cone, was seen.
 *
 * The proof, measured before the fix on floor 1 (row 4 is
 * `#..##..#...##...#..##..#`, so (7,4) is a wall):
 *   Manager at (5,4), player at (9,4), 8 m apart, straight down the row,
 *   blocked = new Set()  ->  canSee() === true   (he saw through the wall)
 * After the fix the same call is false.
 *
 * What blocks him now: the `#` cells of the floor's map (read off the grid,
 * no blocked set needed) and the standing cubicle partitions (Q14's rule,
 * kept). Furniture in the blocked set is still see-through (Q14's rule, kept).
 */
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Manager, sightBlocked } from '../src/entities/Manager.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { FLOORS } from '../src/world/World.js';

const CELL = CONFIG.cell;

/** Floor 1's map. Row 4: `#..##..#...##...#..##..#` — a wall column at cx 7. */
const FLOOR_1 = FLOORS[1].map;

/** The centre of a cell, in world metres. */
const at = (cx, cz) => new THREE.Vector3((cx + 0.5) * CELL, 0, (cz + 0.5) * CELL);

/** A Manager on floor 1 standing in one cell and facing another. */
function managerLookingFrom(from, to, blocked = null) {
  const manager = new Manager(new THREE.Scene(), [at(from.cx, from.cz)], FLOOR_1);
  manager.position.set((from.cx + 0.5) * CELL, 0, (from.cz + 0.5) * CELL);
  manager.facingYaw = Math.atan2((to.cx - from.cx) * CELL, (to.cz - from.cz) * CELL);
  manager.blocked = blocked;
  return manager;
}

const playerAt = (cx, cz) => ({ position: at(cx, cz), hidden: false });

/** The cell a world point stands in. */
const cellOf = (p) => ({ cx: Math.floor(p.x / CELL), cz: Math.floor(p.z / CELL) });

describe('R8 — the wall of the map stops his sight', () => {
  it('is the case the fix was measured on: a wall in the row between them', () => {
    // Anchored on the map itself: the cell the line crosses is a '#'.
    expect(FLOOR_1[4][7], 'floor 1 row 4, cell 7 is a wall').toBe('#');
    expect(FLOOR_1[4][6]).toBe('.');
    expect(FLOOR_1[4][8]).toBe('.');

    // 8 m apart, dead ahead, inside the 10 m cone: the only thing in the way is
    // the wall. Before R8 this returned true.
    const manager = managerLookingFrom({ cx: 5, cz: 4 }, { cx: 9, cz: 4 }, new Set());
    expect(manager.canSee(playerAt(9, 4), false), 'through the wall').toBe(false);
    expect(manager.canSee(playerAt(9, 4), true), 'through the wall, torch on').toBe(false);
  });

  it('blocks him even with no blocked set at all: a wall needs no furniture', () => {
    // The bare Manager of the unit tests has no blocked set; the map he was
    // given still has its walls.
    const manager = managerLookingFrom({ cx: 5, cz: 4 }, { cx: 9, cz: 4 });
    expect(manager.blocked).toBeNull();
    expect(manager.canSee(playerAt(9, 4), false)).toBe(false);
  });

  it('sees through the doorway in that same wall, and not through the wall', () => {
    // Row 8 of floor 1 is `###.#######.#####.####.#`: cx 3 is the doorway of
    // the west room, cx 2 beside it is wall.
    expect(FLOOR_1[8][3]).toBe('.');
    expect(FLOOR_1[8][2]).toBe('#');

    const throughDoor = managerLookingFrom({ cx: 3, cz: 7 }, { cx: 3, cz: 9 }, new Set());
    expect(throughDoor.canSee(playerAt(3, 9), false), 'through the doorway').toBe(true);

    const throughWall = managerLookingFrom({ cx: 2, cz: 7 }, { cx: 2, cz: 9 }, new Set());
    expect(throughWall.canSee(playerAt(2, 9), false), 'through the wall beside it').toBe(false);
  });

  it('is blocked by a sight line that only clips a wall corner', () => {
    // (2,7) -> (3,9) is a slope of 1 across, 2 down: the DDA walks (2,7) then
    // (2,8), which is the wall, before the doorway cell (3,8).
    expect(FLOOR_1[8][2]).toBe('#');
    const manager = managerLookingFrom({ cx: 2, cz: 7 }, { cx: 3, cz: 9 }, new Set());
    expect(manager.canSee(playerAt(3, 9), false)).toBe(false);
  });

  it('keeps Q14: the partition still blocks and the furniture still does not', () => {
    // The corridor is cz 11 and the south room cz 12-14: the screen the layout
    // stands at (10,13) is a partition cell, (10,12) is plain floor.
    const screen = managerLookingFrom({ cx: 10, cz: 11 }, { cx: 10, cz: 14 }, new Set(['10,13']));
    expect(screen.canSee(playerAt(10, 14), false), 'behind the screen').toBe(false);

    const desk = managerLookingFrom({ cx: 10, cz: 11 }, { cx: 10, cz: 14 }, new Set(['10,12']));
    expect(desk.canSee(playerAt(10, 14), false), 'behind the furniture only').toBe(true);
  });

  it('is the same answer from sightBlocked with the grid and without it', () => {
    // The grid is the new, optional fifth argument: no grid, no wall term, so
    // the Q14 unit tests on sightBlocked keep their meaning.
    const from = at(5, 4);
    const to = at(9, 4);
    expect(sightBlocked(new Set(), CELL, from, to, FLOOR_1)).toBe(true);
    expect(sightBlocked(null, CELL, from, to, FLOOR_1)).toBe(true);
    expect(sightBlocked(new Set(), CELL, from, to)).toBe(false);
    // A clear row is clear with or without the grid.
    expect(sightBlocked(new Set(), CELL, at(5, 9), at(9, 9), FLOOR_1)).toBe(false);
  });
});

describe('R8 — the corner cases of the walk', () => {
  // A 5x5 room with one cell cut out of it, so a single cell can be made a
  // wall without touching the rest of the grid.
  const ROOM = [
    '#####',
    '#...#',
    '#...#',
    '#...#',
    '#####',
  ];
  const withWall = (cx, cz) => ROOM.map((row, z) => (
    z === cz ? `${row.slice(0, cx)}#${row.slice(cx + 1)}` : row
  ));

  it('a diagonal exactly corner to corner is broken by the cell the walk steps into', () => {
    // (1,1) -> (2,2) passes exactly through the shared corner of (1,2) and
    // (2,1). The DDA breaks the tie toward the z step, so it walks (1,2): a
    // wall there blocks the line.
    expect(sightBlocked(new Set(), CELL, at(1, 1), at(2, 2), withWall(1, 2))).toBe(true);
  });

  it('the tie is one-sided: the mirrored wall on the x side is not walked', () => {
    // The same corner from the other side: the walk never enters (2,1), so a
    // wall standing only there does not break the line. This is the DDA's
    // tie rule, unchanged by R8 - a sight line grazing a corner exactly is a
    // measure-zero case, and the walk still never steps over a cell's inside.
    expect(sightBlocked(new Set(), CELL, at(1, 1), at(2, 2), withWall(2, 1))).toBe(false);
    // With both cells walled there is no gap to look through at all.
    expect(sightBlocked(new Set(), CELL, at(1, 1), at(2, 2), withWall(1, 2))).toBe(true);
  });

  it('a wall beside the line but not on it does not block it', () => {
    // The straight run down column 1 from (1,1) to (1,3) crosses (1,2) only.
    expect(sightBlocked(new Set(), CELL, at(1, 1), at(1, 3), withWall(2, 2))).toBe(false);
    expect(sightBlocked(new Set(), CELL, at(1, 1), at(1, 3), withWall(1, 2))).toBe(true);
  });

  it('the two ends are never tested, so a Manager in a doorway is not blind', () => {
    // The cell each end stands in is skipped: a wall in either end cell is not
    // a wall between them (the player cannot be in one, collision).
    expect(sightBlocked(new Set(), CELL, at(1, 1), at(1, 3), withWall(1, 1))).toBe(false);
    expect(sightBlocked(new Set(), CELL, at(1, 1), at(1, 3), withWall(1, 3))).toBe(false);
  });

  it('off the map counts as a wall, as it does for collision', () => {
    // A 3x3 open grid with no wall border: the line leaves the map at (1,3).
    const open = ['...', '...', '...'];
    expect(sightBlocked(new Set(), CELL, at(1, 0), at(1, 5), open)).toBe(true);
    // The same line inside the grid is clear.
    expect(sightBlocked(new Set(), CELL, at(1, 0), at(1, 2), open)).toBe(false);
  });
});

describe('R8 — what the wall does to the chase', () => {
  const noiseOff = { heardAt: () => false, originOn: () => ({ x: 0, z: 0 }) };

  it('no chase through a wall, and a chase the moment the line is clear', () => {
    // The wall at (7,4): he does not start a chase on a player behind it.
    const manager = managerLookingFrom({ cx: 5, cz: 4 }, { cx: 9, cz: 4 }, new Set());
    manager.update(1 / 60, playerAt(9, 4), noiseOff, { torchOn: false, floor: 1, playerFloor: 1 });
    expect(manager.state, 'no chase through the wall').toBe('patrol');

    // Step the player round into the open: (5,4) -> (6,4) is the same manager,
    // the same frame, with the wall no longer on the line, and he chases.
    const open = playerAt(6, 4);
    manager.facingYaw = Math.atan2(open.position.x - manager.position.x, open.position.z - manager.position.z);
    manager.update(1 / 60, open, noiseOff, { torchOn: false, floor: 1, playerFloor: 1 });
    expect(manager.state, 'the chase starts in the open').toBe('chase');
  });

  it('a chase that a wall used to allow is now lost the frame the wall comes between', () => {
    // He starts chasing a player 8 m down the open row 9 corridor.
    const manager = managerLookingFrom({ cx: 5, cz: 9 }, { cx: 9, cz: 9 }, new Set());
    const player = playerAt(9, 9);
    manager.update(1 / 60, player, noiseOff, { torchOn: false, floor: 1, playerFloor: 1 });
    expect(manager.state, 'chasing down the open corridor').toBe('chase');

    // The player ducks into the west room, round the wall at (7,4): the line
    // now crosses the wall column cx 7, and the chase is dropped.
    player.position.set(at(5, 4).x, 0, at(5, 4).z);
    manager.update(1 / 60, player, noiseOff, { torchOn: false, floor: 1, playerFloor: 1 });
    expect(cellOf(manager.position).cz, 'he is still in the corridor').toBe(9);
    expect(sightBlocked(new Set(), CELL, manager.position, player.position, FLOOR_1),
      'the wall stands between them').toBe(true);
    expect(manager.state, 'the chase is lost').toBe('patrol');
  });

  it('the wall does not make him deaf: a noise behind it still sends him to look', () => {
    // The sight rule is the only thing R8 changes. He hears the player in the
    // next room exactly as before and walks to the noise.
    const manager = managerLookingFrom({ cx: 5, cz: 9 }, { cx: 5, cz: 4 }, new Set());
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const spot = at(5, 4);
    noise.emit(14, spot.x, spot.z, 1);            // made on floor 1, where he stands
    const hidden = { position: spot, hidden: true };   // he cannot see the player at all
    manager.update(1 / 60, hidden, noise, { torchOn: false, floor: 1, playerFloor: 1 });
    expect(manager.state, 'he investigates the noise').toBe('investigate');
    expect(manager.target.x).toBeCloseTo(spot.x, 6);
    expect(manager.target.z).toBeCloseTo(spot.z, 6);
  });
});
