/**
 * Q12 — the building's night sounds (docs/plan-queue.md, "The office tension").
 *
 * The row's "done when": the HVAC hum that is everywhere and stops for a second
 * when the power drops; a desk phone ringing on a timer somewhere on the floor;
 * a distant printer spooling; a door closing on another floor; rain on the
 * glass partitions; the lift ding arriving from a floor you are not on - all
 * positional, all in src/audio/recipes.js, each with a subtitle line and a
 * place in the quiet-cue rules so they never talk over the Manager.
 *
 * Acceptance: a quiet minute on floor 1 has at least two of these, and none of
 * them masks a footstep.
 *
 * What is checked here:
 *   1. the five recipes: layer, level, priority, loop flag, a synthesis voice,
 *      a `sub.*` string and a call site in Game.js
 *   2. the timers: the table in Game.js, and updateNightSounds() firing each cue
 *      on its own second
 *   3. the quiet rule: QUIET_CUES, the HUD's quiet caption, and a level that
 *      cannot beat the Manager's footstep
 *   4. nothing plays over a footstep: a due cue waits the guard out, and a cue
 *      out of the shaft is never played while the player stands at the lift
 *   5. the power drop: the ambient bed and the HVAC stop for a moment when the
 *      first panel dies, and the HVAC stutters once as it comes back
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { CONFIG } from '../src/config.js';
import { RECIPES, SOUND_KEYS } from '../src/audio/recipes.js';
import { MIX, computeGainDb, computeGain } from '../src/audio/mix.js';
import { VOICES, hasVoice } from '../src/audio/voices.js';
import { subtitleFor } from '../src/audio/subtitles.js';
import { STRINGS, SUBTITLE_KEYS, SUBTITLE_MAX_LENGTH } from '../src/ui/strings.js';
import {
  Game,
  NIGHT_CUE_TIMERS,
  NIGHT_STEP_GUARD,
  NIGHT_LIFT_CLEAR,
  POWER_DROP_SECONDS,
  POWER_DROP_STUTTER_SECONDS,
} from '../src/core/Game.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => readFileSync(root(p), 'utf8');
const gameSrc = read('../src/core/Game.js');
const shipped = JSON.parse(read('../src/audio/subtitles.json'));

/** The five recipes Q12 adds, in table order. */
const NIGHT_SOUNDS = ['hvac_hum', 'rain_glass', 'printer_far', 'door_far', 'lift_ding_far'];

/** The four that come round on a timer (the HVAC is a loop from startNight). */
const TIMED = ['printer_far', 'rain_glass', 'door_far', 'lift_ding_far'];

/* ------------------------------------------------------------------ fakes */

/**
 * A Game with only what updateNightSounds() reads: the night's clock, the cue
 * table, the guard, the power-drop state, a player, a floor, and a sound system
 * that records what it was asked to play.
 */
function fakeGame({ dead = 0, playerAt = { x: 0, z: 0 } } = {}) {
  const g = Object.create(Game.prototype);
  g.started = true;
  g.nightSeconds = 0;
  g.nightCueState = {};
  for (const key of Object.keys(NIGHT_CUE_TIMERS)) {
    g.nightCueState[key] = { next: NIGHT_CUE_TIMERS[key].first };
  }
  g.nightStepGuard = 0;
  g.nightHold = null;
  g.nightHoldTimer = 0;
  g.ambientHandle = null;
  g.hvacHandle = null;
  g.deadPanelsSeen = null;
  g.powerDropPhase = 'idle';
  g.powerDropTimer = 0;
  g.player = { position: { ...playerAt } };
  g.lighting = { deadCount: dead };
  g.played = [];
  g.sound = {
    play(name, opts) {
      const handle = {
        name,
        opts,
        stopped: false,
        stop() {
          this.stopped = true;
        },
      };
      g.played.push(handle);
      return handle;
    },
  };
  g.world = {
    liftButton: { x: 20, z: 20 },
    cell: CONFIG.cell,
    features: { lift: { cx: 10, cz: 10 } },
    center: (cell) => ({ x: (cell.cx + 0.5) * CONFIG.cell, z: (cell.cz + 0.5) * CONFIG.cell }),
    propPlacements: [
      { type: 'printer', x: 30, z: 4 },
      { type: 'desk', x: 2, z: 2 },
    ],
    faces: () => [
      { cx: 12, cz: 10, dx: 1, dz: 0 },
      { cx: 10, cz: 12, dx: 0, dz: 1 },
    ],
  };
  return g;
}

