/**
 * Q9 — the Manager variant: he waits at a lift, once a night, on night 2.
 *
 * A fourth state in Manager ('wait') with its own rule: he walks to the lift he
 * was sent to, stands there for CONFIG.manager.liftWaitSeconds, and the patrol
 * takes him back. `waitAtLift` takes it once and refuses the second time; night
 * 1 never asks, so nothing of the first night changes.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Manager } from '../src/entities/Manager.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';
import { TRIAGE, TRIAGE_META } from '../src/world/layouts/night2/floor1.js';
import { STRINGS } from '../src/ui/strings.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const managerSrc = readFileSync(root('../src/entities/Manager.js'), 'utf8');

const DT = 1 / 60;
const CELL = CONFIG.cell;

/** The Triage map's lift cell in world metres: the spot he is sent to. */
const LIFT = {
  x: (TRIAGE_META.lift.cx + 0.5) * CELL,
  z: (TRIAGE_META.lift.cz + 0.5) * CELL,
};

/** A manager on the Triage map, on a short loop with a clear walk to the lift. */
function makeManager() {
  const waypoints = [
    new THREE.Vector3(4 * CELL + 1, 0, 7 * CELL + 1),
    new THREE.Vector3(5 * CELL + 1, 0, 12 * CELL + 1),
  ];
  const manager = new Manager(new THREE.Scene(), waypoints, TRIAGE, 1);
  manager.blocked = null;
  return manager;
}

/** Step him for `seconds`, with nothing heard and nobody seen. */
function walk(manager, seconds, player = farPlayer()) {
  const noise = new NoiseField(CONFIG.noise.decayPerSecond, 1);
  let caught = false;
  for (let t = 0; t < seconds; t += DT) {
    caught = manager.update(DT, player, noise, { floor: 1, playerFloor: 1 }) || caught;
  }
  return caught;
}

/** A player far from him, making no noise. */
function farPlayer() {
  return { position: { x: 46, z: 30 }, hidden: false };
}

describe('the lift wait is a state of its own', () => {
  it('waitAtLift takes it once and refuses the second call', () => {
    const manager = makeManager();
    expect(manager.liftWaitUsed).toBe(false);
    expect(manager.waitAtLift(LIFT)).toBe(true);
    expect(manager.state).toBe('wait');
    expect(manager.liftWaitUsed).toBe(true);
    expect(manager.liftWaitAt).toEqual(LIFT);
    // once a night: the second ask does nothing at all
    expect(manager.waitAtLift({ x: 1, z: 1 })).toBe(false);
    expect(manager.liftWaitAt).toEqual(LIFT);
  });

  it('refuses a spot that is not a place', () => {
    const manager = makeManager();
    expect(manager.waitAtLift(null)).toBe(false);
    expect(manager.waitAtLift({})).toBe(false);
    expect(manager.waitAtLift({ x: NaN, z: 0 })).toBe(false);
    expect(manager.state).toBe('patrol');
    expect(manager.liftWaitUsed).toBe(false);
  });

  it('is a new state, not the investigation: he is not checking anything', () => {
    const manager = makeManager();
    manager.waitAtLift(LIFT);
    expect(manager.state).toBe('wait');
    expect(manager.state).not.toBe('investigate');
    expect(manager.checking).toBe(false);
    expect(manager.lookTimer).toBe(0);
    // and the HUD has a word for it, so it is never shown raw
    expect(STRINGS['hud.state.wait']).toBeTruthy();
    expect(STRINGS['hud.state.wait']).not.toBe('wait');
  });

  it('walks to the lift, stands there, and the patrol takes him back', () => {
    const manager = makeManager();
    manager.waitAtLift(LIFT);
    // He walks it: the Triage map has a wall in the way, so he side-steps it and
    // is there inside CONFIG.manager.liftWaitSeconds * 2 of walking.
    let arrivedAt = null;
    for (let t = 0; t < 20 && arrivedAt === null; t += DT) {
      walk(manager, DT);
      const at = Math.hypot(manager.position.x - LIFT.x, manager.position.z - LIFT.z);
      if (at <= CONFIG.manager.liftWaitRadius) arrivedAt = t;
    }
    expect(arrivedAt, 'he reached the lift').not.toBe(null);
    expect(manager.state).toBe('wait');
    // the countdown only starts once he is there
    expect(manager.liftWaitTimer).toBeGreaterThan(CONFIG.manager.liftWaitSeconds - 0.5);
    // and then he stands: the wait is counted down in place
    const parked = { x: manager.position.x, z: manager.position.z };
    walk(manager, CONFIG.manager.liftWaitSeconds * 0.5);
    expect(Math.hypot(manager.position.x - parked.x, manager.position.z - parked.z)).toBeLessThan(0.5);
    expect(manager.state).toBe('wait');
    // the wait runs out and the patrol resumes
    walk(manager, CONFIG.manager.liftWaitSeconds);
    expect(manager.state).toBe('patrol');
    expect(manager.liftWaitAt).toBe(null);
  });

  it('does not spend the wait before he has arrived', () => {
    const manager = makeManager();
    const far = { x: 40, z: 2 };
    manager.waitAtLift(far);
    // one frame, nowhere near it: the timer has not started counting down
    walk(manager, 0.1);
    expect(manager.liftWaitTimer).toBeGreaterThan(CONFIG.manager.liftWaitSeconds - 0.5);
    expect(manager.state).toBe('wait');
  });

  it('seeing the player breaks it off into a chase, and the night gets no second wait', () => {
    const manager = makeManager();
    manager.waitAtLift(LIFT);
    // stand the player right in front of him, inside the sight cone
    const yaw = manager.facingYaw;
    const player = {
      position: { x: manager.position.x + Math.sin(yaw) * 2, z: manager.position.z + Math.cos(yaw) * 2 },
      hidden: false,
    };
    const noise = new NoiseField(CONFIG.noise.decayPerSecond, 1);
    manager.update(DT, player, noise, { floor: 1, playerFloor: 1 });
    expect(manager.state).toBe('chase');
    expect(manager.waitAtLift(LIFT)).toBe(false);
  });

  it('a noise does not take him off the wait', () => {
    const manager = makeManager();
    manager.waitAtLift(LIFT);
    const player = farPlayer();
    const noise = new NoiseField(CONFIG.noise.decayPerSecond, 1);
    noise.emit(8, manager.position.x + 3, manager.position.z, 1);
    manager.update(DT, player, noise, { floor: 1, playerFloor: 1 });
    expect(manager.state).toBe('wait');
  });

  it('endLiftWait puts him back on his loop, and resetLiftWait gives the night back', () => {
    const manager = makeManager();
    manager.waitAtLift(LIFT);
    expect(manager.endLiftWait()).toBe(true);
    expect(manager.state).toBe('patrol');
    expect(manager.endLiftWait()).toBe(false);
    expect(manager.liftWaitUsed).toBe(true);
    expect(manager.resetLiftWait()).toBe(false);
    expect(manager.liftWaitUsed).toBe(false);
    expect(manager.waitAtLift(LIFT)).toBe(true);
  });
});

