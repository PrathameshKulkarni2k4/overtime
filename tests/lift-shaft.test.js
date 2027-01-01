import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Lift, LIFT_STATE, shaftPosition } from '../src/systems/Lift.js';
import { Game } from '../src/core/Game.js';
import { Manager } from '../src/entities/Manager.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { FLOORS } from '../src/world/World.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

const DT = 0.1;

function makeLift(options = {}) {
  return new Lift(CONFIG, { random: () => 0.99, ...options });
}

/** Advance the car, collecting every step it reported. */
function advance(lift, seconds, dt = DT) {
  const steps = [];
  for (let t = 0; t < seconds - 1e-9; t += dt) steps.push(lift.update(dt));
  return steps.filter((s) => s.event || s.noise);
}

function makeManager() {
  const waypoints = [new THREE.Vector3(5, 0, 19), new THREE.Vector3(41, 0, 19)];
  return new Manager(new THREE.Scene(), waypoints, FLOOR_1);
}

describe('twist 2 — the shaft is one room', () => {
  it('drops a 10 m ding at the shaft on all five floors, one event per floor', () => {
    const events = makeLift().shaftNoise();
    expect(events.map((e) => e.floor)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(events.map((e) => e.floor)).size).toBe(5);
    for (const event of events) {
      expect(event.radius).toBe(CONFIG.lift.arriveNoiseRadius);
      expect(event.radius).toBe(10);
      expect(event.kind).toBe('ding');
      // At that floor's own lift cell, not the car's current floor.
      const entry = FLOORS[event.floor];
      expect(event.x).toBe((entry.lift.cx + 0.5) * CONFIG.cell);
      expect(event.z).toBe((entry.lift.cz + 0.5) * CONFIG.cell);
    }
    expect(CONFIG.lift.dingEveryFloor).toBe(true);
  });

  it('puts the shaft on a floor where that floor\'s lift cell is', () => {
    for (const floor of [1, 2, 3, 4, 5]) {
      const at = shaftPosition(floor, CONFIG);
      const entry = FLOORS[floor];
      expect(at.x).toBe((entry.lift.cx + 0.5) * CONFIG.cell);
      expect(at.z).toBe((entry.lift.cz + 0.5) * CONFIG.cell);
    }
    expect(shaftPosition(9, CONFIG)).toBeNull();
  });

  it('drops the shaft ding on a call from floor 3 at the floor-5 shaft', () => {
    const lift = makeLift();
    const press = lift.press(3, 2);
    expect(press.accepted).toBe(true);
    expect(press.noise).toBeNull(); // the button itself is still silent
    expect(press.shaft).toHaveLength(5);
    const five = press.shaft.filter((e) => e.floor === 5);
    expect(five).toHaveLength(1);
    expect(five[0]).toMatchObject({ floor: 5, radius: 10 });
    expect(five[0].x).toBe((FLOORS[5].lift.cx + 0.5) * CONFIG.cell);
  });

  it('drops the shaft ding again on the arrival, wherever the car lands', () => {
    const lift = makeLift();
    lift.press(3, 2);
    const arrived = advance(lift, 8.1).find((s) => s.event === 'arrived');
    expect(arrived).toBeTruthy();
    expect(arrived.noise.radius).toBe(10);
    expect(arrived.shaft).toHaveLength(5);
    expect(arrived.shaft.map((e) => e.floor)).toEqual([1, 2, 3, 4, 5]);
    expect(lift.floor).toBe(3);
  });

  it('makes no shaft noise on a refused press: the car did not move', () => {
    const lift = makeLift();
    const press = lift.press(5, 1); // keycard 1 does not open floor 5
    expect(press.accepted).toBe(false);
    expect(press.shaft).toBeUndefined();
  });

  it('costs the same 4 s per floor it always did: the bait is paid for in time', () => {
    const lift = makeLift();
    expect(lift.floor).toBe(1);
    lift.press(3, 2);
    expect(lift.remaining).toBe(2 * CONFIG.lift.secondsPerFloor);
    expect(lift.remaining).toBe(8);
    expect(lift.state).toBe(LIFT_STATE.CALLED);
    // And the car cannot be cancelled while it travels.
    expect(lift.press(1, 2).accepted).toBe(false);
  });

  it('says nothing when CONFIG.lift.dingEveryFloor is off (night 1 as it was)', () => {
    const off = { ...CONFIG, lift: { ...CONFIG.lift, dingEveryFloor: false } };
    const lift = new Lift(off, { random: () => 0.99 });
    expect(lift.shaftNoise()).toEqual([]);
    expect(lift.press(2, 1).shaft).toEqual([]);
  });
});

