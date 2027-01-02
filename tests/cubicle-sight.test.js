/**
 * Q14 — the Manager cannot see through a cubicle partition.
 *
 * His sight was a cone and a range and nothing else: walls, desks and screens
 * were all transparent to him. Q14 adds the third term — a walk of the straight
 * line between his eye and the player's against the cells a cubicle partition
 * stands in.
 *
 * It is the partition and only the partition that blocks him (Manager.
 * sightBlockers): the furniture in the blocked set stays see-through, because
 * the Q6 chase tests (manager-path) put a furniture cell on his line and
 * require him to keep the chase and walk round it.
 *
 * R8: the map's own `#` cells block him too, read off the grid in the same
 * DDA (tests/manager-wall-sight.test.js). The 13 tests below are Q14's pins
 * and they all still hold unchanged: none of their sight lines crosses a wall.
 *
 * The first block of tests is the rule itself, on a grid with nothing else in
 * it. The second is the same rule on floor 1, with the screens the level
 * designer placed.
 */
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Manager, sightBlocked } from '../src/entities/Manager.js';
import { World, FLOORS } from '../src/world/World.js';

const CELL = CONFIG.cell;

/** The centre of a cell, in world metres. */
function at(cx, cz) {
  return new THREE.Vector3((cx + 0.5) * CELL, 0, (cz + 0.5) * CELL);
}

/** Floor 1's map: the screens the layout puts on it stand at (2,2) (5,5) (10,13) (20,13). */
const FLOOR_1 = FLOORS[1].map;

/** A Manager on floor 1, standing on a cell and looking at another one. */
function managerLookingFrom(from, to, blocked = null) {
  const manager = new Manager(new THREE.Scene(), [at(from.cx, from.cz)], FLOOR_1);
  manager.position.set((from.cx + 0.5) * CELL, 0, (from.cz + 0.5) * CELL);
  manager.facingYaw = Math.atan2(
    (to.cx - from.cx) * CELL,
    (to.cz - from.cz) * CELL,
  );
  manager.blocked = blocked;
  return manager;
}

const playerAt = (cx, cz) => ({ position: at(cx, cz), hidden: false });

describe('Q14 sightBlocked: the line of sight through solid cells', () => {
  it('is not blocked by an empty set, a null set or a missing one', () => {
    const from = at(1, 1);
    const to = at(1, 4);
    expect(sightBlocked(null, CELL, from, to)).toBe(false);
    expect(sightBlocked(new Set(), CELL, from, to)).toBe(false);
    expect(sightBlocked(new Set(['2,2']), CELL, from, to)).toBe(false);
  });

  it('is blocked by a cell the line crosses, and only by that cell', () => {
    const from = at(3, 1);
    const to = at(3, 4);
    // Straight down the column: (3,2) and (3,3) are crossed, the ends are not.
    expect(sightBlocked(new Set(['3,2']), CELL, from, to)).toBe(true);
    expect(sightBlocked(new Set(['3,3']), CELL, from, to)).toBe(true);
    expect(sightBlocked(new Set(['2,2']), CELL, from, to)).toBe(false);
    expect(sightBlocked(new Set(['4,3']), CELL, from, to)).toBe(false);
    // The two ends are never tested: he can stand in one, the player in the other.
    expect(sightBlocked(new Set(['3,1']), CELL, from, to)).toBe(false);
    expect(sightBlocked(new Set(['3,4']), CELL, from, to)).toBe(false);
  });

  it('walks a diagonal cell by cell rather than sampling it', () => {
    // (1,1) -> (4,4) runs exactly corner to corner, so it walks the stair of
    // cells (1,2) (2,2) (2,3) (3,3) (3,4) and never steps over one of them.
    const from = at(1,1);
    const to = at(4, 4);
    expect(sightBlocked(new Set(['2,2']), CELL, from, to)).toBe(true);
    expect(sightBlocked(new Set(['3,3']), CELL, from, to)).toBe(true);
    // A cell well off the line is not touched.
    expect(sightBlocked(new Set(['1,3']), CELL, from, to)).toBe(false);
  });

  it('is blocked by a screen the line crosses at an angle, and clear beside it', () => {
    // From (1,3) to (4,1): the line crosses column 2 and 3 in rows 2-3.
    const from = at(1, 3);
    const to = at(4, 1);
    expect(sightBlocked(new Set(['2,2']), CELL, from, to)).toBe(true);
    expect(sightBlocked(new Set(['2,4']), CELL, from, to)).toBe(false);
  });
});

