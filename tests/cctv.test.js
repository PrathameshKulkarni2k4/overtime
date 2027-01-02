/**
 * Q13 — the ceiling CCTV dome: where it sits, the head turning to face the
 * player, and the LED that reads the Manager's floor (red on yours, amber when
 * he is not). The dome is a tell and nothing else: it never blocks a cell, it
 * is in no interact list and no noise field, and it never touches the Manager.
 *
 * Built in src/world/World.js (buildCctv / updateCctv) from the geometry in
 * src/world/Kit.js (cctvBodyGeometry / cctvHeadGeometry), configured by
 * CONFIG.cctv, and driven by Game.update().
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { World, FLOORS, FLOORS_NIGHT_2 } from '../src/world/World.js';
import { triangleCount } from '../src/world/Kit.js';
import { CONFIG } from '../src/config.js';
import { MATERIAL_NAMES } from '../src/art/palette.js';

const GAME_SRC = readFileSync(new URL('../src/core/Game.js', import.meta.url), 'utf8');
const CCTV = CONFIG.cctv;

/** Night 1's five floors and night 2's five, as { label, entry } rows. */
const EVERY_FLOOR = [
  ...Object.keys(FLOORS).map((key) => ({ label: `night 1 floor ${key}`, entry: FLOORS[key] })),
  ...Object.keys(FLOORS_NIGHT_2).map((key) => ({ label: `night 2 floor ${key}`, entry: FLOORS_NIGHT_2[key] })),
];

/** The World Game builds for a floor. */
function build(entry, scene = new THREE.Scene()) {
  return new World(scene, entry.map, { lift: entry.lift, task: entry.task, hides: entry.hides });
}

/** The cell a map holds, or '#' off the map. */
const at = (map, cx, cz) => map[cz]?.[cx] ?? '#';

/** An angle folded into (-PI, PI]. */
function wrapAngle(angle) {
  const turn = Math.PI * 2;
  return ((((angle + Math.PI) % turn) + turn) % turn) - Math.PI;
}

/** The world-space direction the head's lens points (its local -Z). */
function lensDirection(head, i) {
  const matrix = new THREE.Matrix4();
  head.getMatrixAt(i, matrix);
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  matrix.decompose(position, quaternion, scale);
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);
  return { position, direction };
}

