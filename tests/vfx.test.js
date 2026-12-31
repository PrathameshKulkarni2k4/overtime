import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const VFX_DIR = fileURLToPath(new URL('../src/vfx/', import.meta.url));

/** A fresh scene, a camera and an effects layer on it. */
async function makeEffects(config = { cell: 2 }) {
  const { Effects } = await import('../src/vfx/index.js');
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x05070a, 0.035);
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 200);
  camera.position.set(1, 1.6, 2);
  const effects = Effects.create(scene, config);
  return { scene, camera, effects };
}

/** The three lamps floor 1's meta carries, in cells. */
const LAMPS = [{ cx: 4, cz: 3 }, { cx: 13, cz: 8 }, { cx: 7, cz: 13 }];

describe('src/vfx — the effects layer loads in node', () => {
  it('imports without a browser, a canvas or a WebGL context', async () => {
    const mod = await import('../src/vfx/index.js');
    expect(typeof mod.Effects).toBe('function');
    expect(typeof mod.Effects.create).toBe('function');
    expect(typeof mod.createEffects).toBe('function');
    expect(Array.isArray(mod.EFFECT_LIST)).toBe(true);
    expect(typeof mod.fogDensity).toBe('function');
    expect(mod.VFX_DEFAULTS).toBeTypeOf('object');
  });

  it('the Effects object has the six methods the wiring calls', async () => {
    const { effects } = await makeEffects();
    for (const name of ['create', 'attachFloor', 'update', 'trigger', 'setEnabled', 'dispose']) {
      expect(typeof effects[name], name).toBe('function');
    }
    effects.dispose();
  });

  it('creates and disposes a scene with no fog and no camera', async () => {
    const { Effects } = await import('../src/vfx/index.js');
    const scene = new THREE.Scene();
    const effects = Effects.create(scene);
    effects.attachFloor({ lamps: LAMPS });
    expect(() => effects.update(1 / 60, {})).not.toThrow();
    expect(() => effects.dispose()).not.toThrow();
    expect(scene.children.length).toBe(0);
  });
});

describe('the effect list', () => {
  it('carries all eleven effects', async () => {
    const { EFFECT_LIST } = await import('../src/vfx/effects.js');
    expect(EFFECT_LIST).toHaveLength(11);
    expect(EFFECT_LIST.map((e) => e.name)).toEqual([
      'lampFlicker',
      'lightShaft',
      'dustMotes',
      'torchBeam',
      'fog',
      'caughtCut',
      'respawnFade',
      'noiseRipple',
      'paperPickup',
      'liftDoors',
      'rearrange',
    ]);
  });

  it('gives every effect a game event as its trigger, a config key and a draw-call cost', async () => {
    const { EFFECT_LIST } = await import('../src/vfx/effects.js');
    const names = new Set();
    for (const effect of EFFECT_LIST) {
      expect(typeof effect.event, effect.name).toBe('string');
      expect(effect.event.length, effect.name).toBeGreaterThan(0);
      expect(typeof effect.configKey, effect.name).toBe('string');
      expect(effect.configKey, effect.name).toMatch(/^vfx\./);
      expect(typeof effect.drawCalls, effect.name).toBe('number');
      expect(effect.drawCalls, effect.name).toBeGreaterThanOrEqual(0);
      names.add(effect.name);
    }
    expect(names.size).toBe(11); // no duplicate names
  });

  it('every effect has a trigger that fires, and an unknown name does not', async () => {
    const { effects } = await makeEffects();
    effects.attachFloor({ number: 1, lamps: LAMPS });
    const { EFFECT_LIST } = await import('../src/vfx/effects.js');
    for (const effect of EFFECT_LIST) {
      expect(effects.trigger(effect.name, { x: 1, z: 1, radius: 4 }), effect.name).toBe(true);
    }
    expect(effects.trigger('nope')).toBe(false);
    expect(effects.trigger('')).toBe(false);
    effects.dispose();
  });

  it('stays inside the draw-call budget: 3 per room', async () => {
    const { EFFECT_LIST } = await import('../src/vfx/effects.js');
    const perRoom = EFFECT_LIST.filter((e) => e.event === 'floor');
    const roomCost = perRoom.reduce((sum, e) => sum + e.drawCalls, 0);
    const torch = EFFECT_LIST.find((e) => e.name === 'torchBeam').drawCalls;
    expect(roomCost + torch).toBeLessThanOrEqual(3);
  });
});

