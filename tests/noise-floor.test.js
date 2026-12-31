import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { NoiseField } from '../src/player/NoiseField.js';
import { Manager } from '../src/entities/Manager.js';
import { CONFIG } from '../src/config.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

/**
 * BUG-03 and BUG-04 (docs/qa/m5-report.md): the noise field was one shared
 * circle with no way to silence it. These are the tests that fail if either
 * rule is broken again:
 *   - a noise is heard on the floor it was made on and nowhere else;
 *   - the Manager hears noise on his own floor only;
 *   - clear() empties the field (the catch respawn calls it).
 */

/** Floor 1's lift cell in world metres - the QA scenario's meeting point. */
const LIFT = { x: (11 + 0.5) * CONFIG.cell, z: (7 + 0.5) * CONFIG.cell };

describe('NoiseField: one field per floor (BUG-04)', () => {
  it('keeps the three-argument emit and two-argument heardAt working', () => {
    const field = new NoiseField(CONFIG.noise.decayPerSecond);
    field.emit(CONFIG.noise.walk, 0, 0);
    expect(field.heardAt(1, 0)).toBe(true);
    expect(field.level).toBe(CONFIG.noise.walk);
    expect(field.origin).toEqual({ x: 0, z: 0 });
  });

  it('does not hear, on one floor, a noise made on another', () => {
    const field = new NoiseField(CONFIG.noise.decayPerSecond);
    field.emit(CONFIG.noise.sprint, LIFT.x, LIFT.z, 1);
    expect(field.heardAt(LIFT.x, LIFT.z, 1)).toBe(true);
    expect(field.heardAt(LIFT.x, LIFT.z, 3)).toBe(false);
    expect(field.levelOn(3)).toBe(0);
  });

  it('the QA scenario: a 12 m sprint at floor 1\'s lift is silent at floor 3\'s lift', () => {
    const field = new NoiseField(CONFIG.noise.decayPerSecond);
    field.setFloor(1);
    field.emit(CONFIG.noise.sprint, LIFT.x, LIFT.z); // 12 m, the same world cell
    expect(CONFIG.noise.sprint).toBe(12);
    expect(field.heardAt(LIFT.x, LIFT.z, 1)).toBe(true);
    expect(field.heardAt(LIFT.x, LIFT.z, 3)).toBe(false);
  });

  it('gives each floor its own loudest emission', () => {
    const field = new NoiseField(CONFIG.noise.decayPerSecond);
    field.emit(CONFIG.noise.sprint, 0, 0, 2);
    field.emit(CONFIG.noise.crouch, 4, 4, 3);
    expect(field.levelOn(2)).toBe(CONFIG.noise.sprint);
    expect(field.originOn(2)).toEqual({ x: 0, z: 0 });
    expect(field.levelOn(3)).toBe(CONFIG.noise.crouch);
    expect(field.originOn(3)).toEqual({ x: 4, z: 4 });
    // Still the loudest standing on floor 2: a quieter one does not replace it.
    field.emit(CONFIG.noise.walk, 9, 9, 2);
    expect(field.levelOn(2)).toBe(CONFIG.noise.sprint);
  });

  it('setFloor names the floor a call without an id means', () => {
    const field = new NoiseField(CONFIG.noise.decayPerSecond, 1);
    field.emit(CONFIG.noise.walk, 2, 2);
    expect(field.levelOn(1)).toBe(CONFIG.noise.walk);
    expect(field.levelOn(2)).toBe(0);
    field.setFloor(2);
    expect(field.level).toBe(0); // the active floor's field, not floor 1's
    expect(field.heardAt(2, 2)).toBe(false);
  });

  it('decays every floor, not just the active one', () => {
    const field = new NoiseField(CONFIG.noise.decayPerSecond);
    field.emit(CONFIG.noise.sprint, 0, 0, 1);
    field.emit(CONFIG.noise.sprint, 0, 0, 4);
    field.setFloor(4);
    field.decay(0.5);
    const left = CONFIG.noise.sprint - CONFIG.noise.decayPerSecond * 0.5;
    expect(field.levelOn(1)).toBeCloseTo(left, 6);
    expect(field.levelOn(4)).toBeCloseTo(left, 6);
  });
});

