/**
 * Q11 — the fluorescent lights.
 *
 * Each ceiling panel is its own fitting: it flickers on its own phase, it
 * stutters and dies at its own clock minute, its diffuser and its light shaft
 * go dark with it, the room's ambient light steps down one panel at a time,
 * and the buzz is a positional loop tied to the nearest panel that is still
 * lit.
 *
 * The numbers these tests pin (45 cd, distance 18, decay 1.2, the dim table,
 * the 2/4/4 point-light budget) are the ones the earlier tests already pin:
 * this file asserts they did not move.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import {
  Lighting,
  dimLevel,
  shutdownSchedule,
  panelStateAt,
  buzzBand,
} from '../src/systems/Lighting.js';
import { World, FLOORS } from '../src/world/World.js';
import { Effects } from '../src/vfx/index.js';
import { Game } from '../src/core/Game.js';

const gameSrc = readFileSync(fileURLToPath(new URL('../src/core/Game.js', import.meta.url)), 'utf8');

const START = CONFIG.clock.startMinutes; // 8:14 pm
const END = CONFIG.clock.endMinutes; // 9:00 am
const SHUT = CONFIG.lighting.shutdown;
const FLOOR_NUMBERS = [1, 2, 3, 4, 5];

/**
 * A lighting system with `count` panels, at the floor's own numbers. The panels
 * stand 20 m apart so only one of them is ever inside the buzz's 4.5 m range.
 */
function lightingWith(count, opts = {}) {
  const lighting = new Lighting(new THREE.Scene(), opts);
  const { intensity, distance, decay } = CONFIG.render.lamps;
  for (let i = 0; i < count; i++) lighting.addLamp(i * 20, 0, intensity, distance, decay);
  lighting.planShutdown(count);
  return lighting;
}

/** The clock minute a panel of this lighting dies, from its own record. */
function deathMinutes(lighting) {
  return lighting.lamps.map((lamp) => lamp.deathAt).filter((v) => v != null).sort((a, b) => a - b);
}

/** The World Game builds for a floor, with its lamp cells. */
function buildFloor(n, scene = new THREE.Scene()) {
  const entry = FLOORS[n];
  return new World(scene, entry.map, { lift: entry.lift, task: entry.task, hides: entry.hides });
}

/** The glowing diffuser mesh of a floor. */
function panelMesh(world) {
  return world.shellMeshes.find((m) => m.name === 'ceiling-light-panels') ?? null;
}

/* ------------------------------------------------- 1. the per-panel state */