describe('Q14 the Manager cannot see through a partition', () => {
  it('sees a player across the room with nothing in the way', () => {
    const manager = managerLookingFrom({ cx: 10, cz: 11 }, { cx: 10, cz: 12 }, new Set(['1,1']));
    expect(manager.canSee(playerAt(10, 12), false)).toBe(true);
  });

  it('loses the player behind a screen, and finds him again when the screen goes', () => {
    // The corridor is cz 11; the screen the layout puts at (10,13) stands
    // between the Manager in the corridor and the player in the south room.
    const blocked = new Set(['10,13']);
    const manager = managerLookingFrom({ cx: 10, cz: 11 }, { cx: 10, cz: 14 }, blocked);
    expect(manager.canSee(playerAt(10, 14), false), 'behind the screen').toBe(false);
    expect(manager.canSee(playerAt(10, 14), true), 'behind the screen, torch on').toBe(false);
    // Take the screen out of the blocked set: the same player, the same cone,
    // the same range — and now he is seen.
    manager.blocked = new Set();
    expect(manager.canSee(playerAt(10, 14), false), 'screen gone').toBe(true);
  });

  it('still sees a player the screen does not stand in front of', () => {
    // The player is one cell in front of the screen, not behind it.
    const manager = managerLookingFrom({ cx: 10, cz: 11 }, { cx: 10, cz: 12 }, new Set(['10,13']));
    expect(manager.canSee(playerAt(10, 12), false)).toBe(true);
  });

  it('lets furniture through: only a partition breaks his sight', () => {
    // The blocked cell on the line is a floor cell with no screen on it — the
    // stand-in for a desk. He sees straight past it, which is the behaviour the
    // Q6 chase tests depend on (tests/manager-path.test.js).
    const manager = managerLookingFrom({ cx: 10, cz: 11 }, { cx: 10, cz: 14 }, new Set(['10,12']));
    expect(manager.canSee(playerAt(10, 14), false)).toBe(true);
  });

  it('is unchanged for a Manager with no blocked set at all', () => {
    // The unit tests (hiding, torch) build a bare Manager: no blocked set, so
    // no partitions and no furniture. (Since R8 the walls of the map he was
    // given still block him, but this line — corridor cz 11 to the south room
    // cz 14 down column 10 — crosses no wall cell, so the answer is the same.)
    const manager = managerLookingFrom({ cx: 10, cz: 11 }, { cx: 10, cz: 14 });
    expect(manager.blocked).toBeNull();
    expect(manager.canSee(playerAt(10, 14), false)).toBe(true);
  });

  it('does not start a chase on a player behind a screen, and does when it is gone', () => {
    const noise = { heardAt: () => false, originOn: () => ({ x: 0, z: 0 }) };
    const manager = managerLookingFrom({ cx: 10, cz: 11 }, { cx: 10, cz: 14 }, new Set(['10,13']));
    manager.update(1 / 60, playerAt(10, 14), noise, { torchOn: false, floor: 1, playerFloor: 1 });
    expect(manager.state, 'no chase behind the screen').toBe('patrol');
    // Same manager, same frame, no screen: he sees and he chases.
    manager.blocked = new Set();
    manager.update(1 / 60, playerAt(10, 14), noise, { torchOn: false, floor: 1, playerFloor: 1 });
    expect(manager.state, 'the chase starts in the open').toBe('chase');
  });
});

describe('Q14 the partition on a real floor', () => {
  /** Floor 1's partitions, with the blocked set the floor actually carries. */
  function floorOne() {
    const entry = FLOORS[1];
    const world = new World(new THREE.Scene(), entry.map, {
      lift: entry.lift,
      task: entry.task,
      hides: entry.hides,
    });
    return { world, entry };
  }

  it('stands a screen between the mid corridor and the south room', () => {
    const { world } = floorOne();
    // The screen the layout puts at (10,13): the corridor runs cz 11, and the
    // south room is cz 12-14.
    expect(world.partitions.map(({ cx, cz }) => `${cx},${cz}`)).toContain('10,13');
    expect(world.blocked.has('10,13'), 'the screen blocks its cell').toBe(true);
    world.dispose();
  });

  it('hides a player standing behind it from the Manager walking the corridor', () => {
    const { world } = floorOne();
    const manager = new Manager(new THREE.Scene(), [at(10, 11)], world.grid);
    manager.position.set((10 + 0.5) * CELL, 0, (11 + 0.5) * CELL);
    manager.facingYaw = 0; // looking down the column, toward +z (south)
    manager.blocked = world.blocked;

    const behind = playerAt(10, 14);
    // 6 m away, dead ahead: in the cone, in range, and the screen at (10,13) is
    // the one cell the line crosses.
    expect(manager.canSee(behind, false), 'behind the screen').toBe(false);

    // And the same player is seen the moment the screen is not in the way: a
    // blocked set without the partitions is the pre-Q14 floor.
    manager.blocked = new Set([...world.blocked].filter((key) => (
      !world.partitions.some(({ cx, cz }) => `${cx},${cz}` === key)
    )));
    expect(manager.canSee(behind, false), 'screen gone').toBe(true);
    world.dispose();
  });

  it('reads the same blocked set the player collides with', () => {
    const { world } = floorOne();
    const manager = new Manager(new THREE.Scene(), [at(10, 11)], world.grid);
    manager.blocked = world.blocked;
    for (const { cx, cz } of world.partitions) {
      expect(manager.blocked.has(`${cx},${cz}`), `partition ${cx},${cz} in the sight set`).toBe(true);
    }
    world.dispose();
  });
});
