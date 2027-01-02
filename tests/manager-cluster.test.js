import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Manager, sightBlocked } from '../src/entities/Manager.js';
import {
  boundedPath,
  clearPath,
  newPathMemory,
  openGoalCell,
  tickPathMemory,
} from '../src/entities/ManagerStep.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { collides, solidAt } from '../src/world/Collision.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

/**
 * R7 — the Manager round a furniture cluster.
 *
 * Q6's greedy side-step gets him past one furniture cell (tests/manager-path).
 * On floor 1 the reception desk is a cluster - the 2x2 block
 * (9,6)(10,6)(9,7)(10,7) plus (13,6), (11,5) and (12,7) - and the greedy step
 * used to slide him along its edge into a corner at about (10.8, 5.15) where
 * the straight step and both perpendiculars are blocked, and he waited there
 * forever. R7 plans a bounded breadth-first path instead.
 *
 * The blocked set below is the floor-1 one the repro measured: all 22 cells.
 */
const BLOCKED_CELLS = '10,1 10,13 10,6 10,7 11,1 11,5 12,1 12,7 13,6 17,1 2,1 2,2 '
  + '20,13 3,1 4,1 5,1 5,5 6,1 8,1 9,1 9,6 9,7';
const FLOOR_1_BLOCKED = new Set(BLOCKED_CELLS.split(' '));

const CELL = CONFIG.cell;
const RADIUS = 0.35;
const at = (cx, cz) => new THREE.Vector3((cx + 0.5) * CELL, 0, (cz + 0.5) * CELL);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const cellOf = (p) => ({ cx: Math.floor(p.x / CELL), cz: Math.floor(p.z / CELL) });

/** A 60 x 60 room, open everywhere inside: far bigger than the path budget. */
const BIG = Array.from({ length: 60 }, (_, z) => {
  if (z === 0 || z === 59) return '#'.repeat(60);
  return `#${'.'.repeat(58)}#`;
});

/** A room split in two by a wall column at cell 8: no way round it. */
const WALLED = [
  '##################',
  '#.......#........#',
  '#.......#........#',
  '#.......#........#',
  '##################',
];

function makeManager(startCell, grid = FLOOR_1, blocked = FLOOR_1_BLOCKED) {
  const manager = new Manager(new THREE.Scene(), [at(2, 9), at(20, 9)], grid);
  manager.blocked = blocked;
  manager.position.copy(at(...startCell));
  manager.target.copy(at(...startCell));
  return manager;
}

/** A player he can see: straight in front of him, not hiding. */
function seenPlayer(manager, cell) {
  const position = at(...cell);
  const player = { position, hidden: false };
  manager.facingYaw = Math.atan2(position.x - manager.position.x, position.z - manager.position.z);
  return player;
}

const farPlayer = () => ({ position: new THREE.Vector3(400, 0, 400), hidden: true });

/** Run the Manager for `seconds` of 60 fps frames. */
function run(manager, player, noise, seconds) {
  let caught = false;
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    if (manager.update(1 / 60, player, noise)) caught = true;
  }
  return caught;
}

/**
 * R8: a chase from a start cell at a player standing still in `to`, run until
 * he catches or until the chase is dropped (his state leaves 'chase').
 * `lostAt` is where he stood on the frame it was dropped, or null when the
 * chase ran the whole time. (Before R8 this was `chaseTime`, a catch-time pin:
 * with walls see-through the four cases below always ended in a catch.)
 */
function chaseUntilLost(from, to, maxSeconds) {
  const manager = makeManager(from);
  const player = seenPlayer(manager, to);
  const noise = new NoiseField(CONFIG.noise.decayPerSecond);
  const frames = Math.round(maxSeconds * 60);
  let started = false;
  for (let i = 0; i < frames; i++) {
    const caught = manager.update(1 / 60, player, noise);
    if (caught) return { caught: true, started, lostAt: null, manager, player };
    if (manager.state === 'chase') started = true;
    else if (started) return { caught: false, started, lostAt: manager.position.clone(), manager, player };
  }
  return { caught: false, started, lostAt: null, manager, player };
}

/**
 * R8: the chase round the reception cluster runs, closes in, and ends only
 * when a wall of the map stands on the line between him and the player.
 */
