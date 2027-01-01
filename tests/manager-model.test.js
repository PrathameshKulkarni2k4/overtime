import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Manager } from '../src/entities/Manager.js';
import {
  ManagerModel,
  createManagerModel,
  countTriangles,
  MANAGER_JOINTS,
  WALK_CYCLE_METRES,
} from '../src/entities/ManagerModel.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

const waypoints = [new THREE.Vector3(5, 0, 19), new THREE.Vector3(41, 0, 19)];

function makeManager() {
  return new Manager(new THREE.Scene(), waypoints, FLOOR_1);
}

function box(model) {
  model.group.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(model.group);
}

describe('ManagerModel — the body', () => {
  it('is a Group holding the named parts', () => {
    const model = createManagerModel();
    expect(model).toBeInstanceOf(ManagerModel);
    expect(model.group).toBeInstanceOf(THREE.Group);

    const names = new Set();
    model.group.traverse((node) => names.add(node.name));
    for (const part of [
      'manager-model',
      'manager-torso',
      'manager-head',
      'manager-arm-L',
      'manager-arm-R',
      'manager-elbow-L',
      'manager-elbow-R',
      'manager-leg-L',
      'manager-leg-R',
      'manager-knee-L',
      'manager-knee-R',
    ]) {
      expect(names.has(part), `missing part ${part}`).toBe(true);
    }

    // Every joint the walk drives is there.
    for (const key of ['torso', 'head', 'armL', 'armR', 'elbowL', 'elbowR', 'legL', 'legR', 'kneeL', 'kneeR']) {
      expect(model.parts[key], `missing joint ${key}`).toBeInstanceOf(THREE.Object3D);
    }
  });

  it('is built from meshes, not one capsule', () => {
    const model = createManagerModel();
    const meshes = [];
    model.group.traverse((node) => { if (node.isMesh) meshes.push(node); });
    expect(meshes.length).toBeGreaterThanOrEqual(8);
    // Nothing is a CapsuleGeometry any more.
    for (const mesh of meshes) expect(mesh.geometry.type).not.toBe('CapsuleGeometry');
  });

  it('stays inside the triangle budget and the material budget', () => {
    const model = createManagerModel();
    const triangles = countTriangles(model.group);
    expect(triangles).toBe(model.triangles);
    expect(triangles).toBeGreaterThan(200);
    expect(triangles).toBeLessThan(2500);

    const materials = new Set();
    model.group.traverse((node) => { if (node.isMesh) materials.add(node.material.uuid); });
    expect(materials.size).toBeLessThanOrEqual(2);
  });

  it('is about 1.8 m tall with his feet on the floor', () => {
    const model = createManagerModel();
    const bounds = box(model);
    expect(bounds.min.y).toBeCloseTo(0, 3);
    expect(bounds.max.y).toBeGreaterThan(1.7);
    expect(bounds.max.y).toBeLessThan(1.9);
    expect(bounds.max.y).toBeCloseTo(MANAGER_JOINTS.height, 1);
    // His head is above his shoulders and his feet are under them.
    expect(bounds.min.x).toBeLessThan(0);
    expect(bounds.max.x).toBeGreaterThan(0);
  });

  it('carries vertex colours and one small emissive detail (the shirt), no glowing eyes', () => {
    const model = createManagerModel();
    const emissiveMaterials = new Set();
    model.group.traverse((node) => {
      if (!node.isMesh) return;
      expect(node.geometry.attributes.color).toBeTruthy();
      expect(node.material.vertexColors).toBe(true);
      if (node.material.emissive && node.material.emissive.getHex() !== 0) emissiveMaterials.add(node.material.uuid);
    });
    // One material carries the emissive, and it is the shirt.
    expect(emissiveMaterials.size).toBe(1);
    expect([...emissiveMaterials][0]).toBe(model.materials.shirt.uuid);
    // The emissive is a pale, near-neutral grey — the old red capsule glow is
    // gone — and it is dim.
    const shirt = model.materials.shirt;
    expect(shirt.emissiveIntensity).toBeLessThanOrEqual(0.5);
    expect(shirt.emissive.r).toBeGreaterThan(0.1);
    expect(Math.abs(shirt.emissive.r - shirt.emissive.b)).toBeLessThan(0.15);
    // The suit material is not emissive at all.
    expect(model.materials.suit.emissive.getHex()).toBe(0);
  });
});