describe('Q11: every panel keeps its own state', () => {
  it('gives each panel its own flicker phase, and none of them the same', () => {
    const lighting = lightingWith(3);
    const seeds = lighting.lamps.map((lamp) => lamp.seed);
    expect(new Set(seeds).size, 'one phase per panel').toBe(3);
  });

  it('flickers the panels out of step rather than together', () => {
    const lighting = lightingWith(3);
    const seen = [];
    for (let i = 0; i < 30; i++) {
      lighting.update(1 / 30, START);
      seen.push(lighting.lamps.map((lamp) => lamp.light.intensity));
    }
    // Every frame, three panels at three different levels: they are not one
    // lamp drawn three times.
    for (const frame of seen) {
      expect(frame[0]).not.toBeCloseTo(frame[1], 6);
      expect(frame[1]).not.toBeCloseTo(frame[2], 6);
      expect(frame[0]).not.toBeCloseTo(frame[2], 6);
    }
    // ...and no panel is a copy of another's history either.
    const history = [0, 1, 2].map((i) => seen.map((f) => f[i].toFixed(6)).join(','));
    expect(new Set(history).size).toBe(3);
  });

  it('carries a state of lit, flickering or dead, one panel at a time', () => {
    const lighting = lightingWith(3);
    const deaths = deathMinutes(lighting);
    expect(deaths).toHaveLength(2);

    lighting.update(1 / 60, START);
    expect(lighting.lamps.map((l) => l.state)).toEqual(['lit', 'lit', 'lit']);

    // Inside the first panel's dying window: that one stutters, the rest burn.
    lighting.update(1 / 60, deaths[0] - SHUT.dyingMinutes / 2);
    const states = lighting.lamps.map((l) => l.state);
    expect(states.filter((s) => s === 'flickering')).toHaveLength(1);
    expect(states.filter((s) => s === 'lit')).toHaveLength(2);

    // Past its death: it is out, the other two are still burning.
    lighting.update(1 / 60, deaths[0] + 1);
    expect(lighting.lamps.filter((l) => l.state === 'dead')).toHaveLength(1);
    expect(lighting.deadCount).toBe(1);
  });

  it('reads a panel state from its death minute', () => {
    const dying = CONFIG.lighting.shutdown.dyingMinutes;
    expect(panelStateAt(null, END)).toBe('lit');
    expect(panelStateAt(1500, 1500 - dying - 1)).toBe('lit');
    expect(panelStateAt(1500, 1500 - dying)).toBe('flickering');
    expect(panelStateAt(1500, 1500 - 1)).toBe('flickering');
    expect(panelStateAt(1500, 1500)).toBe('dead');
    expect(panelStateAt(1500, 1600)).toBe('dead');
  });

  it('a flickering panel drops out of the ceiling, and only it does', () => {
    const lighting = lightingWith(3);
    const deaths = deathMinutes(lighting);
    const dying = lighting.lamps.findIndex((l) => l.deathAt === deaths[0]);
    const alive = lighting.lamps.findIndex((l, i) => i !== dying && l.deathAt === null);
    const start = deaths[0] - SHUT.dyingMinutes;

    let dropped = 0;
    for (let i = 0; i < 240; i++) {
      lighting.update(1 / 60, start + (SHUT.dyingMinutes * i) / 240);
      const lamp = lighting.lamps[dying];
      // A dropped frame is a fraction of the level the same panel holds on a
      // normal one: the dropout level, not the ordinary flicker.
      if (lamp.factor < CONFIG.lighting.flickerBase * 0.5) dropped++;
      // The panel that burns all night never drops: its factor stays in the
      // ordinary flicker's own band.
      const steady = lighting.lamps[alive];
      expect(steady.factor).toBeGreaterThanOrEqual(
        CONFIG.lighting.flickerBase - CONFIG.lighting.flickerDepth - 1e-9,
      );
    }
    expect(dropped, 'the dying panel stutters').toBeGreaterThan(0);
    expect(dropped, 'but it is not out the whole window').toBeLessThan(240);
  });
});

/* ------------------------------------------------------ 2. the shutdown */