describe('NoiseField.clear (BUG-03)', () => {
  it('silences the field: level 0, nothing heard anywhere', () => {
    const field = new NoiseField(CONFIG.noise.decayPerSecond, 1);
    field.emit(CONFIG.noise.sprint, LIFT.x, LIFT.z);
    field.emit(CONFIG.noise.sprint, LIFT.x, LIFT.z, 2);
    expect(field.level).toBe(CONFIG.noise.sprint);
    field.clear();
    expect(field.level).toBe(0);
    expect(field.origin).toEqual({ x: 0, z: 0 });
    expect(field.heardAt(LIFT.x, LIFT.z, 1)).toBe(false);
    expect(field.heardAt(LIFT.x, LIFT.z, 2)).toBe(false);
    expect(field.levelOn(1)).toBe(0);
    expect(field.levelOn(2)).toBe(0);
  });

  it('clears one floor when one is named', () => {
    const field = new NoiseField(CONFIG.noise.decayPerSecond);
    field.emit(CONFIG.noise.sprint, LIFT.x, LIFT.z, 1);
    field.emit(CONFIG.noise.sprint, LIFT.x, LIFT.z, 2);
    field.clear(1);
    expect(field.levelOn(1)).toBe(0);
    expect(field.levelOn(2)).toBe(CONFIG.noise.sprint);
  });

  it('is safe on a field that was never used, and the player can make noise again after', () => {
    const field = new NoiseField(CONFIG.noise.decayPerSecond, 1);
    expect(() => field.clear()).not.toThrow();
    field.clear();
    field.emit(CONFIG.noise.walk, LIFT.x, LIFT.z);
    expect(field.level).toBe(CONFIG.noise.walk);
    expect(field.heardAt(LIFT.x, LIFT.z)).toBe(true);
  });
});

describe('Manager hears his own floor only (BUG-04)', () => {
  const waypoints = [new THREE.Vector3(5, 0, 19), new THREE.Vector3(41, 0, 19)];
  /** The player well out of his sight and reach, so only hearing can move him. */
  const away = { position: new THREE.Vector3(41, 0, 3) };

  function makeManager(floor) {
    return new Manager(new THREE.Scene(), waypoints, FLOOR_1, floor);
  }

  it('ignores a noise made on another floor at the very same spot', () => {
    const manager = makeManager(3);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    // Floor 1's lift, which is also floor 3's lift: the same world cell.
    noise.emit(CONFIG.noise.sprint, manager.position.x, manager.position.z, 1);
    for (let i = 0; i < 30; i++) manager.update(1 / 60, away, noise);
    expect(manager.state).toBe('patrol');
  });

  it('investigates a noise made on his own floor', () => {
    const manager = makeManager(3);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    noise.emit(CONFIG.noise.sprint, manager.position.x + 1, manager.position.z, 3);
    manager.update(1 / 60, away, noise);
    expect(manager.state).toBe('investigate');
  });

  it('walks to the origin on his own floor, not to the other floor\'s origin', () => {
    const manager = makeManager(3);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    noise.emit(CONFIG.noise.sprint, 2, 2, 1); // floor 1's origin, 12 m
    noise.emit(CONFIG.noise.walk, 10, 20, 3); // floor 3's origin, within his ear
    manager.update(1 / 60, away, noise);
    expect(manager.state).toBe('investigate');
    expect(manager.target.x).toBe(10);
    expect(manager.target.z).toBe(20);
  });

  it('takes the floor from the update options, and setFloor moves him', () => {
    const manager = makeManager();
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    // A metre off his feet, so he has a spot to walk to.
    noise.emit(CONFIG.noise.sprint, manager.position.x + 1, manager.position.z, 2);
    manager.update(1 / 60, away, noise, { floor: 2 });
    expect(manager.state).toBe('investigate');

    const other = makeManager();
    other.setFloor(2);
    other.update(1 / 60, away, noise);
    expect(other.state).toBe('investigate');

    const wrongFloor = makeManager(4);
    wrongFloor.update(1 / 60, away, noise);
    expect(wrongFloor.state).toBe('patrol');
  });

  it('still hears nothing after the field is cleared (a catch respawn)', () => {
    const manager = makeManager(1);
    const noise = new NoiseField(CONFIG.noise.decayPerSecond, 1);
    noise.emit(CONFIG.noise.sprint, manager.position.x, manager.position.z);
    noise.clear();
    for (let i = 0; i < 30; i++) manager.update(1 / 60, away, noise);
    expect(manager.state).toBe('patrol');
  });
});
