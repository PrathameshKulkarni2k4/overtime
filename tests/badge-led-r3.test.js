import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import { CONFIG } from '../src/config.js';
import { World, FLOORS, FLOORS_NIGHT_2 } from '../src/world/World.js';
import { badgeReaderGeometry, badgeReaderLedGeometry } from '../src/world/Kit.js';
import {
  BADGE_LED_DEFAULTS,
  badgeLedIntensity,
  createBadgeLedState,
  stepBadgeLed,
} from '../src/world/BadgeReader.js';

/**
 * R3 — the badge reader's pilot light.
 *
 * Q17 hung the reader and gave it a beep of its own (`badge_beep`, its voice,
 * `sub.badge_beep`, played positionally from Game). What Q17 could not do was
 * light the reader: the LED was a box merged into the plate's single geometry,
 * so there was nothing that could be lit on its own. R3 pulls the LED out into
 * a mesh and an emissive material of its own and blinks it on the beep.
 *
 * Two halves, tested the way the rest of the reader is: the rule is pure
 * (src/world/BadgeReader.js, no World, no scene, no browser) and the wiring is
 * checked on a real World built in node.
 */

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const worldSrc = readFileSync(root('../src/world/World.js'), 'utf8');
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');

const FLOORS_ALL = [
  ...[1, 2, 3, 4, 5].map((n) => ({ label: 'night 1', n, entry: FLOORS[n] })),
  ...[1, 2, 3, 4, 5].map((n) => ({ label: 'night 2', n, entry: FLOORS_NIGHT_2[n] })),
];

function build(entry, scene = new THREE.Scene()) {
  return new World(scene, entry.map, {
    lift: entry.lift,
    task: entry.task,
    hides: entry.hides,
    dressing: entry.dressing,
  });
}

const triCount = (geometry) => (geometry.index
  ? geometry.index.count / 3
  : geometry.getAttribute('position').count / 3);

/* ---------------------------------------------------- 1. the pilot-light rule */