describe('the effects layer draws no timer of its own', () => {
  it('has no setInterval or setTimeout in src/vfx', () => {
    const files = readdirSync(VFX_DIR).filter((f) => f.endsWith('.js'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(VFX_DIR + file, 'utf8');
      expect(source, file).not.toMatch(/setInterval\s*\(/);
      expect(source, file).not.toMatch(/setTimeout\s*\(/);
      expect(source, file).not.toMatch(/requestAnimationFrame\s*\(/);
    }
  });
});

describe('attachFloor — the room effects', () => {
  it('puts 200 dust motes in a room, and one Points draw call for them', async () => {
    const { effects } = await makeEffects();
    const room = effects.attachFloor({ number: 1, lamps: LAMPS });
    expect(room.dust.count).toBe(200);
    expect(room.dust.object.geometry.attributes.position.count).toBe(200);
    expect(room.dust.object).toBeInstanceOf(THREE.Points);
    effects.dispose();
  });

  it('is 200 motes per room whatever the lamp count', async () => {
    const { effects } = await makeEffects();
    const one = effects.attachFloor({ number: 1, lamps: [LAMPS[0]] });
    expect(one.dust.count).toBe(200);
    const three = effects.attachFloor({ number: 2, lamps: LAMPS });
    expect(three.dust.count).toBe(200);
    effects.dispose();
  });

  it('merges every light shaft cone into one mesh: one draw call for the room', async () => {
    const { effects } = await makeEffects();
    const room = effects.attachFloor({ number: 1, lamps: LAMPS });
    expect(room.shafts).not.toBeNull();
    expect(room.shafts.object).toBeInstanceOf(THREE.Mesh);
    // Exactly two objects in the room group: the shafts and the dust.
    expect(room.group.children).toHaveLength(2);
    // Three cones' worth of vertices in the one geometry.
    // An open cone is (segments + 1) vertices per ring, two rings.
    const perCone = (effects.cfg.lightShaft.segments + 1) * 2;
    expect(room.shafts.object.geometry.attributes.position.count).toBe(perCone * 3);
    effects.dispose();
  });

  it('accepts lamps as cells or as world metres', async () => {
    const { effects } = await makeEffects();
    const room = effects.attachFloor({
      number: 1,
      lamps: [{ cx: 0, cz: 0 }, { x: 10, z: 10 }],
    });
    expect(room.lamps[0]).toMatchObject({ x: 1, z: 1 });
    expect(room.lamps[1]).toMatchObject({ x: 10, z: 10 });
    effects.dispose();
  });

  it('replaces the last floor instead of piling rooms up', async () => {
    const { scene, effects } = await makeEffects();
    effects.attachFloor({ number: 1, lamps: LAMPS });
    const first = effects.room;
    effects.attachFloor({ number: 2, lamps: LAMPS });
    expect(effects.room).not.toBe(first);
    expect(first.group.parent).toBeNull();
    const rooms = scene.children.filter((child) => child.name === 'vfx-room');
    expect(rooms).toHaveLength(1);
    effects.dispose();
  });

  it('builds a room with no lamps without throwing', async () => {
    const { effects } = await makeEffects();
    const room = effects.attachFloor({ number: 1, lamps: [] });
    expect(room.shafts).toBeNull();
    expect(room.dust.count).toBe(200);
    effects.dispose();
  });
});

describe('update — the per-frame pass', () => {
  it('scrolls the shaft noise and moves the dust', async () => {
    const { effects } = await makeEffects();
    const room = effects.attachFloor({ number: 1, lamps: LAMPS });
    const before = room.dust.object.geometry.attributes.position.getY(0);
    const offsetBefore = room.shafts.texture.offset.y;
    for (let i = 0; i < 30; i++) effects.update(1 / 60, {});
    expect(room.shafts.texture.offset.y).not.toBe(offsetBefore);
    expect(room.dust.object.geometry.attributes.position.getY(0)).not.toBe(before);
    effects.dispose();
  });

  it('is safe with no state at all, and with a dt of 0', async () => {
    const { effects } = await makeEffects();
    effects.attachFloor({ number: 1, lamps: LAMPS });
    expect(() => effects.update(0)).not.toThrow();
    expect(() => effects.update(1 / 60)).not.toThrow();
    expect(() => effects.update(1 / 60, { camera: null })).not.toThrow();
    effects.dispose();
  });

  it('the torch beam follows the camera only while the torch is on', async () => {
    const { camera, effects } = await makeEffects();
    const beam = effects.torch.object;
    effects.update(1 / 60, { camera, torchOn: false });
    expect(beam.visible).toBe(false);
    for (let i = 0; i < 30; i++) effects.update(1 / 60, { camera, torchOn: true });
    expect(beam.visible).toBe(true);
    expect(beam.position.distanceTo(camera.position)).toBeLessThan(1e-6);
    effects.dispose();
  });

  it('the noise ripple starts at the origin it is given and fades out', async () => {
    const { effects } = await makeEffects();
    effects.trigger('noiseRipple', { x: 6, z: -3, radius: 4 });
    expect(effects.ripple.object.visible).toBe(true);
    effects.update(1 / 60, {});
    expect(effects.ripple.object.position.x).toBeCloseTo(6, 5);
    expect(effects.ripple.object.position.z).toBeCloseTo(-3, 5);
    for (let i = 0; i < 120; i++) effects.update(1 / 60, {});
    expect(effects.ripple.object.visible).toBe(false);
    effects.dispose();
  });

  it('the paper pickup scales up and fades', async () => {
    const { effects } = await makeEffects();
    effects.trigger('paperPickup', { x: 2, y: 0.5, z: 3 });
    effects.update(1 / 60, {});
    const start = effects.paper.object.scale.x;
    for (let i = 0; i < 10; i++) effects.update(1 / 60, {});
    const later = effects.paper.object.scale.x;
    expect(later).toBeGreaterThan(start);
    expect(later).toBeLessThanOrEqual(1.0001);
    for (let i = 0; i < 60; i++) effects.update(1 / 60, {});
    expect(effects.paper.object.visible).toBe(false);
    effects.dispose();
  });

  it('the lift doors part on trigger and close again', async () => {
    const { effects } = await makeEffects();
    effects.trigger('liftDoors', { x: 3, z: 4 });
    expect(effects.doors.open).toBe(0);
    effects.update(1 / 60, {});
    expect(effects.doors.phase).toBe('opening');
    for (let i = 0; i < 120; i++) effects.update(1 / 60, {});
    expect(effects.doors.open).toBe(1);
    expect(effects.doors.phase).toBe('open');
    for (let i = 0; i < 400; i++) effects.update(1 / 60, {});
    expect(effects.doors.open).toBe(0);
    expect(effects.doors.object.visible).toBe(false);
    effects.dispose();
  });
});

describe('the enable / disable switch', () => {
  it('turns every effect off and back on', async () => {
    const { effects } = await makeEffects();
    effects.attachFloor({ number: 1, lamps: LAMPS });
    expect(effects.enabled).toBe(true);

    effects.setEnabled(false);
    expect(effects.enabled).toBe(false);
    expect(effects.group.visible).toBe(false);
    expect(effects.room.group.visible).toBe(false);
    for (const name of ['torchBeam', 'noiseRipple', 'paperPickup', 'liftDoors']) {
      expect(effects.trigger(name), name).toBe(false);
    }

    effects.setEnabled(true);
    expect(effects.enabled).toBe(true);
    expect(effects.group.visible).toBe(true);
    expect(effects.room.group.visible).toBe(true);
    expect(effects.trigger('noiseRipple', { x: 0, z: 0 })).toBe(true);
    effects.dispose();
  });

  it('is a no-op while disabled: nothing moves, both overlay values stay 0', async () => {
    const { scene, camera, effects } = await makeEffects();
    const room = effects.attachFloor({ number: 1, lamps: LAMPS });
    effects.trigger('caughtCut');
    effects.trigger('noiseRipple', { x: 1, z: 1 });
    effects.trigger('liftDoors', { x: 1, z: 1 });
    for (let i = 0; i < 10; i++) effects.update(1 / 60, { camera, torchOn: true, clockProgress: 0.5 });
    const fogBefore = scene.fog.density;
    const yBefore = room.dust.object.geometry.attributes.position.getY(0);

    effects.setEnabled(false);
    for (let i = 0; i < 60; i++) effects.update(1 / 60, { camera, torchOn: true, clockProgress: 1 });

    expect(effects.overlay.caughtCut).toBe(0);
    expect(effects.overlay.respawnFade).toBe(0);
    expect(effects.state.lampFlicker).toBe(0);
    expect(effects.state.lightShaft).toBe(0);
    expect(effects.state.rearrange).toBe(0);
    expect(room.dust.object.geometry.attributes.position.getY(0)).toBe(yBefore);
    expect(effects.torch.object.visible).toBe(false);
    expect(effects.ripple.object.visible).toBe(false);
    expect(effects.paper.object.visible).toBe(false);
    expect(effects.doors.object.visible).toBe(false);
    expect(scene.fog.density).toBe(fogBefore);
    effects.dispose();
  });

  it('a strength of 0 draws nothing', async () => {
    const { effects } = await makeEffects({
      cell: 2,
      vfx: {
        lightShaft: { strength: 0 },
        dustMotes: { strength: 0 },
        torchBeam: { strength: 0 },
      },
    });
    const room = effects.attachFloor({ number: 1, lamps: LAMPS });
    expect(room.shafts.object.visible).toBe(false);
    expect(room.dust.object.visible).toBe(false);
    for (let i = 0; i < 30; i++) effects.update(1 / 60, { torchOn: true });
    expect(effects.torch.object.visible).toBe(false);
    effects.dispose();
  });

  it('can be built disabled', async () => {
    const { effects } = await makeEffects({ cell: 2, vfx: { enabled: false } });
    expect(effects.enabled).toBe(false);
    expect(effects.trigger('caughtCut')).toBe(false);
    effects.dispose();
  });
});

describe('the fog function', () => {
  const CFG = { baseDensity: 0.03, maxDensity: 0.11, strength: 1 };

  it('is the base density at 8:14 pm and the maximum at 9:00 am', async () => {
    const { fogDensity } = await import('../src/vfx/fog.js');
    expect(fogDensity(0, CFG)).toBeCloseTo(0.03, 10);
    expect(fogDensity(1, CFG)).toBeCloseTo(0.11, 10);
  });

  it('thickens in a straight line between them', async () => {
    const { fogDensity } = await import('../src/vfx/fog.js');
    expect(fogDensity(0.5, CFG)).toBeCloseTo(0.07, 10);
    expect(fogDensity(0.25, CFG)).toBeCloseTo(0.05, 10);
    let last = -Infinity;
    for (let i = 0; i <= 20; i++) {
      const d = fogDensity(i / 20, CFG);
      expect(d).toBeGreaterThanOrEqual(last);
      last = d;
    }
  });

  it('clamps a progress outside 0..1', async () => {
    const { fogDensity } = await import('../src/vfx/fog.js');
    expect(fogDensity(-3, CFG)).toBeCloseTo(0.03, 10);
    expect(fogDensity(7, CFG)).toBeCloseTo(0.11, 10);
    expect(fogDensity(undefined, CFG)).toBeCloseTo(0.03, 10);
    expect(fogDensity(NaN, CFG)).toBeCloseTo(0.03, 10);
  });

  it('a strength of 0 leaves the fog at its base density all night', async () => {
    const { fogDensity } = await import('../src/vfx/fog.js');
    const flat = { ...CFG, strength: 0 };
    expect(fogDensity(0, flat)).toBeCloseTo(0.03, 10);
    expect(fogDensity(1, flat)).toBeCloseTo(0.03, 10);
  });

  it('update writes the density into scene.fog', async () => {
    const { scene, effects } = await makeEffects();
    effects.update(1 / 60, { clockProgress: 0 });
    expect(scene.fog.density).toBeCloseTo(0.035, 10);
    effects.update(1 / 60, { clockProgress: 1 });
    expect(scene.fog.density).toBeCloseTo(0.07, 10);
    expect(effects.state.fog).toBeCloseTo(0.07, 10);
    effects.dispose();
  });
});

describe('the screen overlays', () => {
  it('the caught cut rises to 1, holds, then falls back to 0', async () => {
    const { effects } = await makeEffects();
    expect(effects.overlay.caughtCut).toBe(0);

    effects.trigger('caughtCut');
    effects.update(1 / 60, {});
    expect(effects.overlay.caughtCut).toBeGreaterThan(0);
    expect(effects.overlay.caughtCut).toBeLessThan(1);

    for (let i = 0; i < 30; i++) effects.update(1 / 60, {}); // 0.5 s in
    expect(effects.overlay.caughtCut).toBeCloseTo(1, 5);

    for (let i = 0; i < 30; i++) effects.update(1 / 60, {}); // still holding at 1.0 s
    expect(effects.overlay.caughtCut).toBeCloseTo(1, 5);

    for (let i = 0; i < 120; i++) effects.update(1 / 60, {}); // 3 s: over
    expect(effects.overlay.caughtCut).toBe(0);
    effects.dispose();
  });

  it('the respawn fade falls from 1 to 0', async () => {
    const { effects } = await makeEffects();
    effects.trigger('respawnFade');
    effects.update(0.01, {});
    expect(effects.overlay.respawnFade).toBeGreaterThan(0.9);
    expect(effects.overlay.respawnFade).toBeLessThanOrEqual(1);
    for (let i = 0; i < 60; i++) effects.update(1 / 60, {});
    expect(effects.overlay.respawnFade).toBe(0);
    effects.dispose();
  });

  it('both values stay inside 0..1 through a whole cut', async () => {
    const { effects } = await makeEffects();
    effects.trigger('caughtCut');
    effects.trigger('respawnFade');
    for (let i = 0; i < 300; i++) {
      effects.update(1 / 60, {});
      expect(effects.overlay.caughtCut).toBeGreaterThanOrEqual(0);
      expect(effects.overlay.caughtCut).toBeLessThanOrEqual(1);
      expect(effects.overlay.respawnFade).toBeGreaterThanOrEqual(0);
      expect(effects.overlay.respawnFade).toBeLessThanOrEqual(1);
    }
    effects.dispose();
  });
});

describe('the state pulses the wiring may read', () => {
  it('lampFlicker and rearrange rise on trigger and decay to 0', async () => {
    const { effects } = await makeEffects();
    effects.trigger('lampFlicker');
    effects.trigger('rearrange');
    effects.update(1 / 60, {});
    expect(effects.state.lampFlicker).toBeGreaterThan(0);
    expect(effects.state.rearrange).toBeGreaterThan(0);
    for (let i = 0; i < 120; i++) effects.update(1 / 60, {});
    expect(effects.state.lampFlicker).toBe(0);
    expect(effects.state.rearrange).toBe(0);
    effects.dispose();
  });

  it('the light shaft flares on trigger and settles back', async () => {
    const { effects } = await makeEffects();
    const room = effects.attachFloor({ number: 1, lamps: LAMPS });
    const base = room.shafts.object.material.opacity;
    effects.trigger('lightShaft');
    effects.update(1 / 60, {});
    expect(room.shafts.object.material.opacity).toBeGreaterThan(base);
    for (let i = 0; i < 60; i++) effects.update(1 / 60, {});
    expect(room.shafts.object.material.opacity).toBeCloseTo(base, 5);
    effects.dispose();
  });

  it('the rearrange effect draws nothing: it has no mesh of its own', async () => {
    const { EFFECT_LIST } = await import('../src/vfx/effects.js');
    const rearrange = EFFECT_LIST.find((e) => e.name === 'rearrange');
    expect(rearrange.kind).toBe('state');
    expect(rearrange.drawCalls).toBe(0);
  });
});

describe('dispose', () => {
  it('takes the effects out of the scene', async () => {
    const { scene, effects } = await makeEffects();
    effects.attachFloor({ number: 1, lamps: LAMPS });
    effects.dispose();
    expect(scene.children.filter((child) => child.name.startsWith('vfx'))).toHaveLength(0);
    expect(effects.room).toBeNull();
    expect(effects.overlay.caughtCut).toBe(0);
    expect(effects.overlay.respawnFade).toBe(0);
  });
});