describe('Q11: the shutdown is a sequence, not one fade', () => {
  it('plans one death per panel but the last, spread across the night', () => {
    for (const n of FLOOR_NUMBERS) {
      const count = FLOORS[n].lamps.length;
      const deathAt = shutdownSchedule(count);
      const set = deathAt.filter((v) => v != null).sort((a, b) => a - b);
      expect(set, `floor ${n}: panels that die`).toHaveLength(count - SHUT.minLit);
      expect(new Set(set).size, `floor ${n}: no two die together`).toBe(set.length);
      for (const minute of set) {
        expect(minute, `floor ${n}: dies inside the night`).toBeGreaterThan(START);
        expect(minute, `floor ${n}: dies inside the night`).toBeLessThan(END);
      }
      // The deaths are minutes apart, not one fade: a whole night apart here.
      if (set.length > 1) {
        for (let i = 1; i < set.length; i++) {
          expect(set[i] - set[i - 1], `floor ${n}: a real gap`).toBeGreaterThan(60);
        }
      }
    }
  });

  it('keeps at least one panel burning all night', () => {
    expect(SHUT.minLit).toBeGreaterThanOrEqual(1);
    for (const count of [1, 2, 3, 5, 9]) {
      const alive = shutdownSchedule(count).filter((v) => v == null);
      expect(alive.length, `${count} panels`).toBeGreaterThanOrEqual(SHUT.minLit);
    }
    expect(shutdownSchedule(1)).toEqual([null]);
  });

  it('is the same night every run: the seed picks the order', () => {
    expect(shutdownSchedule(3)).toEqual(shutdownSchedule(3));
    expect(shutdownSchedule(3, { seed: 11 })).toEqual(shutdownSchedule(3));
    const other = shutdownSchedule(3, { seed: 99 });
    expect(other).not.toEqual(shutdownSchedule(3));
    // Different seed, same shape: still two deaths, still spread out.
    expect(other.filter((v) => v != null)).toHaveLength(2);
  });

  it('dies one panel at a time as the clock runs: the count steps, never jumps', () => {
    const lighting = lightingWith(3);
    let last = 0;
    const steps = [];
    for (let minute = START; minute <= END; minute++) {
      lighting.update(1 / 60, minute);
      expect(lighting.deadCount, `minute ${minute}`).toBeGreaterThanOrEqual(last);
      expect(lighting.deadCount - last, `minute ${minute} kills one panel, not two`).toBeLessThanOrEqual(1);
      if (lighting.deadCount !== last) steps.push(minute);
      last = lighting.deadCount;
    }
    expect(lighting.deadCount).toBe(2);
    expect(steps).toHaveLength(2);
    expect(steps[1] - steps[0]).toBeGreaterThan(60);
  });

  it('puts a dead panel\'s light out, and leaves the lit ones burning', () => {
    const lighting = lightingWith(3);
    const deaths = deathMinutes(lighting);
    const dead = lighting.lamps.find((l) => l.deathAt === deaths[0]);
    const lit = lighting.lamps.find((l) => l.deathAt === null);

    lighting.update(1 / 60, deaths[0] - 1);
    expect(dead.light.intensity).toBeGreaterThan(0);

    lighting.update(1 / 60, deaths[0]);
    expect(dead.light.intensity).toBe(0);
    expect(dead.glow).toBe(0);
    expect(lit.light.intensity).toBeGreaterThan(0);
    // ...and it stays out for the rest of the night.
    for (const minute of [deaths[0] + 30, END - 1, END]) {
      lighting.update(1 / 60, minute);
      expect(dead.light.intensity).toBe(0);
    }
  });

  it('steps the room\'s ambient light down with each panel that dies', () => {
    const lighting = lightingWith(3);
    const deaths = deathMinutes(lighting);
    const level = dimLevel(START);

    lighting.update(1 / 60, START);
    const whole = CONFIG.lighting.hemiBase * level;
    expect(lighting.hemi.intensity).toBeCloseTo(whole, 6);
    expect(lighting.ambient.intensity).toBeCloseTo(CONFIG.lighting.ambientBase * level, 6);

    lighting.update(1 / 60, deaths[0] + 1);
    expect(lighting.deadCount).toBe(1);
    const one = dimLevel(deaths[0] + 1);
    expect(lighting.hemi.intensity).toBeCloseTo(
      CONFIG.lighting.hemiBase * one * (1 - SHUT.ambientStep), 6,
    );
    expect(lighting.ambientLevel).toBeCloseTo(one * (1 - SHUT.ambientStep), 6);
    // The clock's own dim is still underneath: the step is on top of it, not
    // instead of it.
    expect(lighting.ambientLevel).toBeLessThan(dimLevel(deaths[0] + 1));

    lighting.update(1 / 60, deaths[1] + 1);
    expect(lighting.deadCount).toBe(2);
    const two = dimLevel(deaths[1] + 1);
    expect(lighting.hemi.intensity).toBeCloseTo(
      CONFIG.lighting.hemiBase * two * (1 - 2 * SHUT.ambientStep), 6,
    );
  });

  it('never takes the room below the ambient floor', () => {
    const lighting = lightingWith(12);
    lighting.update(1 / 60, END);
    const level = dimLevel(END);
    expect(lighting.deadCount).toBe(12 - SHUT.minLit);
    expect(lighting.ambientLevel).toBeGreaterThanOrEqual(level * SHUT.ambientFloor - 1e-9);
  });

  it('stops a dead panel\'s ceiling diffuser glowing, and only that one', () => {
    const world = buildFloor(1);
    const mesh = panelMesh(world);
    const lighting = lightingWith(FLOORS[1].lamps.length);
    lighting.bindPanels(mesh);
    const deaths = deathMinutes(lighting);

    lighting.update(1 / 60, START);
    const lit = mesh.instanceColor.getX(0);

    lighting.update(1 / 60, deaths[0]);
    const deadIndex = lighting.lamps.findIndex((l) => l.state === 'dead');
    expect(mesh.instanceColor.getX(deadIndex), 'the dead panel is dark').toBe(0);
    for (let i = 0; i < mesh.count; i++) {
      if (i === deadIndex) continue;
      expect(mesh.instanceColor.getX(i), `panel ${i} still glows`).toBeGreaterThan(0);
    }
    // The panel that is still lit is glowing no brighter than the room's own
    // level allows: the diffuser dims with the clock like the light does.
    const litIndex = lighting.lamps.findIndex((l) => l.state !== 'dead');
    expect(mesh.instanceColor.getX(litIndex)).toBeLessThanOrEqual(
      dimLevel(deaths[0]) + 1e-6,
    );
    expect(lit).toBeLessThanOrEqual(1 + 1e-6);
    world.dispose();
  });

  it('reduce flicker still steadies the flicker, and the panels still die', () => {
    const lighting = lightingWith(3, { reduceFlicker: true });
    const deaths = deathMinutes(lighting);
    const dying = lighting.lamps.find((l) => l.deathAt === deaths[0]);

    const seen = new Set();
    for (let i = 0; i < 60; i++) {
      lighting.update(1 / 30, START);
      seen.add(dying.light.intensity.toFixed(6));
    }
    expect(seen.size, 'one steady level while it is lit').toBe(1);
    expect(dying.light.intensity).toBeCloseTo(
      dying.base * CONFIG.lighting.flickerBase * dimLevel(START), 6,
    );

    // No stutter in the dying window either - the panel just goes out. Its
    // level still follows the clock's dim, so the factor is what is pinned.
    const beforeDeath = new Set();
    for (let i = 0; i < 120; i++) {
      const minute = deaths[0] - SHUT.dyingMinutes + (SHUT.dyingMinutes * i) / 120;
      lighting.update(1 / 30, minute);
      expect(dying.state).toBe('flickering');
      expect(dying.light.intensity).toBeCloseTo(
        dying.base * CONFIG.lighting.flickerBase * dimLevel(minute), 6,
      );
      beforeDeath.add(dying.factor.toFixed(6));
    }
    expect(beforeDeath.size, 'a steady level to the end').toBe(1);

    lighting.update(1 / 30, deaths[0]);
    expect(dying.state).toBe('dead');
    expect(dying.light.intensity).toBe(0);
  });

  it('Game plans the shutdown and hands the panels over, once per floor', () => {
    expect(gameSrc).toContain('this.lighting.planShutdown(lamps.length)');
    expect(gameSrc).toContain("getObjectByName?.('ceiling-light-panels')");
    expect(gameSrc).toContain('this.lighting.bindPanels(');
    expect(gameSrc).toContain('this.syncLampGlow();');
  });
});