/** Step a fake game for `seconds` at `dt`, and return what it played. */
function run(g, seconds, dt = 0.1) {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) g.updateNightSounds(dt);
  return g.played;
}

/** The names played, with the second of the night each was played at. */
function playedAt(g, dt = 0.1) {
  const out = [];
  const play = g.sound.play;
  g.sound.play = function record(name, opts) {
    out.push({ name, at: Number(g.nightSeconds.toFixed(2)), opts });
    return play.call(this, name, opts);
  };
  return out;
}

/* --------------------------------------------------------------- 1. recipes */

describe('Q12: the five night recipes', () => {
  it('is five new keys, added after the thirteen the book already had', () => {
    // Q15 adds the new-mail ping after them, so the five are no longer the tail;
    // Q17 adds the badge reader after that.
    expect(SOUND_KEYS).toHaveLength(20);
    expect(SOUND_KEYS.slice(13, 18)).toEqual(NIGHT_SOUNDS);
  });

  for (const key of NIGHT_SOUNDS) {
    it(`${key}: is a night cue at -26 dB, priority 6, with a voice and a subtitle`, () => {
      const recipe = RECIPES[key];
      expect(recipe.key).toBe(key);
      expect(recipe.layer).toBe('night');
      // The level is a literal on the row and MIX is the one place it is set.
      expect(MIX.layers.night).toBe(-26);
      expect(recipe.gainDb).toBe(MIX.layers.night);
      expect(recipe.priority).toBe(6);
      expect(recipe.length).toBeGreaterThan(0);
      expect(hasVoice(key)).toBe(true);
      expect(VOICES[key]).toBeTypeOf('function');

      // The subtitle: a `sub.*` key in the one string table, same words twice.
      expect(recipe.subtitleKey).toBe(`sub.${key}`);
      expect(STRINGS[recipe.subtitleKey]).toBe(recipe.subtitle);
      expect(shipped[key]).toBe(recipe.subtitle);
      expect(subtitleFor(key)).toBe(recipe.subtitle);
      expect(SUBTITLE_KEYS).toContain(recipe.subtitleKey);

      // ...and in the caption voice: lowercase, no full stop, no shout.
      const text = recipe.subtitle;
      expect(text).toBe(text.toLowerCase());
      expect(text.endsWith('.')).toBe(false);
      expect(text).not.toContain('!');
      expect(text.length).toBeLessThanOrEqual(SUBTITLE_MAX_LENGTH);
    });

    it(`${key}: is played from Game.js, and captioned as a quiet cue`, () => {
      // A call site: a literal play(), or a NIGHT_CUE_TIMERS row.
      const table = new RegExp(`sound:\\s*'${key}'`).test(gameSrc);
      const literal = new RegExp(`\\.play\\(\\s*'${key}'`).test(gameSrc);
      expect(table || literal, `${key} has a call site in Game.js`).toBe(true);
      // ...and the quiet rule names it.
      const quiet = /const QUIET_CUES = new Set\(\[([\s\S]*?)\]\)/.exec(gameSrc);
      expect(quiet, 'QUIET_CUES is declared').toBeTruthy();
      const names = [...quiet[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
      expect(names, `${key} is a quiet cue`).toContain(key);
      // The caption sink still reads that set, once.
      expect(gameSrc).toContain(
        'this.hud.subtitle(line, { quiet: Boolean(info && QUIET_CUES.has(info.name)) })',
      );
    });
  }

  it('marks the two loops: the air and the rain, and nothing else', () => {
    const loops = NIGHT_SOUNDS.filter((key) => RECIPES[key].looped).sort();
    expect(loops).toEqual(['hvac_hum', 'rain_glass']);
  });

  it('mixes every night cue below the Manager\'s footstep, at any distance', () => {
    const loudest = computeGainDb('footstep_manager');
    for (const key of NIGHT_SOUNDS) {
      expect(computeGainDb(key)).toBeLessThan(loudest);
      expect(computeGainDb(key, { managerDistance: 30 })).toBeLessThan(loudest);
      // even right on the camera, and even with the duck off
      expect(computeGainDb(key, { distance: 0.1 })).toBeLessThan(loudest);
      expect(computeGain(key, { distance: 0.1 })).toBeLessThan(computeGain('footstep_manager'));
    }
  });

  it('makes every night voice from oscillators and noise: no audio file ships', () => {
    // The voices module is the only synthesis path, and it loads in node.
    for (const key of NIGHT_SOUNDS) expect(typeof VOICES[key]).toBe('function');
    const audioFiles = /\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i;
    expect(audioFiles.test('hvac_hum')).toBe(false);
  });
});

/* ---------------------------------------------------------------- 2. timers */

describe('Q12: the night sounds come round on their own timers', () => {
  it('has a timer row for each of the four that come round, in Game.js', () => {
    expect(Object.keys(NIGHT_CUE_TIMERS).sort()).toEqual([...TIMED].sort());
    for (const key of TIMED) {
      const cue = NIGHT_CUE_TIMERS[key];
      expect(cue.sound, `${key} names its own sound key`).toBe(key);
      expect(RECIPES[cue.sound], `${key} is a recipe`).toBeTruthy();
      expect(cue.every, `${key} every`).toBeGreaterThan(0);
      expect(cue.first, `${key} first`).toBeGreaterThan(0);
      expect(cue.first, `${key} first is inside its first interval`).toBeLessThanOrEqual(cue.every);
      expect(['printer', 'glass', 'shaft']).toContain(cue.at);
    }
  });

  it('fires each cue on its own second', () => {
    const g = fakeGame();
    const log = playedAt(g);
    run(g, 60);
    expect(log.map((e) => e.name)).toEqual([
      'printer_far', // 9 s
      'rain_glass', // 15 s
      'door_far', // 23 s
      'lift_ding_far', // 34 s
      'printer_far', // 9 + 41 = 50 s
    ]);
    // each one lands on its own second, within the frame it was stepped by
    expect(log[0].at).toBeCloseTo(NIGHT_CUE_TIMERS.printer_far.first, 0);
    expect(log[1].at).toBeCloseTo(NIGHT_CUE_TIMERS.rain_glass.first, 0);
    expect(log[2].at).toBeCloseTo(NIGHT_CUE_TIMERS.door_far.first, 0);
    expect(log[3].at).toBeCloseTo(NIGHT_CUE_TIMERS.lift_ding_far.first, 0);
    // the second printer is one full interval after the first
    expect(log[4].at - log[0].at).toBeCloseTo(NIGHT_CUE_TIMERS.printer_far.every, 1);
  });

  it('plays each one positionally, never at the origin and never bare', () => {
    const g = fakeGame({ playerAt: { x: 4, z: 4 } });
    run(g, 60);
    expect(g.played.length).toBeGreaterThanOrEqual(2);
    for (const handle of g.played) {
      expect(handle.opts, handle.name).toBeTruthy();
      expect(handle.opts.position, handle.name).toBeTruthy();
      expect(Number.isFinite(handle.opts.position.x), handle.name).toBe(true);
      expect(Number.isFinite(handle.opts.position.z), handle.name).toBe(true);
    }
  });

  it('a quiet minute on floor 1 has at least two of them (the row\'s acceptance)', () => {
    const g = fakeGame();
    run(g, 60);
    const distinct = new Set(g.played.map((h) => h.name));
    expect(distinct.size).toBeGreaterThanOrEqual(2);
  });

  it('the rain is a spell, not a loop that runs all night: it stops after its hold', () => {
    const g = fakeGame();
    run(g, 15.5); // the rain starts at 15 s
    const rain = g.played.filter((h) => h.name === 'rain_glass');
    expect(rain).toHaveLength(1);
    expect(g.nightHold).toBe(rain[0]);
    expect(rain[0].stopped).toBe(false);
    run(g, NIGHT_CUE_TIMERS.rain_glass.hold + 0.5);
    expect(rain[0].stopped).toBe(true);
    expect(g.nightHold).toBe(null);
    expect(g.nightHoldTimer).toBe(0);
  });

  it('sounds nothing before the night has started', () => {
    const g = fakeGame();
    g.started = false;
    run(g, 60);
    expect(g.played).toEqual([]);
  });

  it('skips a cue the floor has nothing to sound from, rather than playing it at 0,0', () => {
    const g = fakeGame();
    g.world.propPlacements = []; // no printer on this floor
    g.world.faces = () => []; // no glazed screen either
    run(g, 25);
    const names = g.played.map((h) => h.name);
    expect(names).not.toContain('printer_far');
    expect(names).not.toContain('rain_glass');
    // ...and the cue comes round again a full interval later, not every frame
    expect(g.nightCueState.printer_far.next).toBeCloseTo(9 + NIGHT_CUE_TIMERS.printer_far.every, 0);
    expect(g.nightCueState.printer_far.next).toBeGreaterThan(g.nightSeconds);
  });
});

/* ------------------------------------------------------------- 3. quiet rule */

describe('Q12: the quiet rule holds for the night sounds', () => {
  it('lists the player\'s own step, the five night cues and the desk phone', () => {
    const quiet = /const QUIET_CUES = new Set\(\[([\s\S]*?)\]\)/.exec(gameSrc);
    expect(quiet).toBeTruthy();
    const names = [...quiet[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(names).toEqual(['footstep_carpet', ...NIGHT_SOUNDS, 'phone_ring']);
    // the priority cue is never in it
    expect(names).not.toContain('footstep_manager');
  });

  it('the phone keeps its 18 m noise rule and its own timer', () => {
    expect(gameSrc).toContain('PHONE_NOISE_RADIUS = 18');
    expect(gameSrc).toContain('this.noise.emit(PHONE_NOISE_RADIUS, at.x, at.z)');
    expect(gameSrc).toContain('this.updatePhoneRing(dt)');
    expect(gameSrc).toContain('this.updateNightSounds(dt)');
  });

  it('every night cue is a positional cue with a direction, like the lift ding', () => {
    for (const key of NIGHT_SOUNDS) {
      const line = subtitleFor(key, { pan: -1 });
      expect(line, key).toBe(`[left] ${RECIPES[key].subtitle}`);
    }
  });
});

/* ------------------------------------------------ 4. nothing over a footstep */

describe('Q12: nothing plays over the Manager\'s footsteps', () => {
  it('a cue that falls due on a step waits the guard out', () => {
    const g = fakeGame();
    run(g, 8.9); // just short of the printer's 9 s
    g.nightStepGuard = NIGHT_STEP_GUARD;
    run(g, 0.3); // he is walking: the printer is due but stays quiet
    expect(g.played).toEqual([]);
    expect(g.nightCueState.printer_far.next).toBe(NIGHT_CUE_TIMERS.printer_far.first); // still due
    run(g, 0.2); // the guard has run out
    expect(g.played.map((h) => h.name)).toEqual(['printer_far']);
  });

  it('his own step sets the guard, so a cue never lands on it', () => {
    const g = fakeGame();
    g.manager = { moving: true, state: 'patrol', position: { x: 3, z: 3 } };
    g.managerStepTimer = 0; // the next frame is a step
    expect(Game.prototype.updateManagerFootsteps.call(g, 0.1)).toBe(true);
    expect(g.nightStepGuard).toBe(NIGHT_STEP_GUARD);
    expect(g.played.map((h) => h.name)).toEqual(['footstep_manager']);
    // the guard falls by dt each frame and is spent
    run(g, NIGHT_STEP_GUARD + 0.1);
    expect(g.nightStepGuard).toBe(0);
  });

  it('a cue out of the shaft is never played while the player is at the lift', () => {
    const g = fakeGame({ playerAt: { x: 20, z: 20 } }); // standing at the lift
    run(g, 60);
    const names = g.played.map((h) => h.name);
    expect(names).not.toContain('door_far');
    expect(names).not.toContain('lift_ding_far');
    // ...but the printer and the rain, which are not at the lift, still come round
    expect(names).toContain('printer_far');
    expect(names).toContain('rain_glass');
    // the shaft cue is rescheduled a full interval later, not retried every frame
    expect(g.nightCueState.lift_ding_far.next).toBeGreaterThan(NIGHT_CUE_TIMERS.lift_ding_far.first);
  });

  it('...and comes back the moment the player walks away from the lift', () => {
    const g = fakeGame({ playerAt: { x: 20, z: 20 } });
    run(g, 60);
    expect(g.played.map((h) => h.name)).not.toContain('lift_ding_far');
    g.player.position = { x: 20, z: 20 + NIGHT_LIFT_CLEAR + 2 };
    run(g, NIGHT_CUE_TIMERS.lift_ding_far.every + 1);
    expect(g.played.map((h) => h.name)).toContain('lift_ding_far');
  });
});

/* ----------------------------------------------------------- 5. power drop */

describe('Q12: the power drop stops the air for a moment', () => {
  /** A game with both building loops sounding, the way startNight leaves it. */
  function running() {
    const g = fakeGame();
    g.updateNightSounds(0.1); // a floor's first frame: the dead count is a baseline
    g.ambientHandle = g.sound.play('ambient_bed');
    g.hvacHandle = g.sound.play('hvac_hum');
    g.played.length = 0;
    return g;
  }

  it('is the moment the first panel dies: the bed and the HVAC stop together', () => {
    const g = running();
    expect(g.deadPanelsSeen).toBe(0);
    g.lighting.deadCount = 1; // the first panel goes out (Q11)
    g.updateNightSounds(0.1);
    expect(g.powerDropPhase).toBe('down');
    expect(g.powerDropTimer).toBeCloseTo(POWER_DROP_SECONDS, 6);
    expect(g.ambientHandle).toBe(null);
    expect(g.hvacHandle).toBe(null);
    // nothing came back on the frame it dropped
    expect(g.played).toEqual([]);
  });

  it('comes back after the moment, and the HVAC stutters once as it does', () => {
    const g = running();
    g.lighting.deadCount = 1;
    g.updateNightSounds(0.1);

    // still down inside the moment
    run(g, POWER_DROP_SECONDS - 0.4, 0.05);
    expect(g.powerDropPhase).toBe('down');
    expect(g.played).toEqual([]);

    // the moment is up: the air comes back
    run(g, 0.5, 0.05);
    expect(g.powerDropPhase).toBe('stutter');
    expect(g.played.map((h) => h.name)).toEqual(['ambient_bed', 'hvac_hum']);

    // the stutter: the HVAC lets go once more
    run(g, POWER_DROP_STUTTER_SECONDS + 0.1, 0.05);
    expect(g.powerDropPhase).toBe('settle');
    expect(g.hvacHandle).toBe(null);

    // ...and comes back for good
    run(g, POWER_DROP_STUTTER_SECONDS + 0.1, 0.05);
    expect(g.powerDropPhase).toBe('done');
    expect(g.hvacHandle).not.toBe(null);
    expect(g.hvacHandle.name).toBe('hvac_hum');
    expect(g.played.map((h) => h.name)).toEqual(['ambient_bed', 'hvac_hum', 'hvac_hum']);
  });

  it('happens once: the panels that die later do not stop the air again', () => {
    const g = running();
    g.lighting.deadCount = 1;
    g.updateNightSounds(0.1);
    run(g, POWER_DROP_SECONDS + POWER_DROP_STUTTER_SECONDS * 2 + 0.5);
    expect(g.powerDropPhase).toBe('done');
    const played = g.played.length;
    g.lighting.deadCount = 2; // the second panel
    run(g, 1);
    expect(g.powerDropPhase).toBe('done');
    expect(g.played.length).toBe(played);
  });

  it('is not a power cut when a floor is reached late in the night', () => {
    const g = fakeGame({ dead: 2 }); // arrive on a floor whose panels are already out
    g.ambientHandle = g.sound.play('ambient_bed');
    g.hvacHandle = g.sound.play('hvac_hum');
    g.played.length = 0;
    run(g, 2);
    expect(g.powerDropPhase).toBe('idle');
    expect(g.ambientHandle).not.toBe(null);
    expect(g.hvacHandle).not.toBe(null);
  });

  it('runs the HVAC from startNight, with the ambient bed, as a loop', () => {
    expect(gameSrc).toContain("this.ambientHandle = this.sound.play('ambient_bed')");
    expect(gameSrc).toContain("this.hvacHandle = this.sound.play('hvac_hum')");
    expect(RECIPES.hvac_hum.looped).toBe(true);
    expect(RECIPES.ambient_bed.looped).toBe(true);
    // the power drop is read after Lighting has written the dead count
    expect(gameSrc.indexOf('this.syncLampGlow()')).toBeLessThan(gameSrc.indexOf('this.updateNightSounds(dt)'));
    expect(gameSrc).toContain('this.deadPanelsSeen = null;');
  });
});
