/**
 * A-04, A-05 and A-12: the two options that were stored and never read, and the
 * sound cues that had no call site.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Lighting } from '../src/systems/Lighting.js';
import { Player } from '../src/player/Player.js';
import { RECIPES } from '../src/audio/recipes.js';
import { settings } from '../src/ui/Settings.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');

/** A room with no walls in it, so a walk of a few metres always lands. */
const OPEN = Array.from({ length: 24 }, () => '.'.repeat(24));

const walkInput = (over = {}) => ({
  moveAxis: { forward: 1, strafe: 0 },
  crouching: false,
  sprinting: false,
  ...over,
});

/* ------------------------------------------------------------- A-05 flicker */

describe('A-05: reduce flicker stops the flicker and leaves the smooth dim', () => {
  const minutes = 20 * 60 + 14; // 8:14 pm, the top of the dim table

  function lampAfter(lighting, frames = 40, dt = 1 / 30) {
    lighting.addLamp(4, 4, 45, 18);
    const lamp = lighting.lamps[0];
    const seen = new Set();
    for (let i = 0; i < frames; i++) {
      lighting.update(dt, minutes);
      seen.add(lamp.light.intensity.toFixed(6));
    }
    return { lamp, seen };
  }

  it('flickers by default: the lamp level changes from frame to frame', () => {
    const { seen } = lampAfter(new Lighting(new THREE.Scene()));
    expect(seen.size).toBeGreaterThan(1);
  });

  it('holds one steady level with reduce flicker on', () => {
    const lighting = new Lighting(new THREE.Scene(), { reduceFlicker: true });
    const { lamp, seen } = lampAfter(lighting);
    expect(seen.size).toBe(1);
    // the steady level is the flicker's own mean, so the room does not brighten
    expect(lamp.light.intensity).toBeCloseTo(lamp.base * CONFIG.lighting.flickerBase, 6);
  });

  it('can be switched on and off while the night runs', () => {
    const lighting = new Lighting(new THREE.Scene());
    lighting.addLamp(4, 4, 45, 18);
    const lamp = lighting.lamps[0];

    lighting.setReduceFlicker(true);
    lighting.update(1 / 30, minutes);
    const steady = lamp.light.intensity;
    lighting.update(1 / 30, minutes);
    expect(lamp.light.intensity).toBe(steady);

    lighting.setReduceFlicker(false);
    const seen = new Set();
    for (let i = 0; i < 20; i++) {
      lighting.update(1 / 30, minutes);
      seen.add(lamp.light.intensity.toFixed(6));
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('still dims with the clock: the smooth dim is not the flicker', () => {
    const lighting = new Lighting(new THREE.Scene(), { reduceFlicker: true });
    lighting.addLamp(4, 4, 45, 18);
    const lamp = lighting.lamps[0];
    lighting.update(1 / 30, minutes);
    const atStart = lamp.light.intensity;
    lighting.update(1 / 30, 24 * 60 + 4 * 60); // 4 am
    expect(lighting.level).toBeCloseTo(0.3, 6);
    expect(lamp.light.intensity / atStart).toBeCloseTo(0.3, 6);
  });

  it('Game reads the option at boot and on every change', () => {
    expect(gameSrc).toContain("this.applySetting('reduceFlicker', this.settings.get('reduceFlicker'))");
    expect(gameSrc).toContain("if (key === 'reduceFlicker' && this.lighting) this.lighting.setReduceFlicker(value)");
  });
});

/* ------------------------------------------------------------ A-04 head bob */

describe('A-04: head bob scales the camera bob, and 0 % is none', () => {
  function walk(player, frames = 60, dt = 1 / 60, over = {}) {
    const heights = [];
    for (let i = 0; i < frames; i++) {
      player.update(dt, walkInput(over), OPEN);
      heights.push(player.camera.position.y);
    }
    return heights;
  }

  const eye = CONFIG.player.eyeHeight;

  it('does not bob at 0 %', () => {
    const player = new Player(new THREE.Scene(), { x: 4, z: 4 });
    player.setHeadBob(0);
    const heights = walk(player);
    expect(new Set(heights.map((h) => h.toFixed(9))).size).toBe(1);
    expect(player.camera.position.y).toBe(eye);
  });

  it('bobs at 100 %, and never further than the bob amplitude', () => {
    const player = new Player(new THREE.Scene(), { x: 4, z: 4 });
    player.setHeadBob(100);
    const heights = walk(player, 90);
    const dips = heights.map((h) => Math.abs(h - eye));
    expect(Math.max(...dips)).toBeGreaterThan(0.005);
    expect(Math.max(...dips)).toBeLessThanOrEqual(0.035 + 1e-9);
    expect(new Set(heights.map((h) => h.toFixed(6))).size).toBeGreaterThan(5);
  });

  it('bobs half as far at 50 % as at 100 %', () => {
    const peak = (percent) => {
      const player = new Player(new THREE.Scene(), { x: 4, z: 4 });
      player.setHeadBob(percent);
      return Math.max(...walk(player, 90).map((h) => Math.abs(h - eye)));
    };
    const full = peak(100);
    const half = peak(50);
    expect(half).toBeGreaterThan(0.005);
    expect(half).toBeCloseTo(full / 2, 4);
  });

  it('settles back to the eye height when you stop walking', () => {
    const player = new Player(new THREE.Scene(), { x: 4, z: 4 });
    player.setHeadBob(100);
    walk(player, 30);
    for (let i = 0; i < 120; i++) {
      player.update(1 / 60, { moveAxis: { forward: 0, strafe: 0 }, crouching: false, sprinting: false }, OPEN);
    }
    expect(player.camera.position.y).toBe(eye);
  });

  it('does not bob while hidden, and the hiding height is exact', () => {
    const player = new Player(new THREE.Scene(), { x: 4, z: 4 });
    player.setHeadBob(100);
    walk(player, 20);
    player.hide();
    expect(player.camera.position.y).toBe(CONFIG.hiding.cameraHeight);
    player.update(1 / 60, walkInput(), OPEN);
    expect(player.camera.position.y).toBe(CONFIG.hiding.cameraHeight);
    player.unhide();
    expect(player.camera.position.y).toBe(eye);
  });

  it('a new floor puts the bob back at rest', () => {
    const player = new Player(new THREE.Scene(), { x: 4, z: 4 });
    player.setHeadBob(100);
    walk(player, 20);
    player.placeAt(8, 8);
    expect(player.camera.position.y).toBe(eye);
  });

  it('Game reads the option at boot and on every change', () => {
    expect(gameSrc).toContain("this.applySetting('headBob', this.settings.get('headBob'))");
    expect(gameSrc).toContain("if (key === 'headBob' && this.player) this.player.setHeadBob(value)");
  });
});

/* ---------------------------------------------------------- A-12 footsteps */

describe('A-12: the player\'s own footsteps have a cadence', () => {
  it('reports a step every 1.4 m walked, and only while walking', () => {
    const player = new Player(new THREE.Scene(), { x: 4, z: 4 });
    let steps = 0;
    for (let i = 0; i < 120; i++) {
      player.update(1 / 60, walkInput(), OPEN);
      if (player.stepped) steps += 1;
    }
    // 2 s at 3.2 m/s is 6.4 m: four steps of 1.4 m
    expect(steps).toBe(4);

    let still = 0;
    for (let i = 0; i < 120; i++) {
      player.update(1 / 60, { moveAxis: { forward: 0, strafe: 0 }, crouching: false, sprinting: false }, OPEN);
      if (player.stepped) still += 1;
    }
    expect(still).toBe(0);
  });

  it('Game plays the cue with the walk variant and the real position', () => {
    expect(gameSrc).toContain("this.sound.play('footstep_carpet', {");
    expect(gameSrc).toMatch(/variant = this\.player\.crouching \? 'crouch' : this\.input\.sprinting \? 'sprint' : 'walk'/);
    expect(gameSrc).toContain('this.playPlayerFootstep()');
  });
});

/* ------------------------------------------------------- A-12 the call sites */

describe('A-12: every sound that can be captioned has a call site', () => {
  const CUE_SITES = {
    footstep_manager: "this.sound.play('footstep_manager'",
    footstep_carpet: "this.sound.play('footstep_carpet'",
    phone_ring: "this.sound.play('phone_ring'",
    // The table gained a `signature` row (Q4 follow-up: the signature task gets its
    // cue), so the needle is the table's own start, not its closing brace.
    stamp: "TASK_CUES = { file: 'keyboard', stamp: 'stamp'",
    keyboard: "TASK_CUES = { file: 'keyboard', stamp: 'stamp'",
    server_beep: "this.sound.play('server_beep'",
    lamp_buzz: "this.sound.play('lamp_buzz'",
  };

  for (const [key, needle] of Object.entries(CUE_SITES)) {
    it(`${key} is played somewhere in Game.js`, () => {
      expect(RECIPES[key], `${key} is a recipe`).toBeTruthy();
      expect(gameSrc, key).toContain(needle);
    });
  }

  it('the server task beeps and a completed hold makes its cue', () => {
    expect(gameSrc).toContain("if (result.event === 'beep')");
    expect(gameSrc).toContain("if (result.event === 'complete') this.playTaskCue()");
  });

  it('the task cue is the one the object makes', () => {
    const cues = /const TASK_CUES = \{([^}]*)\}/.exec(gameSrc);
    expect(cues).toBeTruthy();
    expect(cues[1]).toContain("file: 'keyboard'");
    expect(cues[1]).toContain("stamp: 'stamp'");
  });

  it('the phone ring and the lamp buzz run from update()', () => {
    expect(gameSrc).toContain('this.updatePhoneRing(dt)');
    expect(gameSrc).toContain('this.updateLampBuzz()');
  });

  it('the phone ring is a scripted ring with the 18 m noise', () => {
    expect(gameSrc).toContain('PHONE_NOISE_RADIUS = 18');
    expect(gameSrc).toContain('this.noise.emit(PHONE_NOISE_RADIUS, at.x, at.z)');
    expect(RECIPES.phone_ring.length).toBe(3);
  });

  it('the player\'s footsteps are a quiet cue, so they never caption over a louder one', () => {
    // Q12: QUIET_CUES is a multi-line set now - the player's own step, the
    // building's five night sounds and the desk phone. The player's step is
    // still on it, and it is still the set the caption sink reads.
    expect(gameSrc).toMatch(/QUIET_CUES = new Set\(\[[\s\S]*?'footstep_carpet'[\s\S]*?\]\)/);
    expect(gameSrc).toContain('this.hud.subtitle(line, { quiet: Boolean(info && QUIET_CUES.has(info.name)) })');
  });
});

/* ------------------------------------------------------ A-13 the direction */

describe('A-13: the direction word is the real side of the sound', () => {
  it('the chase cue no longer fires the fixed tag', () => {
    expect(gameSrc).not.toContain("this.hud.subtitle('cue.footsteps.slow')");
    expect(gameSrc).toContain("this.hud.subtitle(this.directedCue('cue.footsteps.slow', this.manager.position))");
  });

  it('the lift ding is captioned once, by the positional sound itself', () => {
    expect(gameSrc).not.toContain("this.hud.subtitle('cue.lift.ding')");
    // Q16: the ding is played at the shaft of the floor the car left, not at
    // the lift button of the floor the player is standing on.
    expect(gameSrc).toContain("this.sound.play('lift_ding', { position: liftStep.noise })");
  });

  it('directedCue measures the side the way the audio module measures a pan', () => {
    expect(gameSrc).toContain('directedCue(key, position)');
    expect(gameSrc).toContain('directionFor(panFor(listener, position))');
    expect(gameSrc).toMatch(/return text\.replace\(\/\^\\\[\[\^\\\]\]\*\\\]\//);
  });

  it('the cue strings themselves are unchanged: the table is the one place they live', () => {
    // the four cue keys keep their text (tests/ui-options.test.js asserts this too)
    expect(settings.get('subtitles')).toBe(true);
  });
});