/* ---------------------------------------------------------- 3. the buzz */

describe('Q11: the buzz is tied to the nearest panel that is still lit', () => {
  /** A Game-shaped object with only what updateLampBuzz reads. */
  function fakeGame({ lamps, at }) {
    const calls = [];
    const game = {
      started: true,
      lighting: { lamps, ambientLevel: 1, panelGlows: () => lamps.map((l) => l.glow) },
      player: { position: at },
      sound: {
        play(name, opts) {
          calls.push({ call: 'play', name, opts });
          return { name, stop: () => calls.push({ call: 'stop', name }) };
        },
        setHum() {},
      },
      vfx: null,
      lampBuzzHandle: null,
      lampBuzzKey: null,
      humLevel: 0,
      calls,
    };
    game.nearestLitLamp = () => Game.prototype.nearestLitLamp.call(game);
    return game;
  }

  /** The buzz, one frame of it, the way Game.update calls it. */
  function buzz(game) {
    Game.prototype.updateLampBuzz.call(game);
    return game;
  }

  it('sounds once when the player comes under a lit panel, and not again', () => {
    const lighting = lightingWith(3);
    const game = fakeGame({ lamps: lighting.lamps, at: { x: 0, z: 0 } });
    lighting.update(1 / 60, START);
    buzz(game);
    expect(game.calls.filter((c) => c.call === 'play')).toHaveLength(1);
    const play = game.calls[0];
    expect(play.name).toBe('lamp_buzz');
    expect(play.opts.position).toEqual({ x: 0, z: 0 });
    expect(play.opts.distance).toBeCloseTo(0, 6);

    // The same panel, the same band: no second voice, no second caption.
    for (let i = 0; i < 10; i++) buzz(game);
    expect(game.calls.filter((c) => c.call === 'play')).toHaveLength(1);
  });

  it('restarts the loop as the distance grows, so its volume falls with it', () => {
    const lighting = lightingWith(3);
    lighting.update(1 / 60, START);
    const at = { x: 0, z: 0 };
    const game = fakeGame({ lamps: lighting.lamps, at });

    buzz(game);
    const first = game.calls.filter((c) => c.call === 'play')[0].opts.distance;

    // Step away one band edge at a time, the way a player walks.
    const distances = [];
    for (let z = 0; z <= 4.4; z += 0.1) {
      at.z = z;
      buzz(game);
      const plays = game.calls.filter((c) => c.call === 'play');
      if (plays[plays.length - 1].opts.distance === z) distances.push(z);
    }
    expect(distances.length, 'the loop is restarted on the way out').toBeGreaterThan(2);
    expect(Math.max(...distances)).toBeGreaterThan(3);
    expect(distances[0]).toBeLessThan(first + 1e-9);
    // The restarts are a handful, not one a frame: a band is a few dB wide.
    expect(distances.length).toBeLessThan(8);
    // Every restart stops the voice it replaces.
    expect(game.calls.filter((c) => c.call === 'stop').length)
      .toBe(game.calls.filter((c) => c.call === 'play').length - 1);
  });

  it('stops when the player walks out of the panel\'s range', () => {
    const lighting = lightingWith(3);
    lighting.update(1 / 60, START);
    const at = { x: 0, z: 0 };
    const game = fakeGame({ lamps: lighting.lamps, at });
    buzz(game);
    expect(game.lampBuzzHandle).toBeTruthy();

    at.z = CONFIG.lighting.buzz.range + 1;
    buzz(game);
    expect(game.lampBuzzHandle).toBeNull();
    expect(game.calls.filter((c) => c.call === 'stop')).toHaveLength(1);
    const plays = game.calls.filter((c) => c.call === 'play');
    expect(plays).toHaveLength(1);
  });

  it('stops when the panel dies, and moves to the next lit one', () => {
    const lighting = lightingWith(3);
    const deaths = deathMinutes(lighting);
    const at = { x: 0, z: 0 }; // standing under panel 0
    const game = fakeGame({ lamps: lighting.lamps, at });

    lighting.update(1 / 60, START);
    buzz(game);
    expect(game.lampBuzzHandle).toBeTruthy();

    // The night runs on until the panel over the player's head dies.
    const died = lighting.lamps[0].deathAt ?? deaths[0];
    lighting.update(1 / 60, died + 1);
    expect(lighting.lamps[0].state).toBe('dead');

    // No lit panel within range any more: the hum stops with the panel.
    buzz(game);
    expect(game.lampBuzzHandle).toBeNull();
    expect(game.calls.filter((c) => c.call === 'stop')).toHaveLength(1);

    // Walk to the panel that is still lit: the buzz comes back, at that one.
    const alive = lighting.lamps.find((l) => l.state !== 'dead');
    at.x = alive.light.position.x;
    at.z = alive.light.position.z;
    buzz(game);
    const plays = game.calls.filter((c) => c.call === 'play');
    expect(plays).toHaveLength(2);
    expect(plays[1].opts.position).toEqual({ x: alive.light.position.x, z: alive.light.position.z });
  });

  it('skips a dead panel even when it is the nearest', () => {
    const lighting = lightingWith(3);
    lighting.update(1 / 60, deathMinutes(lighting)[0] + 1);
    const dead = lighting.lamps.find((l) => l.state === 'dead');
    const alive = lighting.lamps.find((l) => l.state !== 'dead');
    // Stand on the dead panel, well inside its old range.
    const game = fakeGame({
      lamps: lighting.lamps,
      at: { x: dead.light.position.x, z: dead.light.position.z },
    });
    const near = Game.prototype.nearestLitLamp.call(game);
    // The dead one is skipped; nothing else is inside 4.5 m of it here.
    expect(near).toBeNull();
    expect(alive.state).not.toBe('dead');
  });

  it('measures the distance band in a few-dB steps that never go backwards', () => {
    expect(CONFIG.lighting.buzz.range).toBe(4.5);
    expect(CONFIG.lighting.buzz.bands).toEqual([...CONFIG.lighting.buzz.bands].sort((a, b) => a - b));
    expect(CONFIG.lighting.buzz.bands.at(-1)).toBeLessThanOrEqual(CONFIG.lighting.buzz.range);
    expect(buzzBand(0)).toBe(0);
    expect(buzzBand(2)).toBe(0);
    expect(buzzBand(2.1)).toBe(1);
    expect(buzzBand(3.5)).toBe(2);
    expect(buzzBand(4.4)).toBe(3);
    let last = 0;
    for (let d = 0; d <= 4.5; d += 0.05) {
      expect(buzzBand(d), `at ${d.toFixed(2)} m`).toBeGreaterThanOrEqual(last);
      last = buzzBand(d);
    }
  });

  it('keeps the lamp_buzz call site and passes the panel\'s distance', () => {
    expect(gameSrc).toContain("this.sound.play('lamp_buzz'");
    expect(gameSrc).toContain('distance: at.distance');
    expect(gameSrc).toContain("lamp.state === 'dead'");
  });
});