describe('twist 2 — he hears a ding made on any floor', () => {
  /** The shaft noise for one floor, emitted into a field for that floor. */
  function ding(noise, floor, lift = makeLift()) {
    const event = lift.shaftNoise().find((e) => e.floor === floor);
    noise.emit(event.radius, event.x, event.z, event.floor);
    return event;
  }

  it('walks to the shaft when the ding reaches him on his own floor', () => {
    const manager = makeManager();
    const shaft = shaftPosition(1, CONFIG);
    // He stands within the 10 m the ding carries.
    manager.position.set(shaft.x + 8, 0, shaft.z);
    manager.target.copy(manager.position);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const player = { position: new THREE.Vector3(41, 0, 3) }; // out of his sight

    const event = ding(noise, 1);
    manager.checkShaft(event);
    expect(manager.state).toBe('investigate');
    expect(manager.checking).toBe(true);
    expect(manager.target.x).toBe(shaft.x);
    expect(manager.target.z).toBe(shaft.z);

    // One frame later he is still investigating, and walking to it.
    manager.update(1 / 60, player, noise, { floor: 1, playerFloor: 1 });
    expect(manager.state).toBe('investigate');
    expect(manager.moving).toBe(true);
  });

  it('leaves him on patrol when the ding is 12 m away: it does not reach him', () => {
    const manager = makeManager();
    const shaft = shaftPosition(1, CONFIG);
    manager.position.set(shaft.x + 12, 0, shaft.z);
    manager.target.copy(manager.position);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const player = { position: new THREE.Vector3(41, 0, 3) };

    const event = ding(noise, 1);
    const d = Math.hypot(manager.position.x - event.x, manager.position.z - event.z);
    expect(d).toBe(12);
    expect(d).toBeGreaterThan(event.radius);
    // The noise field does not carry it to him, and nothing else moves him.
    expect(noise.heardAt(manager.position.x, manager.position.z, 1)).toBe(false);
    manager.update(1 / 60, player, noise, { floor: 1, playerFloor: 1 });
    expect(manager.state).toBe('patrol');
    expect(manager.checking).toBe(false);
  });

  it('measures the reach in the game before it calls him: managerHearShaft', () => {
    const manager = makeManager();
    const shaft = shaftPosition(1, CONFIG);
    const game = { manager };
    // Within the 10 m the ding carries: he takes it.
    manager.position.set(shaft.x + 8, 0, shaft.z);
    expect(Game.prototype.managerHearShaft.call(game, { floor: 1, radius: 10, x: shaft.x, z: shaft.z })).toBe(true);
    expect(manager.state).toBe('investigate');
    // 12 m out: nothing changes.
    manager.state = 'patrol';
    manager.checking = false;
    manager.position.set(shaft.x + 12, 0, shaft.z);
    expect(Game.prototype.managerHearShaft.call(game, { floor: 1, radius: 10, x: shaft.x, z: shaft.z })).toBe(false);
    expect(manager.state).toBe('patrol');
  });

  it('looks at the shaft for CONFIG.manager.lookInsideSeconds, then goes back to the patrol', () => {
    const manager = makeManager();
    const shaft = shaftPosition(1, CONFIG);
    manager.position.set(shaft.x, 0, shaft.z);
    manager.target.copy(manager.position);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const player = { position: new THREE.Vector3(41, 0, 3) };

    manager.checkShaft(shaft);
    // At the shaft already: one frame sets the look timer.
    manager.update(1 / 60, player, noise, { floor: 1, playerFloor: 1 });
    expect(manager.lookTimer).toBe(CONFIG.manager.lookInsideSeconds);
    expect(CONFIG.manager.lookInsideSeconds).toBe(3);

    for (let t = 0; t < 2.9; t += 0.1) manager.update(0.1, player, noise, { floor: 1, playerFloor: 1 });
    expect(manager.lookTimer).toBeGreaterThan(0);
    for (let t = 0; t < 0.4; t += 0.1) manager.update(0.1, player, noise, { floor: 1, playerFloor: 1 });
    expect(manager.lookTimer).toBeLessThanOrEqual(0);
    expect(manager.checking).toBe(false);
    expect(manager.state).toBe('patrol');
  });

  it('does not take a shaft ding in the middle of a chase', () => {
    const manager = makeManager();
    manager.state = 'chase';
    expect(manager.checkShaft(shaftPosition(1, CONFIG))).toBe(false);
    expect(manager.state).toBe('chase');
  });

  it('routes the far ding into the noise field and the elsewhere subtitle', () => {
    const gameSrc = readFileSync(new URL('../src/core/Game.js', import.meta.url).pathname, 'utf8');
    expect(gameSrc).toContain('this.emitShaftNoise(result.shaft)');
    expect(gameSrc).toContain('this.emitShaftNoise(liftStep.shaft)');
    expect(gameSrc).toContain('this.noise.emit(event.radius, event.x, event.z, event.floor)');
    expect(gameSrc).toContain("this.hud.subtitle('cue.lift.ding.elsewhere')");
    expect(gameSrc).toContain('this.managerHearShaft(event)');
  });
});