describe('R3 the pilot light rule (src/world/BadgeReader.js)', () => {
  it('rests dark: with no beep it never lights, however long it is stepped', () => {
    const state = createBadgeLedState();
    for (let i = 0; i < 600; i += 1) expect(stepBadgeLed(state, false, 1 / 60)).toBe(0);
    expect(state.glow).toBe(0);
  });

  it('is lit on the beep frame and held at full for holdSeconds', () => {
    const state = createBadgeLedState();
    const cfg = { holdSeconds: 0.12, fadeSeconds: 0.22 };
    expect(stepBadgeLed(state, true, 1 / 60, cfg)).toBe(1);
    // 0.1 s of frames still inside the hold: the light is at full
    let t = 0;
    while (t + 1 / 60 <= 0.1) {
      t += 1 / 60;
      expect(stepBadgeLed(state, false, 1 / 60, cfg)).toBe(1);
    }
  });

  it('fades linearly back to dark over fadeSeconds, then stays dark', () => {
    const state = createBadgeLedState();
    const cfg = { holdSeconds: 0.1, fadeSeconds: 0.2 };
    stepBadgeLed(state, true, 0.016, cfg);
    // run out the hold
    for (let i = 0; i < 6; i += 1) stepBadgeLed(state, false, 0.016, cfg);
    // then it falls, frame by frame, and never rises
    let last = stepBadgeLed(state, false, 0.016, cfg);
    for (let i = 0; i < 20; i += 1) {
      const glow = stepBadgeLed(state, false, 0.016, cfg);
      expect(glow).toBeLessThanOrEqual(last);
      expect(glow).toBeGreaterThanOrEqual(0);
      last = glow;
    }
    expect(last).toBe(0);
    expect(stepBadgeLed(state, false, 0.016, cfg)).toBe(0);
  });

  it('is half-lit halfway through the fade: the fade is linear, not a step', () => {
    const state = createBadgeLedState();
    const cfg = { holdSeconds: 0.1, fadeSeconds: 0.2 };
    // beep, then burn the hold and exactly half the fade in one frame
    stepBadgeLed(state, true, 0, cfg);
    expect(stepBadgeLed(state, false, 0.2, cfg)).toBeCloseTo(0.5, 6);
    expect(stepBadgeLed(state, false, 0.1, cfg)).toBeCloseTo(0, 6);
  });

  it('a second beep restarts the blink from full, even mid-fade', () => {
    const state = createBadgeLedState();
    const cfg = { holdSeconds: 0.1, fadeSeconds: 0.2 };
    stepBadgeLed(state, true, 0.016, cfg);
    for (let i = 0; i < 8; i += 1) stepBadgeLed(state, false, 0.016, cfg);
    expect(state.glow).toBeLessThan(1);
    expect(stepBadgeLed(state, true, 0.016, cfg)).toBe(1);
  });

  it('ignores a bad dt rather than blinking on its own', () => {
    const state = createBadgeLedState();
    stepBadgeLed(state, true, 0.016);
    for (const dt of [0, -1, NaN, undefined, Infinity]) {
      expect(Number.isFinite(stepBadgeLed(state, false, dt))).toBe(true);
    }
    // ...and a light that is already dark stays dark under a bad dt
    const dark = createBadgeLedState();
    expect(stepBadgeLed(dark, false, NaN)).toBe(0);
    expect(stepBadgeLed(dark, false, -1)).toBe(0);
  });

  it('maps a glow to an emissive intensity: dim at rest, full on the beep', () => {
    expect(badgeLedIntensity(0)).toBe(BADGE_LED_DEFAULTS.dimIntensity);
    expect(badgeLedIntensity(1)).toBe(BADGE_LED_DEFAULTS.onIntensity);
    expect(badgeLedIntensity(0.5)).toBeGreaterThan(BADGE_LED_DEFAULTS.dimIntensity);
    expect(badgeLedIntensity(0.5)).toBeLessThan(BADGE_LED_DEFAULTS.onIntensity);
    // it never goes below dim (a dead LED) or above full, whatever it is handed
    expect(badgeLedIntensity(-4)).toBe(BADGE_LED_DEFAULTS.dimIntensity);
    expect(badgeLedIntensity(4)).toBe(BADGE_LED_DEFAULTS.onIntensity);
    expect(badgeLedIntensity(NaN)).toBe(BADGE_LED_DEFAULTS.dimIntensity);
  });

  it('is back at rest long before the reader could read him again', () => {
    // one beep, one blink: hold + fade is inside the beep's own cooldown
    expect(BADGE_LED_DEFAULTS.holdSeconds + BADGE_LED_DEFAULTS.fadeSeconds)
      .toBeLessThan(CONFIG.paperwork.badge.cooldownSeconds);
    expect(BADGE_LED_DEFAULTS.holdSeconds).toBeGreaterThan(0);
    expect(BADGE_LED_DEFAULTS.fadeSeconds).toBeGreaterThan(0);
    expect(BADGE_LED_DEFAULTS.onIntensity).toBeGreaterThan(BADGE_LED_DEFAULTS.dimIntensity);
  });
});

/* ------------------------------------------------- 2. the LED's own geometry */

describe('R3 the pilot light is its own part of the reader', () => {
  it('is one box, 12 triangles, and it is no longer merged into the plate', () => {
    const led = badgeReaderLedGeometry(CONFIG.paperwork.badge);
    expect(triCount(led)).toBe(12);
    expect(triCount(badgeReaderGeometry(CONFIG.paperwork.badge))).toBe(36);
    // the plate carries no LED-coloured vertices any more: the one thing that
    // had to be lit on its own is not painted into it. Two colours are left in
    // it — the body and the read face — where Q17 had three.
    const plate = badgeReaderGeometry(CONFIG.paperwork.badge);
    const color = plate.getAttribute('color');
    expect(color).toBeTruthy();
    const distinct = new Set();
    for (let i = 0; i < color.count; i += 1) {
      distinct.add(`${color.getX(i).toFixed(4)},${color.getY(i).toFixed(4)},${color.getZ(i).toFixed(4)}`);
    }
    expect(distinct.size).toBe(2);
  });

  it('sits low on the plate and proud of its face, inside the plate\'s own size', () => {
    const cfg = CONFIG.paperwork.badge;
    const led = badgeReaderLedGeometry(cfg);
    led.computeBoundingBox();
    const centre = new THREE.Vector3();
    led.boundingBox.getCenter(centre);
    const size = new THREE.Vector3();
    led.boundingBox.getSize(size);
    // low on the plate, on the room side of it
    expect(centre.y).toBeLessThan(0);
    expect(centre.z).toBeGreaterThan(cfg.depth / 2);
    // small: a pilot light, not a lamp
    expect(size.x).toBeLessThan(cfg.width * 0.3);
    expect(size.y).toBeLessThan(cfg.height * 0.3);
    // and it hangs inside the plate's footprint
    expect(Math.abs(centre.x)).toBeLessThan(cfg.width / 2);
    expect(Math.abs(centre.y)).toBeLessThan(cfg.height / 2);
  });
});