/* ------------------------------------------- 4. the numbers stay put */

describe('Q11: the lighting numbers did not move', () => {
  it('keeps 45 cd, 18 m and decay 1.2 for the ceiling lamps', () => {
    expect(CONFIG.render.lamps).toEqual({ intensity: 45, distance: 18, decay: 1.2 });
    const lighting = new Lighting(new THREE.Scene());
    const { intensity, distance, decay } = CONFIG.render.lamps;
    const lamp = lighting.addLamp(4, 4, intensity, distance, decay);
    expect(lamp.light.intensity).toBe(45);
    expect(lamp.light.distance).toBe(18);
    expect(lamp.light.decay).toBe(1.2);
    expect(lamp.light.position.y).toBe(2.7);
  });

  it('keeps the dim table, the flicker numbers and the room bases', () => {
    expect(dimLevel(20 * 60 + 14)).toBeCloseTo(1.0, 6);
    expect(dimLevel(22 * 60 + 30)).toBeCloseTo(0.8, 6);
    expect(dimLevel(24 * 60)).toBeCloseTo(0.6, 6);
    expect(dimLevel(24 * 60 + 2 * 60)).toBeCloseTo(0.45, 6);
    expect(dimLevel(24 * 60 + 4 * 60)).toBeCloseTo(0.3, 6);
    expect(CONFIG.lighting.flickerBase).toBe(0.85);
    expect(CONFIG.lighting.flickerDepth).toBe(0.15);
    expect(CONFIG.lighting.flickerRate).toBe(7);
    expect(CONFIG.lighting.hemiBase).toBe(0.9);
    expect(CONFIG.lighting.ambientBase).toBe(0.7);
  });

  it('keeps the lamp budget: 2 point lights on low, 4 on medium and high', () => {
    expect(CONFIG.render.presets.low.pointLights).toBe(2);
    expect(CONFIG.render.presets.medium.pointLights).toBe(4);
    expect(CONFIG.render.presets.high.pointLights).toBe(4);
    // A dead panel never adds a light: it only takes one away.
    const lighting = lightingWith(6);
    lighting.lamps.forEach((lamp, i) => { lamp.light.visible = i < 4; });
    lighting.update(1 / 60, END);
    expect(lighting.lamps.filter((l) => l.light.visible).length).toBeLessThanOrEqual(4);
  });

  it('keeps the draw-call and triangle budgets with the panel colours in place', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = buildFloor(n);
      const mesh = panelMesh(world);
      expect(mesh, `floor ${n} panel mesh`).toBeInstanceOf(THREE.InstancedMesh);
      expect(mesh.count, `floor ${n} one panel per lamp`).toBe(FLOORS[n].lamps.length);
      // The per-panel glow is a vertex attribute on the one mesh: no extra mesh,
      // no extra material and so no extra draw call.
      expect(mesh.instanceColor, `floor ${n} per-panel colour`).toBeTruthy();
      expect(mesh.instanceColor.count).toBe(mesh.count);
      for (let i = 0; i < mesh.count; i++) {
        expect(mesh.instanceColor.getX(i), `floor ${n} panel ${i} starts lit`).toBe(1);
      }
      const { drawCalls, triangles } = world.stats();
      expect(drawCalls, `floor ${n} draw calls`).toBeLessThan(CONFIG.render.drawCallBudget);
      expect(triangles, `floor ${n} triangles`).toBeLessThan(20000);
      world.dispose();
    }
  });
});

