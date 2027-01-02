import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Manager } from '../src/entities/Manager.js';
import { SIDE_HOLD_SECONDS } from '../src/entities/ManagerStep.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { collides } from '../src/world/Collision.js';

/**
 * Q6 — the Manager off his patrol. In chase and investigate he walks a straight
 * line at his target and has no pathfinding: a single furniture cell on that
 * line used to stop him dead. These tests put one there and ask whether he gets
 * round it, and that nothing else about him changed.
 *
 * The room below is open on every interior cell, so the only thing in his way
 * is the cell the test blocks.
 */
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

/** A room split in two by a wall column at cell 8: no way round it. */
const WALLED = [
  '##################',
  '#.......#........#',
  '#.......#........#',
  '#.......#........#',
  '##################',
];

const CELL = CONFIG.cell;
const RADIUS = 0.35;
/** Centre of a cell, in world metres (the cell's own coordinates). */
const at = (cx, cz) => new THREE.Vector3((cx + 0.5) * CELL, 0, (cz + 0.5) * CELL);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function makeManager(startCell = [3, 5], grid = GRID) {
  const waypoints = [at(2, 1), at(15, 1)];
  const manager = new Manager(new THREE.Scene(), waypoints, grid);
  manager.position.copy(at(...startCell));
  manager.target.copy(at(...startCell));
  return manager;
}

/** A player the Manager can see: straight in front of him, not hiding. */
function seenPlayer(manager, cell) {
  const position = at(...cell);
  const player = { position, hidden: false };
  manager.facingYaw = Math.atan2(position.x - manager.position.x, position.z - manager.position.z);
  return player;
}

/** A player he can neither see nor hear: far off, hidden. */
const farPlayer = () => ({ position: new THREE.Vector3(400, 0, 400), hidden: true });

/** Run the Manager for `seconds` of 60 fps frames, reporting whether he caught. */
function run(manager, player, noise, seconds) {
  let caught = false;
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    if (manager.update(1 / 60, player, noise)) caught = true;
  }
  return caught;
}

describe('Q6 — a blocked cell on the Manager\'s line', () => {
  it('chase: a furniture cell between him and the player must not stop him dead', () => {
    const manager = makeManager([3, 5]);
    const blocked = new Set(['5,5']);          // one cell of furniture, dead ahead
    manager.blocked = blocked;
    const player = seenPlayer(manager, [8, 5]);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);

    const caught = run(manager, player, noise, 6);
    expect(manager.state).toBe('chase');
    expect(caught).toBe(true);
    expect(dist(manager.position, player.position)).toBeLessThan(CONFIG.manager.catchDistance);
  });

  it('investigate: a furniture cell between him and the noise must not stop him dead', () => {
    const manager = makeManager([3, 5]);
    manager.blocked = new Set(['5,5']);
    const player = farPlayer();
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const spot = at(8, 5);
    noise.emit(12, spot.x, spot.z);

    manager.update(1 / 60, player, noise);
    expect(manager.state).toBe('investigate');
    run(manager, player, noise, 6);
    expect(dist(manager.position, spot)).toBeLessThan(0.5);
  });

  it('gets round without flipping sides every frame (no jitter)', () => {
    const manager = makeManager([3, 5]);
    manager.blocked = new Set(['5,5']);
    const player = seenPlayer(manager, [8, 5]);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    let flips = 0;
    let lastSide = 0;
    let sideFrames = 0;
    for (let i = 0; i < 360; i++) {
      manager.update(1 / 60, player, noise);
      const side = manager.sideStep.side;
      if (side !== 0) {
        sideFrames++;
        if (lastSide !== 0 && side !== lastSide) flips++;
        lastSide = side;
      }
    }
    expect(sideFrames).toBeGreaterThan(10);   // he did go round, not straight through
    expect(flips).toBe(0);                    // and on one side the whole way
  });

  it('remembers the side he went round on, for at most the hold', () => {
    const manager = makeManager([3, 5]);
    manager.blocked = new Set(['5,5']);
    const player = seenPlayer(manager, [8, 5]);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    for (let i = 0; i < 60; i++) manager.update(1 / 60, player, noise);
    expect(Math.abs(manager.sideStep.side)).toBe(1);
    expect(manager.sideStep.hold).toBeGreaterThan(0);
    expect(manager.sideStep.hold).toBeLessThanOrEqual(SIDE_HOLD_SECONDS);
  });

  it('never steps into a blocked cell or a wall while going round', () => {
    const manager = makeManager([3, 5]);
    const blocked = new Set(['5,5']);
    manager.blocked = blocked;
    const player = seenPlayer(manager, [8, 5]);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    for (let i = 0; i < 360; i++) {
      manager.update(1 / 60, player, noise);
      expect(collides(GRID, CELL, manager.position.x, manager.position.z, RADIUS, blocked)).toBe(false);
    }
  });

  it('a wall still stops him as it always did: he does not walk round a wall', () => {
    const manager = makeManager([3, 2], WALLED);
    manager.blocked = new Set();                // furniture none: the wall is the blocker
    const player = farPlayer();
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const spot = at(12, 2);                     // the far side of the wall column
    noise.emit(30, spot.x, spot.z);

    manager.update(1 / 60, player, noise);
    expect(manager.state).toBe('investigate');
    run(manager, player, noise, 6);
    // The wall column is cell 8, so its west face is x = 16.
    expect(manager.position.x).toBeLessThan(16);
    expect(manager.sideStep.side).toBe(0);
    expect(dist(manager.position, spot)).toBeGreaterThan(8);
  });

  it('patrol is untouched: a blocked leg is still walked straight, with no side-step', () => {
    const manager = makeManager([2, 5]);
    manager.waypoints[0] = at(2, 5);
    manager.waypoints[1] = at(8, 5);
    manager.target.copy(manager.waypoints[0]);
    manager.blocked = new Set(['5,5']);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    run(manager, farPlayer(), noise, 4);
    expect(manager.state).toBe('patrol');
    expect(manager.sideStep.side).toBe(0);
    expect(manager.position.x).toBeLessThan(10);   // stopped at the furniture cell
    expect(manager.position.z).toBeCloseTo(at(2, 5).z, 6);
  });

  it('still cannot catch a hidden player, even at arm\'s length', () => {
    const manager = makeManager([3, 5]);
    manager.blocked = new Set(['5,5']);
    const player = { position: manager.position.clone().add(new THREE.Vector3(0.4, 0, 0)), hidden: true };
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    noise.emit(12, player.position.x, player.position.z);
    expect(run(manager, player, noise, 3)).toBe(false);
  });
});