function expectChaseLostAtThePillar(from, to, maxSeconds) {
  const { caught, started, lostAt, manager, player } = chaseUntilLost(from, to, maxSeconds);
  expect(started, 'he chases at the start: the first line is clear').toBe(true);
  expect(caught, 'no catch: the wall pillar is in the way').toBe(false);
  expect(lostAt, 'the chase was dropped, not left running').not.toBeNull();
  // R7 still holds: he left the cell he started in and closed the distance.
  const start = at(...from);
  expect(dist(lostAt, player.position)).toBeLessThan(dist(start, player.position));
  // And what dropped it is the sight rule, not the path rule: a wall of the
  // map stands on the line from where he stood.
  expect(sightBlocked(null, CELL, lostAt, player.position, FLOOR_1)).toBe(true);
  // He was not stuck: the bounded path was planned and used on the way.
  expect(manager.pathStep.runs).toBeGreaterThan(0);
  return manager;
}

describe('R7 — the three config keys', () => {
  it('names the numbers in CONFIG.manager, not in the code', () => {
    expect(CONFIG.manager.sideStepSeconds).toBe(0.75);
    expect(CONFIG.manager.pathBudgetCells).toBe(48);
    expect(CONFIG.manager.pathReplanSeconds).toBe(0.35);
  });
});

describe('R7 — boundedPath, the bounded breadth-first search', () => {
  it('finds the walk round the reception cluster and every cell of it is open', () => {
    const start = { cx: 10, cz: 5 };            // the corner the greedy step boxed him in
    const goal = openGoalCell(FLOOR_1, FLOOR_1_BLOCKED, { cx: 12, cz: 6 });
    expect(goal).toEqual({ cx: 12, cz: 6 });

    const { cells, expanded } = boundedPath(FLOOR_1, FLOOR_1_BLOCKED, start, goal);
    expect(cells.length).toBeGreaterThan(0);
    expect(cells[cells.length - 1]).toEqual(goal);
    expect(expanded).toBeLessThanOrEqual(CONFIG.manager.pathBudgetCells);

    // Four-connected from the start, and every cell is one he can stand in.
    let prev = start;
    for (const c of cells) {
      expect(Math.abs(c.cx - prev.cx) + Math.abs(c.cz - prev.cz)).toBe(1);
      expect(solidAt(FLOOR_1, c.cx, c.cz, FLOOR_1_BLOCKED)).toBe(false);
      prev = c;
    }
  });

  it('gives up on a goal further off than the budget: no path, expanded === budget', () => {
    const { cells, expanded } = boundedPath(BIG, null, { cx: 1, cz: 1 }, { cx: 58, cz: 58 },
      CONFIG.manager.pathBudgetCells);
    expect(cells).toEqual([]);
    expect(expanded).toBe(CONFIG.manager.pathBudgetCells);
  });

  it('the budget is the cap: a smaller budget expands no more than that', () => {
    const { cells, expanded } = boundedPath(BIG, null, { cx: 1, cz: 1 }, { cx: 58, cz: 58 }, 5);
    expect(cells).toEqual([]);
    expect(expanded).toBe(5);
  });

  it('expands no more than the budget even when it does find the goal', () => {
    const { cells, expanded } = boundedPath(FLOOR_1, FLOOR_1_BLOCKED,
      { cx: 8, cz: 6 }, { cx: 12, cz: 6 }, CONFIG.manager.pathBudgetCells);
    expect(cells.length).toBeGreaterThan(0);
    expect(expanded).toBeLessThanOrEqual(CONFIG.manager.pathBudgetCells);
  });

  it('a start that is already the goal is no walk at all', () => {
    const { cells, expanded } = boundedPath(BIG, null, { cx: 5, cz: 5 }, { cx: 5, cz: 5 });
    expect(cells).toEqual([]);
    expect(expanded).toBe(0);
  });
});

describe('R7 — openGoalCell, the goal the path aims for', () => {
  it('is the goal cell itself when it is open', () => {
    expect(openGoalCell(FLOOR_1, FLOOR_1_BLOCKED, { cx: 12, cz: 6 })).toEqual({ cx: 12, cz: 6 });
  });

  it('is the nearest open cell in the ring when the goal cell is furniture', () => {
    // (11,5) is a desk cell: the nearest open cells are (10,5), (12,5) and (11,6).
    const goal = openGoalCell(FLOOR_1, FLOOR_1_BLOCKED, { cx: 11, cz: 5 });
    expect(goal).not.toBeNull();
    expect(solidAt(FLOOR_1, goal.cx, goal.cz, FLOOR_1_BLOCKED)).toBe(false);
    const d = Math.max(Math.abs(goal.cx - 11), Math.abs(goal.cz - 5));
    expect(d).toBe(1);
  });

  it('is null when nothing in the two-cell ring is open', () => {
    // A single open cell with walls all round it.
    const boxed = ['#####', '#...#', '#####'];
    expect(openGoalCell(boxed, new Set(['1,1', '2,1', '3,1']), { cx: 2, cz: 1 })).toBeNull();
  });
});

