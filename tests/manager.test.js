import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Manager } from '../src/entities/Manager.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

const waypoints = [new THREE.Vector3(5, 0, 19), new THREE.Vector3(41, 0, 19)];

function makeManager() {
  const scene = new THREE.Scene();
  return new Manager(scene, waypoints, FLOOR_1);
}

describe('Manager', () => {
  it('patrols between waypoints when nothing is heard', () => {
    const manager = makeManager();
    const player = { position: new THREE.Vector3(41, 0, 3) };
    const noise = new NoiseField(10);
    const startX = manager.position.x;
    for (let i = 0; i < 60; i++) manager.update(1 / 60, player, noise);
    expect(manager.state).toBe('patrol');
    expect(manager.position.x).toBeGreaterThan(startX);
  });

  it('investigates a noise it can hear', () => {
    const manager = makeManager();
    const player = { position: new THREE.Vector3(41, 0, 3) };
    const noise = new NoiseField(10);
    noise.emit(8, 5, 15);
    manager.update(1 / 60, player, noise);
    expect(manager.state).toBe('investigate');
  });

  it('catches the player when close enough', () => {
    const manager = makeManager();
    const player = { position: manager.position.clone().add(new THREE.Vector3(0.5, 0, 0)) };
    const noise = new NoiseField(10);
    const caught = manager.update(1 / 60, player, noise);
    expect(caught).toBe(true);
  });
});