describe('Q13 the ceiling CCTV dome: where the domes sit', () => {
  it('hangs CONFIG.cctv.count domes on every floor, on open cells', () => {
    for (const { label, entry } of EVERY_FLOOR) {
      const world = build(entry);
      const cctv = world.cctv;
      expect(cctv, `${label} has domes`).toBeTruthy();
      expect(cctv.domes.length, `${label} dome count`).toBe(CCTV.count);
      for (const dome of cctv.domes) {
        expect(at(entry.map, dome.cx, dome.cz), `${label} dome at (${dome.cx}, ${dome.cz})`).not.toBe('#');
        // The dome sits at the centre of its cell, in world metres.
        expect(dome.x, `${label} dome x`).toBeCloseTo((dome.cx + 0.5) * CONFIG.cell, 9);
        expect(dome.z, `${label} dome z`).toBeCloseTo((dome.cz + 0.5) * CONFIG.cell, 9);
      }
      const keys = cctv.domes.map((d) => `${d.cx},${d.cz}`);
      expect(new Set(keys).size, `${label} domes are distinct cells`).toBe(keys.length);
      world.dispose();
    }
  });

  it('never hangs a dome on a lamp cell, a doorway or the lift cell', () => {
    for (const { label, entry } of EVERY_FLOOR) {
      const world = build(entry);
      const lamps = new Set(entry.lamps.map((l) => `${l.cx},${l.cz}`));
      const doors = new Set(world.doors().map((d) => `${d.cx},${d.cz}`));
      for (const dome of world.cctv.domes) {
        const key = `${dome.cx},${dome.cz}`;
        expect(lamps.has(key), `${label} dome at ${key} is on a lamp cell`).toBe(false);
        expect(doors.has(key), `${label} dome at ${key} is over a doorway`).toBe(false);
        expect(key, `${label} dome at ${key} is on the lift cell`)
          .not.toBe(`${entry.lift.cx},${entry.lift.cz}`);
      }
      world.dispose();
    }
  });

  it('blocks no cell, and changes nothing about the floor the player walks', () => {
    for (const { label, entry } of EVERY_FLOOR) {
      const on = build(entry);
      const blockedWith = [...on.blocked].sort();
      const propsWith = on.propPlacements.length;
      on.dispose();

      CONFIG.cctv.enabled = false;
      const off = build(entry);
      CONFIG.cctv.enabled = true;
      const blockedWithout = [...off.blocked].sort();
      const propsWithout = off.propPlacements.length;
      off.dispose();

      expect(off.cctv, `${label} no domes when disabled`).toBeNull();
      // The floor the player walks is identical with the domes and without
      // them: a dome adds no blocked cell and moves no prop.
      expect(blockedWith, `${label} blocked cells`).toEqual(blockedWithout);
      expect(propsWith, `${label} prop placements`).toBe(propsWithout);
    }
  });

  it('hangs the dome under the ceiling, inside the room', () => {
    for (const { label, entry } of EVERY_FLOOR) {
      const world = build(entry);
      const top = CONFIG.world.wallHeight;
      const cctv = world.cctv;
      const box = new THREE.Box3();
      cctv.body.computeBoundingBox?.();
      for (const dome of cctv.domes) {
        expect(dome.mountY, `${label} mount plane`).toBeCloseTo(top - CCTV.drop, 9);
        expect(dome.y, `${label} head pivot`).toBeLessThan(dome.mountY);
      }
      // The body hangs below the ceiling and never above it.
      box.setFromObject(cctv.body);
      expect(box.max.y, `${label} body top`).toBeLessThanOrEqual(top + 1e-6);
      expect(box.min.y, `${label} body bottom`).toBeGreaterThan(top - 1);
      world.dispose();
    }
  });

  it('is two instanced meshes a floor — one body, one head — under 200 triangles a dome', () => {
    for (const { label, entry } of EVERY_FLOOR) {
      const world = build(entry);
      const { body, head, domes, triangles } = world.cctv;
      expect(body, `${label} body`).toBeInstanceOf(THREE.InstancedMesh);
      expect(head, `${label} head`).toBeInstanceOf(THREE.InstancedMesh);
      expect(body.count, `${label} body instances`).toBe(domes.length);
      expect(head.count, `${label} head instances`).toBe(domes.length);
      expect(triangles, `${label} triangles a dome`).toBeLessThan(200);
      expect(triangleCount(body.geometry), `${label} body triangles`).toBeGreaterThan(0);
      expect(triangleCount(head.geometry), `${label} head triangles`).toBeGreaterThan(0);

      // Exactly two draw calls for the domes: they are flagged as shell
      // pieces, so the prop tests never count them as prop types.
      const meshes = [];
      world.group.traverse((node) => {
        if (node.isInstancedMesh && node.name.startsWith('cctv-')) meshes.push(node);
      });
      expect(meshes.length, `${label} cctv meshes`).toBe(2);
      expect(body.userData.shell, `${label} body is shell`).toBe(true);
      expect(head.userData.shell, `${label} head is shell`).toBe(true);

      // ...and no material library name, so applyMaterials() leaves the LED's
      // one colour alone.
      expect(MATERIAL_NAMES, `${label} body name is not a library material`).not.toContain(body.name);
      expect(MATERIAL_NAMES, `${label} head name is not a library material`).not.toContain(head.name);
      expect(body.userData.materialName, `${label} body has no material name`).toBeUndefined();
      expect(head.userData.materialName, `${label} head has no material name`).toBeUndefined();
      world.dispose();
    }
  });

  it('keeps every floor inside the 120 draw call and 20k triangle budget', () => {
    for (const { label, entry } of EVERY_FLOOR) {
      const world = build(entry);
      const { drawCalls, triangles } = world.stats();
      expect(drawCalls, `${label} draw calls`).toBeLessThan(120);
      expect(triangles, `${label} triangles`).toBeLessThan(20000);
      world.dispose();
    }
  });
});