describe('R7 — the path memory', () => {
  it('starts empty with the cooldown and both cost counters at zero', () => {
    const m = newPathMemory();
    expect(m).toEqual({ cells: [], targetKey: null, cooldown: 0, runs: 0, expanded: 0 });
  });

  it('the cooldown runs down with the clock and stops at zero', () => {
    const m = newPathMemory();
    m.cooldown = CONFIG.manager.pathReplanSeconds;
    tickPathMemory(m, 0.1);
    expect(m.cooldown).toBeCloseTo(0.25, 9);
    tickPathMemory(m, 5);
    expect(m.cooldown).toBe(0);
  });

  it('clearPath forgets the cells and the goal they were for', () => {
    const m = newPathMemory();
    m.cells = [{ cx: 1, cz: 1 }];
    m.targetKey = '1,1';
    clearPath(m);
    expect(m.cells).toEqual([]);
    expect(m.targetKey).toBeNull();
  });
});

describe('R7 — the chase round the reception cluster', () => {
  // The repro's six floor-1 cases. Before R7 none of them was caught: the
  // greedy step boxed him in at about (10.8, 5.15) and he waited there.
  //
  // R8 — WHAT CHANGED HERE. These four were "caught inside 10 s" pins, with
  // the catch times R7 measured (the shortest walk round the cluster is ~24 m
  // of cell centres at 2.8 m/s, so 8.8 s was the best it got). R8 makes the
  // map's `#` cells block his sight, and floor 1's row 4 is
  // `#..##..#...##...#..##..#`: the wall cells (11,4) and (12,4) stand north of
  // the desk cluster, and the walk round it has to pass them (the south side
  // is the wall row 8). He walks round exactly as R7 taught him and the chase
  // now ends the frame the pillar comes between him and the player, at (10,4)
  // — before R8 he saw straight through the pillar and caught.
  //
  // R7's own guarantee is still asserted in each case: the chase starts, he
  // leaves the cell that boxed him in and closes in, and the only thing that
  // ends the chase is a wall on the sight line. The catch itself is still
  // pinned by the open-room case at the end of this file ("Q6's single
  // furniture cell on the line is still walked round"), where no wall is in
  // the way — the wall is the change, not the chase.
  it('(8,6) -> (12,6): the case the repro measured — R7 walks him round, R8 ends it at the pillar', () => {
    expectChaseLostAtThePillar([8, 6], [12, 6], 10);
  });

  it('(8,7) -> (12,6): R7 walks him round, R8 ends it at the pillar', () => {
    expectChaseLostAtThePillar([8, 7], [12, 6], 10);
  });

  it('(8,6) -> (12,5): R7 walks him round, R8 ends it at the pillar', () => {
    expectChaseLostAtThePillar([8, 6], [12, 5], 10);
  });

  it('(8,5) -> (12,6): R7 walks him round, R8 ends it at the pillar', () => {
    expectChaseLostAtThePillar([8, 5], [12, 6], 15);
  });

  it('R8: the pillar that ends it is a wall of the map, not the furniture', () => {
    // The cell he is standing in when the chase ends, and the wall cell the
    // line from it to the player crosses.
    const { lostAt, player } = chaseUntilLost([8, 6], [12, 6], 10);
    expect(cellOf(lostAt)).toEqual({ cx: 10, cz: 4 });
    expect(FLOOR_1[4][11], 'floor 1 row 4, cell 11 is a wall').toBe('#');
    expect(sightBlocked(null, CELL, lostAt, player.position, FLOOR_1)).toBe(true);
    // Take the walls away and the same chase still catches: the loss is the
    // wall rule and nothing else.
    const openGrid = FLOOR_1.map((row) => row.replace(/#/g, '.'));
    const manager = new Manager(new THREE.Scene(), [at(2, 9), at(20, 9)], openGrid);
    manager.blocked = FLOOR_1_BLOCKED;
    manager.position.copy(at(8, 6));
    manager.target.copy(at(8, 6));
    const seen = seenPlayer(manager, [12, 6]);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    expect(run(manager, seen, noise, 12), 'caught once the walls are gone').toBe(true);
  });

  it('(8,7) -> (11,5): the goal is a desk cell, so he closes to the nearest he can stand', () => {
    // A player cannot stand inside a blocked cell (collision), so this is not a
    // catch: he walks round and gets as close as the furniture allows.
    const manager = makeManager([8, 7]);
    const player = seenPlayer(manager, [11, 5]);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const before = dist(manager.position, player.position);
    run(manager, player, noise, 12);
    expect(dist(manager.position, player.position)).toBeLessThan(before);
    expect(dist(manager.position, player.position)).toBeLessThan(1.6);
  });

  it('walks round and never stands in a wall or a furniture cell, frame by frame', () => {
    const manager = makeManager([8, 6]);
    const player = seenPlayer(manager, [12, 6]);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    for (let i = 0; i < 600; i++) {
      manager.update(1 / 60, player, noise);
      expect(collides(FLOOR_1, CELL, manager.position.x, manager.position.z, RADIUS, FLOOR_1_BLOCKED))
        .toBe(false);
    }
  });

  it('the path is a short walk, not a route across the building', () => {
    const manager = makeManager([8, 6]);
    const player = seenPlayer(manager, [12, 6]);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    run(manager, player, noise, 9);
    expect(manager.pathStep.runs).toBeGreaterThan(0);
    expect(manager.pathStep.expanded).toBeLessThanOrEqual(CONFIG.manager.pathBudgetCells);
    expect(manager.pathStep.cells.length).toBe(0);      // the walk was used up
  });
});

describe('R7 — the cost cap', () => {
  it('a 60 fps chase runs at most one search per pathReplanSeconds', () => {
    const seconds = 12;
    const manager = makeManager([8, 6]);
    const player = seenPlayer(manager, [13, 7]);        // out of sight at the start: he re-sees and re-plans
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    run(manager, player, noise, seconds);
    const cap = Math.ceil(seconds / CONFIG.manager.pathReplanSeconds) + 1;
    expect(manager.pathStep.runs).toBeGreaterThan(0);
    expect(manager.pathStep.runs).toBeLessThanOrEqual(cap);
  });

  it('no search at all when the straight step is clear', () => {
    const manager = makeManager([8, 6], FLOOR_1, new Set());
    const player = seenPlayer(manager, [12, 6]);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    run(manager, player, noise, 4);
    expect(manager.pathStep.runs).toBe(0);
  });

  it('the patrol branch never plans a path', () => {
    const manager = makeManager([2, 9]);
    manager.waypoints = [at(2, 9), at(20, 9)];
    manager.target.copy(manager.waypoints[0]);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    run(manager, farPlayer(), noise, 6);
    expect(manager.state).toBe('patrol');
    expect(manager.sideStep.side).toBe(0);
    expect(manager.pathStep.runs).toBe(0);
    expect(manager.pathStep.cells).toEqual([]);
  });
});

describe('R7 — what R7 must not change', () => {
  it("Q6's single furniture cell on the line is still walked round", () => {
    const GRID = [
      '##################',
      '#................#',
      '#................#',
      '#................#',
      '#................#',
      '#................#',
      '#................#',
      '#................#',
      '#................#',
      '##################',
    ];
    const manager = makeManager([3, 5], GRID, new Set(['5,5']));
    const player = seenPlayer(manager, [8, 5]);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    expect(run(manager, player, noise, 6)).toBe(true);
    expect(dist(manager.position, player.position)).toBeLessThan(CONFIG.manager.catchDistance);
  });

  it('a wall still stops him: an empty blocked set leaves him west of the wall', () => {
    const manager = makeManager([3, 2], WALLED, new Set());
    const player = farPlayer();
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const spot = at(12, 2);                            // the far side of the wall column
    noise.emit(30, spot.x, spot.z);

    manager.update(1 / 60, player, noise);
    expect(manager.state).toBe('investigate');
    run(manager, player, noise, 6);
    expect(manager.position.x).toBeLessThan(16);       // the wall column is cell 8: x = 16
    expect(manager.sideStep.side).toBe(0);
    expect(manager.pathStep.runs).toBe(0);             // no path was planned round a wall
    expect(dist(manager.position, spot)).toBeGreaterThan(8);
  });

  it('he loses sight at 10 m and the patrol drops the path (the design rule)', () => {
    // (8,6) to (13,7) is 10.2 m apart: beyond CONFIG.manager.sightRange, so the
    // chase is not continuous and the state falls back to patrol, which clears
    // the path. The path rule is not what stops this case - the sight range is.
    const manager = makeManager([8, 6]);
    const player = seenPlayer(manager, [13, 7]);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    expect(dist(manager.position, player.position)).toBeGreaterThan(CONFIG.manager.sightRange);
    let fellBack = false;
    for (let i = 0; i < 300; i++) {
      manager.update(1 / 60, player, noise);
      if (manager.state === 'patrol') {
        fellBack = true;
        expect(manager.pathStep.cells).toEqual([]);
      }
    }
    expect(fellBack).toBe(true);
  });
});