describe('night 1 is unchanged', () => {
  it('a fresh manager is on patrol and has not waited', () => {
    const manager = makeManager();
    expect(manager.state).toBe('patrol');
    expect(manager.liftWaitUsed).toBe(false);
    expect(manager.liftWaitAt).toBe(null);
    expect(manager.liftWaitTimer).toBe(0);
  });

  it('patrolling, investigating and chasing behave as they did', () => {
    const manager = makeManager();
    const player = farPlayer();
    const noise = new NoiseField(CONFIG.noise.decayPerSecond, 1);
    manager.update(DT, player, noise, { floor: 1, playerFloor: 1 });
    expect(manager.state).toBe('patrol');
    noise.emit(8, manager.position.x + 2, manager.position.z, 1);
    manager.update(DT, player, noise, { floor: 1, playerFloor: 1 });
    expect(manager.state).toBe('investigate');
  });

  it('he never enters the wait by himself', () => {
    const manager = makeManager();
    const player = farPlayer();
    const noise = new NoiseField(CONFIG.noise.decayPerSecond, 1);
    for (let t = 0; t < 6; t += DT) {
      manager.update(DT, player, noise, { floor: 1, playerFloor: 1 });
      expect(manager.state).not.toBe('wait');
    }
    // nothing in the update loop calls waitAtLift: it is Game's call alone
    const update = /update\(dt, player, noise[\s\S]*?\n  \}/.exec(managerSrc);
    expect(update, 'Manager.update').toBeTruthy();
    expect(update[0]).not.toContain('waitAtLift');
  });

  it('the numbers are in the config, not in the entity', () => {
    expect(CONFIG.manager.liftWaitSeconds).toBeGreaterThan(0);
    expect(CONFIG.manager.liftWaitRadius).toBeGreaterThan(0);
    expect(managerSrc).toContain('CONFIG.manager.liftWaitSeconds');
    expect(managerSrc).toContain('CONFIG.manager.liftWaitRadius');
    expect(managerSrc).not.toMatch(/liftWaitSeconds\s*=\s*\d/);
  });
});

describe('Game asks for the wait on night 2 only', () => {
  it('is wired to the lift call, after the shaft noise', () => {
    const body = /pressLift\(\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(body, 'Game.pressLift').toBeTruthy();
    expect(body[1]).toContain('this.night === CONFIG.night.annexe');
    expect(body[1]).toContain('this.managerWaitAtLift()');
    expect(body[1].indexOf('emitShaftNoise')).toBeLessThan(body[1].indexOf('managerWaitAtLift'));
  });

  it('managerWaitAtLift refuses night 1, and needs him on the player\'s floor', () => {
    // The rule is read off the source: Game.js is a heavy import, and this file
    // is kept to the Manager itself. The gate is the night and the floor.
    const body = /managerWaitAtLift\(\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(body, 'Game.managerWaitAtLift').toBeTruthy();
    expect(body[1]).toContain('this.night !== CONFIG.night.annexe');
    expect(body[1]).toContain('manager.floor !== this.floorNumber');
    expect(body[1]).toContain('manager.waitAtLift(at)');
    // the lift cell is the floor's own, in world metres (World.center's rule)
    expect(body[1]).toContain('(entry.lift.cx + 0.5) * CONFIG.cell');
    expect(body[1]).toContain('(entry.lift.cz + 0.5) * CONFIG.cell');
  });

  it('a new night at the title gives the wait back', () => {
    const body = /setNight\(night\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(body).toBeTruthy();
    expect(body[1]).toContain('resetLiftWait()');
  });
});