describe('Q13 the ceiling CCTV dome: the head turns to face the player', () => {
  it('aims every head at the player, yaw and pitch', () => {
    for (const { label, entry } of EVERY_FLOOR) {
      const world = build(entry);
      const cctv = world.cctv;
      // Somewhere off to one side of the first dome, on the floor.
      const first = cctv.domes[0];
      const player = { x: first.x + 3, y: 0, z: first.z + 4 };
      world.updateCctv(player, true, 10);   // dt large enough to settle

      cctv.domes.forEach((dome, i) => {
        const dx = player.x - dome.x;
        const dz = player.z - dome.z;
        const flat = Math.hypot(dx, dz);
        const dy = player.y + CCTV.lookHeight - dome.y;
        const yaw = Math.max(-CCTV.yawLimit, Math.min(CCTV.yawLimit, Math.atan2(-dx, -dz)));
        const pitch = Math.max(-CCTV.pitchLimit, Math.min(CCTV.pitchLimit, Math.atan2(dy, flat)));
        expect(dome.yaw, `${label} dome ${i} yaw`).toBeCloseTo(yaw, 6);
        expect(dome.pitch, `${label} dome ${i} pitch`).toBeCloseTo(pitch, 6);

        // ...and the matrix the renderer gets points the lens at the player.
        const { position, direction } = lensDirection(cctv.head, i);
        const wanted = new THREE.Vector3(dx, dy, dz).normalize();
        expect(position.x, `${label} dome ${i} head x`).toBeCloseTo(dome.x, 6);
        expect(position.y, `${label} dome ${i} head y`).toBeCloseTo(dome.y, 6);
        expect(position.z, `${label} dome ${i} head z`).toBeCloseTo(dome.z, 6);
        expect(direction.dot(wanted), `${label} dome ${i} lens on the player`).toBeGreaterThan(0.9999);
      });
      world.dispose();
    }
  });

  it('follows the player as they walk, and leaves the body where it is', () => {
    const world = build(FLOORS[1]);
    const cctv = world.cctv;
    const bodyBefore = new THREE.Matrix4();
    const bodyAfter = new THREE.Matrix4();
    cctv.body.getMatrixAt(0, bodyBefore);

    const dome = cctv.domes[0];
    world.updateCctv({ x: dome.x + 4, y: 0, z: dome.z }, true, 10);
    const first = dome.yaw;
    world.updateCctv({ x: dome.x, y: 0, z: dome.z + 4 }, true, 10);
    const second = dome.yaw;

    // An angle is only ever read modulo a full turn: south is PI, and -PI is
    // the same bearing.
    const off = (a, b) => Math.abs(wrapAngle(a - b));
    expect(off(first, Math.atan2(-4, 0)), 'it faced east').toBeLessThan(1e-6);
    expect(off(second, Math.atan2(0, -4)), 'it turned to face south').toBeLessThan(1e-6);
    expect(off(second, first), 'the yaw moved').toBeGreaterThan(0.1);

    cctv.body.getMatrixAt(0, bodyAfter);
    expect(bodyAfter.equals(bodyBefore), 'the body never moves').toBe(true);
    world.dispose();
  });

  it('clamps the pitch so it never swings past straight down', () => {
    const world = build(FLOORS[1]);
    const cctv = world.cctv;
    const dome = cctv.domes[0];
    // The player standing directly under the dome: the bearing is undefined
    // and the pitch wants to be -PI/2, past the clamp.
    world.updateCctv({ x: dome.x, y: 0, z: dome.z }, true, 10);
    expect(dome.pitch, 'pitch clamped').toBeCloseTo(-CCTV.pitchLimit, 6);
    expect(Math.abs(dome.pitch), 'inside the clamp').toBeLessThanOrEqual(CCTV.pitchLimit + 1e-9);
    // Its bearing is held, not snapped to zero.
    world.updateCctv({ x: dome.x + 4, y: 0, z: dome.z }, true, 10);
    const held = dome.yaw;
    world.updateCctv({ x: dome.x, y: 0, z: dome.z }, true, 10);
    expect(dome.yaw, 'the bearing is held under the dome').toBeCloseTo(held, 6);
    world.dispose();
  });

  it('eases onto the player rather than snapping in one frame', () => {
    const world = build(FLOORS[1]);
    const cctv = world.cctv;
    const dome = cctv.domes[0];
    const target = { x: dome.x + 5, y: 0, z: dome.z };
    const wanted = Math.atan2(-5, 0);
    world.updateCctv(target, true, 1 / 60);
    // One 60 Hz frame is part of the way there, not all of it.
    expect(Math.abs(dome.yaw), 'it moved').toBeGreaterThan(0);
    expect(Math.abs(dome.yaw - wanted), 'it has not snapped').toBeGreaterThan(0.01);
    for (let i = 0; i < 120; i++) world.updateCctv(target, true, 1 / 60);
    expect(dome.yaw, 'it settles on the player').toBeCloseTo(wanted, 3);
    world.dispose();
  });
});