/* -------------------------------------------- 5. the shaft goes out too */

describe('Q11: the light shaft under a dead panel goes out with it', () => {
  const LAMPS = [{ cx: 4, cz: 3 }, { cx: 13, cz: 8 }, { cx: 7, cz: 13 }];

  it('dims one cone of the merged shaft mesh and leaves the others', async () => {
    const scene = new THREE.Scene();
    const effects = Effects.create(scene, { cell: 2 });
    const room = effects.attachFloor({ number: 1, lamps: LAMPS });
    const color = room.shafts.object.geometry.attributes.color;
    const perCone = color.count / LAMPS.length;

    effects.setLampGlows([0, 1, 1]);
    // The dead panel's cone is black (additive blending: it is gone).
    for (let i = 0; i < perCone; i++) expect(color.array[i * 4], `cone 0 vertex ${i}`).toBe(0);
    // The other two keep their colour; their fade lives in the alpha channel.
    for (const cone of [1, 2]) {
      for (let i = 0; i < perCone; i++) {
        const v = cone * perCone + i;
        expect(color.array[v * 4], `cone ${cone} vertex ${i}`).toBe(1);
        expect(color.array[v * 4 + 3], `cone ${cone} fade kept`).toBeGreaterThanOrEqual(0);
      }
    }
    // Still one mesh, one draw call for the room.
    expect(room.group.children).toHaveLength(2);
    expect(room.shafts.object).toBeInstanceOf(THREE.Mesh);
    effects.dispose();
  });

  it('ignores an index the floor does not have, and a missing room', async () => {
    const scene = new THREE.Scene();
    const effects = Effects.create(scene, { cell: 2 });
    expect(() => effects.setLampGlows([0, 1, 1])).not.toThrow(); // no floor yet
    const room = effects.attachFloor({ number: 1, lamps: LAMPS });
    expect(() => effects.setLampGlows([0, 1, 1, 0.5, 0.5])).not.toThrow();
    expect(room.shafts.lampGlows()).toEqual([0, 1, 1]);
    expect(() => effects.setLampGlows(null)).not.toThrow();
    effects.dispose();
  });

  it('Game pushes the panels\' glow to the shafts every frame', () => {
    const lighting = lightingWith(3);
    const pushed = [];
    const game = {
      lighting,
      humLevel: 0,
      sound: { setHum: (v) => pushed.push(['hum', v]) },
      vfx: { setLampGlows: (glows) => pushed.push(['glows', glows.slice()]) },
    };
    lighting.update(1 / 60, START);
    Game.prototype.syncLampGlow.call(game);
    expect(pushed[0][0]).toBe('glows');
    expect(pushed[0][1]).toHaveLength(3);
    expect(pushed.some(([k]) => k === 'hum')).toBe(true);
  });

  it('steps the hum layer down with the room as the panels die', () => {
    const lighting = lightingWith(3);
    const hum = [];
    const game = {
      lighting,
      humLevel: 0,
      sound: { setHum: (v) => hum.push(v) },
      vfx: null,
    };
    const deaths = deathMinutes(lighting);
    lighting.update(1 / 60, START);
    Game.prototype.syncLampGlow.call(game);
    const before = hum.at(-1);
    lighting.update(1 / 60, deaths[0] + 1);
    Game.prototype.syncLampGlow.call(game);
    const after = hum.at(-1);
    expect(after).toBeLessThan(before);
    expect(after).toBeCloseTo(lighting.ambientLevel, 6);
  });
});