/* ------------------------------------------------------ 3. the wiring in World */

describe('R3 the reader\'s pilot light in the World', () => {
  it('is a mesh and a material of its own, parented to the plate, on every floor', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const reader = world.badgeReader;
      expect(reader.led, `${label} floor ${n} led mesh`).toBeInstanceOf(THREE.Mesh);
      expect(reader.led.name, `${label} floor ${n} led name`).toBe('badge-reader-led');
      expect(reader.led.geometry, `${label} floor ${n} led geometry`)
        .not.toBe(reader.mesh.geometry);
      // its own material, not the plate's: that is the whole point of R3
      expect(reader.led.material, `${label} floor ${n} led material`)
        .not.toBe(reader.mesh.material);
      expect(reader.ledMaterial, `${label} floor ${n} led material ref`).toBe(reader.led.material);
      // it rides on the plate's own transform, so it cannot drift off it
      expect(reader.led.parent, `${label} floor ${n} led parent`).toBe(reader.mesh);
      expect(reader.led.position.length(), `${label} floor ${n} led offset`).toBe(0);
      expect(reader.led.userData.shell, `${label} floor ${n} led is layout dressing`).toBe(true);
      world.dispose();
    }
  });

  it('is an emissive material in the reader\'s own LED colour, resting dim', () => {
    const cfg = CONFIG.paperwork.badge;
    const world = build(FLOORS[1]);
    const material = world.badgeReader.ledMaterial;
    expect(material.emissive).toBeInstanceOf(THREE.Color);
    expect(material.emissive.getHex()).toBe(cfg.ledColor);
    expect(material.color.getHex()).toBe(cfg.ledColor);
    expect(material.emissiveIntensity).toBeCloseTo(BADGE_LED_DEFAULTS.dimIntensity, 6);
    // it is a material, not a light: the reader still lights nothing
    let lights = 0;
    world.group.traverse((node) => { if (node.isLight) lights += 1; });
    expect(lights).toBe(0);
    world.dispose();
  });

  it('lights on the frame the reader beeps, then falls back to dim', () => {
    const world = build(FLOORS[1]);
    const reader = world.badgeReader;
    const material = reader.ledMaterial;
    const dim = BADGE_LED_DEFAULTS.dimIntensity;
    const on = BADGE_LED_DEFAULTS.onIntensity;

    // he walks up from far off: nothing on the frames before he is inside
    expect(world.updateBadgeReader({ x: reader.x + 20, z: reader.z + 20 }, 1 / 60).beeped).toBe(false);
    expect(material.emissiveIntensity).toBeCloseTo(dim, 6);

    // the beep frame: the light is at full, and it is on the same frame as the beep
    const beep = world.updateBadgeReader({ x: reader.x + 0.3, z: reader.z }, 1 / 60);
    expect(beep.beeped).toBe(true);
    expect(beep.ledGlow).toBe(1);
    expect(material.emissiveIntensity).toBeCloseTo(on, 6);

    // ten seconds standing beside it: one blink, then dark again — the light
    // does not stay on while he is there
    const at = { x: reader.x + 0.3, z: reader.z };
    let glows = 0;
    for (let i = 0; i < 600; i += 1) {
      const frame = world.updateBadgeReader(at, 1 / 60);
      if (frame.ledGlow > 0) glows += 1;
      expect(frame.beeped).toBe(false);
    }
    expect(glows, 'frames the light is lit over ten seconds').toBeLessThan(30);
    expect(material.emissiveIntensity).toBeCloseTo(dim, 6);
    world.dispose();
  });

  it('goes dark with no beep at all: the light is the beep\'s, not the cooldown\'s', () => {
    const world = build(FLOORS[1]);
    const reader = world.badgeReader;
    const material = reader.ledMaterial;
    const inside = { x: reader.x + 0.3, z: reader.z };
    const outside = { x: reader.x + 30, z: reader.z + 30 };

    // he arrives: the beep lights it
    world.updateBadgeReader(inside, 0.1);
    expect(material.emissiveIntensity).toBeGreaterThan(BADGE_LED_DEFAULTS.dimIntensity);
    // he leaves and the blink runs out (1.5 s of frames: the light is back at
    // rest, but the 3 s cooldown has not), then he walks straight back in
    world.updateBadgeReader(outside, 0.05);
    for (let i = 0; i < 30; i += 1) world.updateBadgeReader(outside, 0.05);
    expect(material.emissiveIntensity).toBeCloseTo(BADGE_LED_DEFAULTS.dimIntensity, 6);
    const back = world.updateBadgeReader(inside, 0.05);
    expect(back.beeped).toBe(false);   // the cooldown still holds it
    expect(back.ledGlow).toBe(0);      // ...and no beep, so no blink
    expect(material.emissiveIntensity).toBeCloseTo(BADGE_LED_DEFAULTS.dimIntensity, 6);
    world.dispose();
  });

  it('runs its fade off the floor too: it does not stay lit when he leaves', () => {
    const world = build(FLOORS[1]);
    const reader = world.badgeReader;
    world.updateBadgeReader({ x: reader.x + 0.3, z: reader.z }, 1 / 60);
    expect(reader.ledMaterial.emissiveIntensity).toBeCloseTo(BADGE_LED_DEFAULTS.onIntensity, 6);
    for (let i = 0; i < 60; i += 1) world.updateBadgeReader(null, 1 / 60);
    expect(reader.ledMaterial.emissiveIntensity).toBeCloseTo(BADGE_LED_DEFAULTS.dimIntensity, 6);
    world.dispose();
  });

  it('is driven from World.updateBadgeReader, on the beep, and costs one mesh', () => {
    // the wiring is in World, not in Game: Game already plays the beep and
    // passes dt, and the light hangs off the same frame's `beeped`
    expect(worldSrc).toContain('stepBadgeLed(');
    expect(worldSrc).toContain('badgeLedIntensity(');
    expect(worldSrc).toContain('badgeReaderLedGeometry(');
    expect(worldSrc).toContain('emissiveIntensity');
    expect(gameSrc).toContain("this.sound.play('badge_beep', { position: badge.position })");

    // one LED mesh a floor, whatever the floor
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      let leds = 0;
      world.group.traverse((node) => { if (node.name === 'badge-reader-led') leds += 1; });
      expect(leds, `${label} floor ${n} led meshes`).toBe(1);
      world.dispose();
    }
  });

  it('changes nothing else about the reader: same beep, same cooldown, same place', () => {
    // the LED is the only thing R3 adds: the reader is still one plate mesh,
    // one LED mesh and two materials, and the beep rule is untouched
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const reader = world.badgeReader;
      const meshes = [];
      reader.mesh.traverse((node) => { if (node.isMesh) meshes.push(node); });
      expect(meshes.length, `${label} floor ${n} reader meshes`).toBe(2);
      const materials = new Set(meshes.map((m) => m.material));
      expect(materials.size, `${label} floor ${n} reader materials`).toBe(2);
      expect(reader.radius).toBe(CONFIG.paperwork.badge.radius);
      expect(reader.cooldownSeconds).toBe(CONFIG.paperwork.badge.cooldownSeconds);
      expect(reader.y).toBe(CONFIG.paperwork.badge.hangHeight);
      world.dispose();
    }
  });
});