describe('Q13 the ceiling CCTV dome: the LED reads the Manager\'s floor', () => {
  it('starts amber and goes red only while the Manager is on your floor', () => {
    const world = build(FLOORS[1]);
    const cctv = world.cctv;
    expect(cctv.led, 'starts amber').toBe('amber');
    expect(cctv.material.color.getHex(), 'amber colour').toBe(CCTV.ledAmber);

    const player = { x: 2, y: 0, z: 2 };

    let state = world.updateCctv(player, true, 1 / 60);     // manager.floor === floorNumber
    expect(state.led, 'red while he is on this floor').toBe('red');
    expect(cctv.led).toBe('red');
    expect(cctv.material.color.getHex(), 'red colour').toBe(CCTV.ledRed);
    expect(state.managerHere).toBe(true);

    state = world.updateCctv(player, false, 1 / 60);        // he is on another floor
    expect(state.led, 'amber while he is not').toBe('amber');
    expect(cctv.material.color.getHex(), 'amber colour').toBe(CCTV.ledAmber);
    expect(state.managerHere).toBe(false);

    // ...and back again: the tell follows him, both ways, every frame.
    state = world.updateCctv(player, true, 1 / 60);
    expect(state.led).toBe('red');
    state = world.updateCctv(player, true, 1 / 60);
    expect(state.led).toBe('red');
    state = world.updateCctv(player, false, 1 / 60);
    expect(state.led).toBe('amber');
    world.dispose();
  });

  it('keeps the LED colour off the lens and off the body', () => {
    const world = build(FLOORS[1]);
    const cctv = world.cctv;
    // The head is vertex-coloured: the lens is painted near-black, the LED
    // white, so the one state colour shows on the LED alone.
    const colour = cctv.head.geometry.getAttribute('color');
    expect(colour, 'the head carries vertex colours').toBeTruthy();
    expect(colour.count, 'one colour per vertex')
      .toBe(cctv.head.geometry.getAttribute('position').count);
    let white = 0;
    let dark = 0;
    for (let i = 0; i < colour.count; i++) {
      const r = colour.getX(i);
      const g = colour.getY(i);
      const b = colour.getZ(i);
      if (r > 0.99 && g > 0.99 && b > 0.99) white += 1;
      if (r < 0.2 && g < 0.2 && b < 0.2) dark += 1;
    }
    expect(white, 'the LED is white').toBeGreaterThan(0);
    expect(dark, 'the lens is dark').toBeGreaterThan(white);
    expect(white + dark, 'nothing else is painted').toBe(colour.count);
    // The body is its own material and never takes the state colour.
    expect(cctv.body.material.color.getHex(), 'body colour')
      .toBe(CCTV.bodyColor);
    world.dispose();
  });

  it('is a tell only: no collision, no noise, no Manager', () => {
    const world = build(FLOORS[1]);
    const cctv = world.cctv;
    // Nothing in the dome reads or writes the Manager: the state is handed in.
    expect(world.updateCctv.length, 'updateCctv takes the player, the state and dt')
      .toBeLessThanOrEqual(3);
    expect(world.manager, 'the world holds no Manager').toBeUndefined();
    // Not an interactable, not a hide spot, not a noise source.
    expect(world.hideSpots.length, 'no dome is a hiding spot')
      .toBe(FLOORS[1].hides.length);
    // The domes carry no contact shadow and cast none.
    cctv.body.traverse((node) => {
      expect(node.castShadow, 'the body casts no shadow').toBeFalsy();
      expect(node.receiveShadow, 'the body receives no shadow').toBeFalsy();
    });
    expect(cctv.head.castShadow, 'the head casts no shadow').toBeFalsy();
    world.dispose();
  });

  it('is driven by Game from the state the HUD already shows', () => {
    // The one line that turns the tell: manager.floor against floorNumber.
    expect(GAME_SRC).toMatch(
      /this\.world\.updateCctv\(this\.player\.position,\s*this\.manager\.floor === this\.floorNumber,\s*dt\)/,
    );
    // The dome never catches anything: it calls nothing on the Manager.
    expect(GAME_SRC).not.toMatch(/updateCctv[\s\S]{0,200}manager\.(check|catch|update|setRoute)/);
  });
});