describe('ManagerModel — the walk', () => {
  it('advances the phase with the distance walked', () => {
    const model = createManagerModel();
    const dt = 1 / 60;
    const speed = 1.5;
    for (let i = 0; i < 60; i++) model.update(dt, true, speed);
    const expected = (speed * 1) / WALK_CYCLE_METRES * Math.PI * 2;
    expect(model.distance).toBeCloseTo(speed, 5);
    // One second at 1.5 m/s is 1.5 m of stride: wrapped into one cycle.
    expect(model.phase).toBeCloseTo(expected % (Math.PI * 2), 3);
    expect(model.phase).toBeGreaterThan(0);
  });

  it('does not slide: the same distance gives the same phase at any speed', () => {
    const slow = createManagerModel();
    const fast = createManagerModel();
    // 1.5 m walked, once over 2 s at 0.75 m/s and once over 0.5 s at 3 m/s.
    for (let i = 0; i < 120; i++) slow.update(1 / 60, true, 0.75);
    for (let i = 0; i < 30; i++) fast.update(1 / 60, true, 3);
    expect(slow.distance).toBeCloseTo(1.5, 5);
    expect(fast.distance).toBeCloseTo(1.5, 5);
    expect(slow.phase).toBeCloseTo(fast.phase, 5);
  });

  it('freezes the phase when he is not moving', () => {
    const model = createManagerModel();
    for (let i = 0; i < 20; i++) model.update(1 / 60, true, 1.5);
    const phase = model.phase;
    const distance = model.distance;
    for (let i = 0; i < 60; i++) model.update(1 / 60, false, 1.5);
    expect(model.phase).toBe(phase);
    expect(model.distance).toBe(distance);
  });

  it('freezes when moving is true but dt is zero', () => {
    const model = createManagerModel();
    model.update(1 / 60, true, 1.5);
    const phase = model.phase;
    model.update(0, true, 1.5);
    expect(model.phase).toBe(phase);
  });

  it('swings the legs and arms, and settles to a stand when he stops', () => {
    const model = createManagerModel();
    const dt = 1 / 60;
    for (let i = 0; i < 40; i++) model.update(dt, true, 1.5);
    expect(Math.abs(model.parts.legL.rotation.x)).toBeGreaterThan(0.1);
    expect(Math.abs(model.parts.armL.rotation.x)).toBeGreaterThan(0.05);
    // Left leg and left arm swing opposite ways.
    expect(Math.sign(model.parts.legL.rotation.x)).toBe(-Math.sign(model.parts.armL.rotation.x));
    // The two legs are out of phase with each other.
    expect(Math.sign(model.parts.legL.rotation.x)).toBe(-Math.sign(model.parts.legR.rotation.x));

    // Stopped: the swing eases out to a stand.
    for (let i = 0; i < 240; i++) model.update(dt, false, 0);
    expect(model.amp).toBe(0);
    expect(model.parts.legL.rotation.x).toBeCloseTo(0, 5);
    expect(model.parts.armL.rotation.x).toBeCloseTo(0, 5);
    expect(model.parts.kneeL.rotation.x).toBeCloseTo(0, 5);
    expect(model.parts.torso.position.y).toBeCloseTo(MANAGER_JOINTS.waist, 5);
  });

  it('bobs the torso and keeps his feet on the floor', () => {
    const model = createManagerModel();
    const dt = 1 / 60;
    let lowest = Infinity;
    let highest = -Infinity;
    for (let i = 0; i < 60; i++) {
      model.update(dt, true, 1.5);
      const y = model.parts.torso.position.y;
      lowest = Math.min(lowest, y);
      highest = Math.max(highest, y);
    }
    // A couple of centimetres of bob, and the root itself never leaves the floor.
    expect(highest - lowest).toBeGreaterThan(0.005);
    expect(highest - lowest).toBeLessThan(0.06);
    expect(model.group.position.y).toBe(0);
  });
});

describe('Manager — the model on the Manager', () => {
  it('holds the model group as manager.mesh, standing on the floor', () => {
    const manager = makeManager();
    expect(manager.mesh).toBeInstanceOf(THREE.Group);
    expect(manager.mesh).toBe(manager.model.group);
    expect(manager.mesh.position.y).toBe(0);
    // The root of the body is the floor between his feet.
    expect(manager.mesh.parent).toBeInstanceOf(THREE.Scene);
  });

  it('walks him: the phase advances on a frame he moved', () => {
    const manager = makeManager();
    const player = { position: new THREE.Vector3(41, 0, 3) };
    const noise = new NoiseField(10);
    // The first frame turns him towards the next waypoint; the second walks.
    manager.update(1 / 60, player, noise);
    manager.update(1 / 60, player, noise);
    expect(manager.moving).toBe(true);
    const phase = manager.model.phase;
    for (let i = 0; i < 30; i++) manager.update(1 / 60, player, noise);
    expect(manager.model.phase).not.toBe(phase);
    expect(manager.model.distance).toBeGreaterThan(0.1);
  });

  it('freezes the walk while he stands still in grace', () => {
    const manager = makeManager();
    const player = { position: new THREE.Vector3(41, 0, 3) };
    const noise = new NoiseField(10);
    for (let i = 0; i < 10; i++) manager.update(1 / 60, player, noise);
    const phase = manager.model.phase;
    manager.startGrace(2);
    for (let i = 0; i < 30; i++) manager.update(1 / 60, player, noise);
    expect(manager.moving).toBe(false);
    expect(manager.model.phase).toBe(phase);
  });

  it('hides the whole body when he is absent, and shows it again when he is back', () => {
    const manager = makeManager();
    const player = { position: new THREE.Vector3(41, 0, 3) };
    const noise = new NoiseField(10);

    manager.update(1 / 60, player, noise, { floor: 3, playerFloor: 1 });
    expect(manager.absent).toBe(true);
    expect(manager.mesh.visible).toBe(false);

    manager.update(1 / 60, player, noise, { floor: 1, playerFloor: 1 });
    expect(manager.absent).toBe(false);
    expect(manager.mesh.visible).toBe(true);
    expect(manager.mesh.position.y).toBe(0);
  });

  it('keeps him on the floor as he moves', () => {
    const manager = makeManager();
    const player = { position: new THREE.Vector3(41, 0, 3) };
    const noise = new NoiseField(10);
    for (let i = 0; i < 60; i++) {
      manager.update(1 / 60, player, noise);
      expect(manager.mesh.position.y).toBe(0);
      expect(manager.mesh.position.x).toBeCloseTo(manager.position.x, 5);
      expect(manager.mesh.position.z).toBeCloseTo(manager.position.z, 5);
    }
  });
});
