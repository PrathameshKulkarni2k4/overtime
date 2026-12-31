import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Torch } from '../src/player/Torch.js';
import { Manager } from '../src/entities/Manager.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

function makeTorch() {
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 200);
  return { camera, torch: new Torch(camera) };
}

describe('the torch', () => {
  it('is a spotlight on the camera, a 30 degree cone 8 m long, off to start', () => {
    const { camera, torch } = makeTorch();
    expect(torch.light.isSpotLight).toBe(true);
    expect(torch.light.parent).toBe(camera);
    expect(torch.light.angle).toBeCloseTo(THREE.MathUtils.degToRad(30), 6);
    expect(torch.light.distance).toBe(8);
    expect(torch.on).toBe(false);
    expect(torch.light.visible).toBe(false);
  });

  it('starts with a full battery and two spare batteries', () => {
    const { torch } = makeTorch();
    expect(torch.battery).toBe(CONFIG.torch.batteryPercent);
    expect(torch.battery).toBe(100);
    expect(torch.spares).toBe(2);
  });

  it('toggles on and off with F, and only lights while it is on', () => {
    const { torch } = makeTorch();
    expect(CONFIG.torch.key).toBe('KeyF');
    expect(torch.toggle()).toBe('on');
    expect(torch.on).toBe(true);
    expect(torch.light.visible).toBe(true);
    expect(torch.toggle()).toBe('off');
    expect(torch.on).toBe(false);
    expect(torch.light.visible).toBe(false);
  });

  it('drains 1 percent of battery a second while it is on', () => {
    const { torch } = makeTorch();
    torch.toggle();
    for (let i = 0; i < 90; i++) torch.update(1);
    expect(torch.battery).toBeCloseTo(10, 6);
    expect(torch.charge).toBeCloseTo(0.1, 6);
  });

  it('does not drain while it is off', () => {
    const { torch } = makeTorch();
    for (let i = 0; i < 30; i++) torch.update(1);
    expect(torch.battery).toBe(100);
  });

  it('clicks off when the cell empties, and an empty cell cannot be lit again', () => {
    const { torch } = makeTorch();
    torch.toggle();
    let clicks = 0;
    for (let i = 0; i < 200; i++) if (torch.update(1) === 'click') clicks += 1;
    expect(torch.battery).toBe(0);
    expect(torch.on).toBe(false);
    expect(torch.light.visible).toBe(false);
    expect(clicks).toBe(1);
    expect(torch.toggle()).toBe('click');
    expect(torch.on).toBe(false);
    expect(torch.clicks).toBe(2);
  });

  it('swaps in a spare battery, refills the cell and makes a 4 m noise', () => {
    const { torch } = makeTorch();
    torch.toggle();
    torch.update(60);
    expect(torch.battery).toBeCloseTo(40, 6);

    const swap = torch.swap();
    expect(swap.noiseRadius).toBe(4);
    expect(swap.noiseRadius).toBe(CONFIG.torch.swapNoiseRadius);
    expect(torch.battery).toBe(100);
    expect(torch.spares).toBe(1);
    expect(torch.on).toBe(true);

    torch.swap();
    expect(torch.spares).toBe(0);
    expect(torch.swap()).toBeNull();
    expect(torch.battery).toBe(100);
  });
});

describe('the torch and the Manager\'s sight', () => {
  // A Manager on floor 1 looking east down the corridor, player 12 m east of him.
  const waypoints = [new THREE.Vector3(5, 0, 19), new THREE.Vector3(41, 0, 19)];

  function facingPlayerAt(distance) {
    const scene = new THREE.Scene();
    const manager = new Manager(scene, waypoints, FLOOR_1);
    manager.position.set(5, 0, 19);
    manager.facingYaw = Math.PI / 2; // +x
    const player = { position: new THREE.Vector3(5 + distance, 0, 19), hidden: false };
    return { manager, player };
  }

  it('sees 10 m in the dark and 13 m with the torch on', () => {
    expect(CONFIG.manager.sightRange).toBe(10);
    expect(CONFIG.manager.torchSightRange).toBe(13);
    const { manager, player } = facingPlayerAt(12);
    expect(manager.sightRange(false)).toBe(10);
    expect(manager.sightRange(true)).toBe(13);
    expect(manager.canSee(player, false)).toBe(false);
    expect(manager.canSee(player, true)).toBe(true);
  });

  it('does not see past 13 m even with the torch on', () => {
    const { manager, player } = facingPlayerAt(13.5);
    expect(manager.canSee(player, true)).toBe(false);
    expect(manager.canSee(player, false)).toBe(false);
  });

  it('does not see behind himself, torch or not', () => {
    const { manager, player } = facingPlayerAt(-4);
    expect(manager.canSee(player, false)).toBe(false);
    expect(manager.canSee(player, true)).toBe(false);
  });

  it('chases a player it sees 12 m away only while the torch is on', () => {
    const dark = facingPlayerAt(12);
    dark.manager.update(1 / 60, dark.player, new NoiseField(14), { torchOn: false });
    expect(dark.manager.state).toBe('patrol');

    const lit = facingPlayerAt(12);
    lit.manager.update(1 / 60, lit.player, new NoiseField(14), { torchOn: true });
    expect(lit.manager.state).toBe('chase');
  });
});
