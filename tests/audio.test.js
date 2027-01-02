import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { CONFIG } from '../src/config.js';
import { RECIPES, SOUND_KEYS, PRIORITY_ORDER, PRIORITY_CUE, recipeFor } from '../src/audio/recipes.js';
import {
  MIX,
  clamp,
  dbToGain,
  gainToDb,
  duckAmount,
  duckGain,
  rolloffGain,
  playerScaleDb,
  panFor,
  distanceBetween,
  voiceDeviationDb,
  computeGainDb,
  computeGain,
} from '../src/audio/mix.js';
import { subtitleFor, subtitleTable, directionFor } from '../src/audio/subtitles.js';
import { attackDecay, sampleEnvelope } from '../src/audio/envelopes.js';
import { VOICES, hasVoice } from '../src/audio/voices.js';
import { createSound } from '../src/audio/Sound.js';

const audioDir = fileURLToPath(new URL('../src/audio/', import.meta.url));
const read = (name) => readFileSync(audioDir + name, 'utf8');

/* ------------------------------------------------------------------ fakes */

/** A stand-in AudioParam that records what was scheduled on it. */
function fakeParam(value = 0) {
  return {
    value,
    events: [],
    setValueAtTime(v, t) {
      this.value = v;
      this.events.push(['set', v, t]);
      return this;
    },
    linearRampToValueAtTime(v, t) {
      this.value = v;
      this.events.push(['ramp', v, t]);
      return this;
    },
    exponentialRampToValueAtTime(v, t) {
      this.value = v;
      this.events.push(['exp', v, t]);
      return this;
    },
    setValueCurveAtTime(curve, t, d) {
      this.value = curve[curve.length - 1];
      this.events.push(['curve', curve.length, t, d]);
      return this;
    },
    setTargetAtTime(v, t) {
      this.value = v;
      this.events.push(['target', v, t]);
      return this;
    },
    cancelScheduledValues(t) {
      this.events.push(['cancel', t]);
      return this;
    },
  };
}

/** A stand-in AudioContext: the node factory methods, no audio. */
function fakeContext({ state = 'running' } = {}) {
  const nodes = [];
  const node = (extra) => {
    const n = {
      dest: null,
      connect(dest) {
        this.dest = dest;
      },
      disconnect() {
        this.dest = null;
      },
      ...extra,
    };
    nodes.push(n);
    return n;
  };
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    state,
    nodes,
    destination: { connect() {}, disconnect() {} },
    createGain: () => node({ gain: fakeParam(1) }),
    createOscillator: () =>
      node({
        type: 'sine',
        frequency: fakeParam(440),
        started: false,
        stoppedAt: null,
        start(t) {
          this.started = true;
          this.startAt = t;
        },
        stop(t) {
          this.stoppedAt = t;
        },
      }),
    createBufferSource: () =>
      node({
        buffer: null,
        loop: false,
        start() {},
        stop() {},
      }),
    createBiquadFilter: () => node({ type: 'lowpass', frequency: fakeParam(350), Q: fakeParam(1) }),
    createStereoPanner: () => node({ pan: fakeParam(0) }),
    createBuffer(channels, length, rate) {
      const data = new Float32Array(length);
      return { duration: length / rate, length, sampleRate: rate, getChannelData: () => data };
    },
    resume() {
      ctx.state = 'running';
      return Promise.resolve();
    },
    close() {
      ctx.state = 'closed';
      return Promise.resolve();
    },
  };
  return ctx;
}

const gainsOf = (ctx) => ctx.nodes.filter((n) => n.gain);

/** The bus a layer is mixed on: master, duck, then one bus per layer in MIX order. */
const busOf = (ctx, layer) => gainsOf(ctx)[2 + Object.keys(MIX.layers).indexOf(layer)];

/** The gain node of the voice that was just played into a layer's bus. */
const voiceGainOf = (ctx, layer) => {
  const bus = busOf(ctx, layer);
  const panner = ctx.nodes.filter((n) => n.pan && n.dest === bus).pop();
  const target = panner ?? bus;
  return ctx.nodes.filter((n) => n.gain && n.dest === target).pop();
};

/* ----------------------------------------------------------- recipe table */

describe('the recipe table', () => {
  it('lists every sound the design book asks for, and nothing else', () => {
    expect(SOUND_KEYS).toEqual([
      'footstep_manager',
      'caught_sting',
      'footstep_carpet',
      'keyboard',
      'printer',
      'stamp',
      'phone_ring',
      'server_beep',
      'lift_ding',
      'email_chime',
      'hum',
      'lamp_buzz',
      'ambient_bed',
      // Q12: the building's night sounds, in table order after the bed.
      'hvac_hum',
      'rain_glass',
      'printer_far',
      'door_far',
      'lift_ding_far',
      // Q15: the new-mail ping that plays when an email arrives in the panel.
      'new_mail',
      // Q17: the badge reader beside the lift door, when the Manager walks past it.
      'badge_beep',
    ]);
  });

  it('gives every sound a length, a gain, a priority and a subtitle', () => {
    for (const key of SOUND_KEYS) {
      const recipe = RECIPES[key];
      expect(recipe.key, key).toBe(key);
      expect(typeof recipe.name, key).toBe('string');
      expect(recipe.name.length, key).toBeGreaterThan(0);
      expect(typeof recipe.recipe, key).toBe('string');

      expect(Number.isFinite(recipe.length), `${key} length`).toBe(true);
      expect(recipe.length, `${key} length`).toBeGreaterThan(0);
      expect(typeof recipe.looped, `${key} looped`).toBe('boolean');

      expect(Number.isFinite(recipe.gainDb), `${key} gain`).toBe(true);
      expect(recipe.gainDb, `${key} gain`).toBeLessThan(0);

      expect(Number.isInteger(recipe.priority), `${key} priority`).toBe(true);
      expect(recipe.priority, `${key} priority`).toBeGreaterThanOrEqual(1);

      expect(typeof recipe.subtitle, `${key} subtitle`).toBe('string');
      expect(recipe.subtitle.trim().length, `${key} subtitle`).toBeGreaterThan(0);
      // Q4: the wording is also a key in the one string table (tests/audio-subtitles.test.js)
      expect(recipe.subtitleKey, `${key} subtitleKey`).toBe(`sub.${key}`);
    }
  });

  it('is the only place a level is written: each row agrees with MIX.layers', () => {
    for (const key of SOUND_KEYS) {
      const recipe = RECIPES[key];
      expect(Object.keys(MIX.layers), key).toContain(recipe.layer);
      expect(recipe.gainDb, `${key} vs MIX.layers.${recipe.layer}`).toBe(MIX.layers[recipe.layer]);
    }
  });

  it('marks the loops: hum, lamp buzz, phone ring, the ambient bed and Q12\'s air and rain', () => {
    const loops = SOUND_KEYS.filter((key) => RECIPES[key].looped).sort();
    expect(loops).toEqual(['ambient_bed', 'hum', 'hvac_hum', 'lamp_buzz', 'phone_ring', 'rain_glass']);
  });

  it('has a synthesis voice for every row, and no voice without a row', () => {
    for (const key of SOUND_KEYS) expect(hasVoice(key), key).toBe(true);
    expect(Object.keys(VOICES).sort()).toEqual([...SOUND_KEYS].sort());
  });

  it('returns null for an unknown key instead of throwing', () => {
    expect(recipeFor('nope')).toBeNull();
    expect(recipeFor('toString')).toBeNull();
    expect(recipeFor('hum').key).toBe('hum');
  });

  it('puts the Manager\'s footsteps first in the priority order', () => {
    expect(PRIORITY_CUE).toBe('footstep_manager');
    expect(PRIORITY_ORDER[0]).toBe('footstep_manager');
    expect(RECIPES.footstep_manager.priority).toBe(1);
    for (const key of SOUND_KEYS) {
      if (key === PRIORITY_CUE) continue;
      expect(RECIPES[key].priority, key).toBeGreaterThan(RECIPES[PRIORITY_CUE].priority);
    }
  });
});

/* ---------------------------------------------------------- the gain maths */

describe('the gain computation', () => {
  it('mixes nothing louder than the Manager\'s footsteps', () => {
    const loudest = computeGainDb(PRIORITY_CUE);
    expect(loudest).toBe(MIX.layers.manager);
    for (const key of SOUND_KEYS) {
      expect(computeGainDb(key), `${key} at rest`).toBeLessThanOrEqual(loudest);
      expect(computeGainDb(key, { managerDistance: 20 }), `${key} far`).toBeLessThanOrEqual(loudest);
      // A sound played right next to the camera still cannot beat him.
      expect(computeGainDb(key, { distance: 0.1 }), `${key} close`).toBeLessThanOrEqual(loudest);
    }
  });

  it('holds the invariant while the duck is on too', () => {
    const loudest = computeGainDb(PRIORITY_CUE, { managerDistance: 5 });
    expect(loudest).toBe(MIX.layers.manager);
    for (const key of SOUND_KEYS) {
      expect(computeGainDb(key, { managerDistance: 5 }), `${key} ducked`).toBeLessThanOrEqual(loudest);
    }
  });

  it('scales the player\'s footsteps by the noise radius', () => {
    const sprint = computeGain('footstep_carpet', { noiseRadius: CONFIG.noise.sprint });
    const walk = computeGain('footstep_carpet', { noiseRadius: CONFIG.noise.walk });
    const crouch = computeGain('footstep_carpet', { noiseRadius: CONFIG.noise.crouch });
    expect(sprint).toBeCloseTo(dbToGain(MIX.layers.player), 6);
    expect(walk).toBeLessThan(sprint);
    expect(crouch).toBeLessThan(walk);
    // Nothing is quieter than a crouch and nothing is louder than a sprint.
    expect(computeGain('footstep_carpet', { noiseRadius: 50 })).toBeCloseTo(sprint, 6);
    expect(computeGain('footstep_carpet', { noiseRadius: 0 })).toBe(0);
  });

  it('takes the sprint reference radius from CONFIG.noise.sprint', () => {
    expect(MIX.playerRefNoise).toBe(CONFIG.noise.sprint);
  });

  it('rolls off at 1/r past the reference distance and never above unity', () => {
    expect(rolloffGain(0)).toBe(1);
    expect(rolloffGain(MIX.rolloffRef)).toBe(1);
    expect(rolloffGain(MIX.rolloffRef * 2)).toBeCloseTo(0.5, 6);
    expect(rolloffGain(MIX.rolloffRef * 4)).toBeCloseTo(0.25, 6);
    expect(rolloffGain(1e6)).toBe(MIX.rolloffFloor);
    expect(computeGainDb('lift_ding', { distance: 4 })).toBeLessThan(computeGainDb('lift_ding'));
  });

  it('converts dB to a linear gain and back', () => {
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(-6)).toBeCloseTo(0.5012, 4);
    expect(dbToGain(-Infinity)).toBe(0);
    expect(gainToDb(1)).toBe(0);
    expect(gainToDb(0)).toBe(-Infinity);
    expect(gainToDb(dbToGain(-14))).toBeCloseTo(-14, 6);
  });

  it('gives the player\'s scale in dB from the noise radius', () => {
    expect(playerScaleDb(null)).toBe(0);
    expect(playerScaleDb(MIX.playerRefNoise)).toBe(0);
    expect(playerScaleDb(MIX.playerRefNoise / 2)).toBeCloseTo(-6.0206, 3);
    expect(playerScaleDb(0)).toBe(-Infinity);
  });

  it('returns null / 0 for an unknown sound', () => {
    expect(computeGainDb('nope')).toBeNull();
    expect(computeGain('nope')).toBe(0);
    expect(voiceDeviationDb('nope')).toBeNull();
  });
});

/* -------------------------------------------------------------- duck rule */

describe('the duck rule', () => {
  it('ducks inside 12 m and not outside', () => {
    expect(MIX.duckRadius).toBe(12);
    expect(MIX.duckDb).toBe(-6);
    expect(duckAmount(0)).toBe(1);
    expect(duckAmount(12)).toBe(1);
    expect(duckAmount(12.01)).toBe(0);
    expect(duckAmount(30)).toBe(0);
    expect(duckAmount(NaN)).toBe(0);
    expect(duckAmount(undefined)).toBe(0);
  });

  it('takes 6 dB off every other layer when he is within 12 m', () => {
    for (const key of SOUND_KEYS) {
      if (RECIPES[key].layer === 'manager') continue;
      const open = computeGainDb(key);
      const ducked = computeGainDb(key, { managerDistance: 8 });
      expect(ducked - open, key).toBeCloseTo(-6, 6);
    }
  });

  it('leaves the Manager\'s own footsteps alone: he is the duck', () => {
    expect(computeGainDb('footstep_manager', { managerDistance: 1 })).toBe(
      computeGainDb('footstep_manager', { managerDistance: 100 }),
    );
    expect(computeGainDb('footstep_manager', { managerDistance: 1 })).toBe(MIX.layers.manager);
  });

  it('turns the duck into a linear gain for the shared duck bus', () => {
    expect(duckGain(0)).toBe(1);
    expect(duckGain(1)).toBeCloseTo(dbToGain(-6), 6);
    expect(duckGain(1)).toBeLessThan(1);
    expect(duckGain(0.5)).toBeGreaterThan(duckGain(1));
    expect(duckGain(7)).toBe(duckGain(1)); // clamped
  });
});

/* -------------------------------------------------------------- the panning */

describe('positional playback', () => {
  const listener = { x: 0, z: 0, yaw: 0 };

  it('pans by the angle between the camera and the source', () => {
    // yaw 0 looks down -z, so its right is +x.
    expect(panFor(listener, { x: 0, z: -5 })).toBeCloseTo(0, 6);
    expect(panFor(listener, { x: 5, z: 0 })).toBeCloseTo(1, 6);
    expect(panFor(listener, { x: -5, z: 0 })).toBeCloseTo(-1, 6);
    expect(panFor(listener, { x: 5, z: -5 })).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it('turns with the camera', () => {
    const turned = { x: 0, z: 0, yaw: Math.PI / 2 };
    // Facing -x: a source at +x is now behind, a source at -z is to the right.
    expect(panFor(turned, { x: 5, z: 0 })).toBeCloseTo(0, 6);
    expect(panFor(turned, { x: 0, z: -5 })).toBeCloseTo(1, 6);
    expect(panFor({ ...listener, yaw: Math.PI }, { x: 5, z: 0 })).toBeCloseTo(-1, 6);
  });

  it('is centre for a source on top of the listener and clamps to -1..1', () => {
    expect(panFor(listener, { x: 0, z: 0 })).toBe(0);
    expect(panFor(listener, { x: 1000, z: 1 })).toBeLessThanOrEqual(1);
    expect(panFor(listener, { x: -1000, z: 1 })).toBeGreaterThanOrEqual(-1);
    expect(panFor(null, { x: 1, z: 1 })).toBe(0);
  });

  it('measures the horizontal distance', () => {
    expect(distanceBetween(listener, { x: 3, z: 4 })).toBeCloseTo(5, 6);
    expect(distanceBetween(listener, { x: 0, z: 0 })).toBe(0);
    expect(distanceBetween(null, { x: 3, z: 4 })).toBe(0);
  });
});

/* ------------------------------------------------------------- the envelopes */

describe('the envelope maths', () => {
  it('rises over the attack, falls, and is silent at both ends', () => {
    expect(attackDecay(0, 0.2)).toBe(0);
    expect(attackDecay(0.2, 0.2)).toBe(0);
    expect(attackDecay(0.5, 0.2)).toBe(0);
    expect(attackDecay(0.002, 0.2, { attack: 0.004 })).toBeCloseTo(0.5, 6);
    expect(attackDecay(0.004, 0.2, { attack: 0.004 })).toBeCloseTo(1, 6);
    expect(attackDecay(0.1, 0.2, { attack: 0.004 })).toBeLessThan(1);
    expect(attackDecay(0.19, 0.2, { attack: 0.004 })).toBeLessThan(attackDecay(0.1, 0.2, { attack: 0.004 }));
  });

  it('samples a curve that starts and ends at zero and never exceeds 1', () => {
    const curve = sampleEnvelope(0.18, { attack: 0.004, curve: 2 });
    expect(curve.length).toBeGreaterThan(2);
    expect(curve[0]).toBe(0);
    expect(curve[curve.length - 1]).toBe(0);
    const peak = Math.max(...curve);
    expect(peak).toBeLessThanOrEqual(1);
    expect(peak).toBeGreaterThan(0.9);
  });

  it('never produces a NaN, even for a zero-length sound', () => {
    for (const value of sampleEnvelope(0)) expect(Number.isNaN(value)).toBe(false);
    expect(attackDecay(0.1, 0)).toBe(0);
    expect(clamp(5, 0, 1)).toBe(1);
  });
});

/* ------------------------------------------------------------- the subtitles */

describe('the subtitles', () => {
  it('gives every sound a subtitle string, from the same table', () => {
    const table = subtitleTable();
    expect(Object.keys(table).sort()).toEqual([...SOUND_KEYS].sort());
    for (const key of SOUND_KEYS) {
      expect(typeof table[key], key).toBe('string');
      expect(table[key].length, key).toBeGreaterThan(0);
      expect(table[key], key).toBe(RECIPES[key].subtitle);
    }
  });

  it('ships the same strings in subtitles.json as in the table', () => {
    const shipped = JSON.parse(read('subtitles.json'));
    expect(Object.keys(shipped).sort()).toEqual([...SOUND_KEYS].sort());
    expect(Object.keys(shipped).length).toBe(Object.keys(RECIPES).length);
    expect(shipped).toEqual(subtitleTable());
  });

  it('prefixes a positioned sound with its direction', () => {
    expect(subtitleFor('footstep_carpet', { pan: -1 })).toBe('[left] footsteps, slow');
    expect(subtitleFor('footstep_carpet', { pan: 1 })).toBe('[right] footsteps, slow');
    expect(subtitleFor('footstep_carpet', { pan: 0 })).toBe('[centre] footsteps, slow');
    expect(subtitleFor('footstep_manager', { pan: -0.9 })).toBe('[left] footsteps, heavy');
    expect(subtitleFor('footstep_manager', { pan: 0.36 })).toBe('[right] footsteps, heavy');
  });

  it('leaves an unpositioned sound as a bare line', () => {
    expect(subtitleFor('email_chime')).toBe('a new email');
    expect(subtitleFor('email_chime', { pan: null })).toBe('a new email');
    expect(subtitleFor('email_chime', { pan: NaN })).toBe('a new email');
    expect(subtitleFor('lift_ding')).toBe('the lift dings');
  });

  it('uses the footstep variants', () => {
    expect(subtitleFor('footstep_carpet', { variant: 'crouch', pan: 0.9 })).toBe('[right] footsteps, quiet');
    expect(subtitleFor('footstep_carpet', { variant: 'sprint' })).toBe('footsteps, running');
    expect(subtitleFor('footstep_carpet', { variant: 'nope' })).toBe('footsteps, slow');
    expect(subtitleFor('printer', { variant: 'sprint' })).toBe('a printer starts');
  });

  it('has a dead zone so a centred sound is not called left or right', () => {
    expect(directionFor(0)).toBe('centre');
    expect(directionFor(MIX.panDeadZone - 0.01)).toBe('centre');
    expect(directionFor(-MIX.panDeadZone - 0.01)).toBe('left');
    expect(directionFor(MIX.panDeadZone + 0.01)).toBe('right');
    expect(directionFor(undefined)).toBeNull();
  });

  it('returns an empty line for an unknown sound rather than throwing', () => {
    expect(subtitleFor('nope')).toBe('');
  });
});

/* ------------------------------------------------------------ the runtime */

describe('the sound module without a browser', () => {
  it('loads and no-ops in node: no AudioContext, no throw', () => {
    expect(typeof globalThis.AudioContext).toBe('undefined');
    const sound = createSound();
    expect(() => {
      expect(sound.unlock()).toBe(false);
      expect(sound.isUnlocked()).toBe(false);
      const handle = sound.play('server_beep', { position: { x: 2, z: 2 } });
      expect(handle).not.toBeNull();
      expect(handle.playing).toBe(false);
      expect(handle.subtitle).toBe('[right] a server beeps');
      // 2.8 m away: the level is the task layer less the 1/r roll-off.
      expect(handle.gainDb).toBeLessThan(MIX.layers.task);
      expect(sound.play('server_beep').gainDb).toBe(MIX.layers.task);
      expect(sound.play('hum').subtitle).toBe('fluorescent hum');
      expect(sound.play('nope')).toBeNull();
      sound.setHum(0.5);
      sound.setDuck(1);
      sound.setListener({ x: 1, z: 2, yaw: 0.3 });
      sound.stopAll();
      sound.dispose();
      sound.dispose(); // twice is not an error
    }).not.toThrow();
  });

  it('still emits the subtitle when there is no audio to play into', () => {
    const lines = [];
    const sound = createSound({ onSubtitle: (line, info) => lines.push([line, info.name]) });
    sound.play('footstep_manager', { position: { x: 5, z: 0 }, listener: { x: 0, z: 0 } });
    sound.play('email_chime');
    expect(lines).toEqual([
      ['[right] footsteps, heavy', 'footstep_manager'],
      ['a new email', 'email_chime'],
    ]);
  });

  it('survives a broken subtitle sink', () => {
    const sound = createSound({
      onSubtitle: () => {
        throw new Error('hud is gone');
      },
    });
    expect(() => sound.play('hum')).not.toThrow();
  });
});

describe('the sound module with an AudioContext', () => {
  it('unlocks, builds the graph, and never throws on a factory that fails', () => {
    const sound = createSound({
      AudioContext: function Broken() {
        throw new Error('audio is blocked');
      },
    });
    expect(sound.unlock()).toBe(false);
    expect(sound.isUnlocked()).toBe(false);
    expect(sound.play('hum').playing).toBe(false);
    expect(() => sound.dispose()).not.toThrow();
  });

  it('builds one bus per layer, at the MIX level, with the duck bus', () => {
    const ctx = fakeContext();
    const sound = createSound({ context: ctx });
    expect(sound.unlock()).toBe(true);
    expect(sound.isUnlocked()).toBe(true);

    // master, duck, then one bus per layer in MIX order.
    const gains = gainsOf(ctx);
    expect(gains.length).toBe(2 + Object.keys(MIX.layers).length);
    expect(gains[0].gain.value).toBe(1); // master
    expect(gains[1].gain.value).toBe(1); // duck bus, no duck yet
    Object.keys(MIX.layers).forEach((layer, i) => {
      expect(gains[2 + i].gain.value, layer).toBeCloseTo(dbToGain(MIX.layers[layer]), 9);
    });
  });

  it('plays a one-shot at the layer level and pans it', () => {
    const ctx = fakeContext();
    const sound = createSound({ context: ctx, listener: { x: 0, z: 0, yaw: 0 } });
    sound.unlock();
    const handle = sound.play('server_beep', { position: { x: 4, z: 0 } });

    expect(handle.playing).toBe(true);
    expect(sound.voiceCount()).toBe(1);
    expect(handle.pan).toBeCloseTo(1, 6);
    expect(handle.gainDb).toBeCloseTo(MIX.layers.task + gainToDb(rolloffGain(4)), 6);

    const gains = gainsOf(ctx);
    const voiceGain = voiceGainOf(ctx, 'task');
    expect(voiceGain).toBeDefined();
    expect(gains.length).toBeGreaterThan(2 + Object.keys(MIX.layers).length);
    // The bus holds the layer's level; the voice gain holds only the 1/r
    // roll-off for a source 4 m away.
    expect(voiceGain.gain.value).toBeCloseTo(rolloffGain(4), 6);
    const panner = ctx.nodes.find((n) => n.pan);
    expect(panner.pan.value).toBeCloseTo(1, 6);

    handle.stop();
    expect(sound.voiceCount()).toBe(0);
    sound.dispose();
    // The context was handed in by the caller, so it is not ours to close.
    expect(ctx.state).toBe('running');
  });

  it('closes a context it opened itself on dispose', () => {
    const contexts = [];
    const sound = createSound({
      AudioContext: function Fake() {
        const ctx = fakeContext();
        contexts.push(ctx);
        return ctx;
      },
    });
    expect(sound.unlock()).toBe(true);
    expect(sound.isUnlocked()).toBe(true);
    sound.dispose();
    expect(contexts[0].state).toBe('closed');
    expect(sound.isUnlocked()).toBe(false);
    // dispose is idempotent, and unlocking again after it starts a fresh context.
    expect(() => sound.dispose()).not.toThrow();
    expect(sound.unlock()).toBe(true);
    expect(contexts.length).toBe(2);
    sound.dispose();
  });

  it('scales the player\'s footstep voice by the noise radius', () => {
    const ctx = fakeContext();
    const sound = createSound({ context: ctx });
    sound.unlock();

    sound.play('footstep_carpet', { noiseRadius: CONFIG.noise.walk });
    expect(voiceGainOf(ctx, 'player').gain.value).toBeCloseTo(0.5, 6); // 6 m of a 12 m sprint

    sound.play('footstep_carpet', { noiseRadius: CONFIG.noise.sprint });
    expect(voiceGainOf(ctx, 'player').gain.value).toBeCloseTo(1, 6);

    // A player standing still makes no footstep at all.
    const before = gainsOf(ctx).length;
    expect(sound.play('footstep_carpet', { noiseRadius: 0 }).playing).toBe(false);
    expect(gainsOf(ctx).length).toBe(before);
  });

  it('applies the duck to the shared bus and never to the Manager', () => {
    const ctx = fakeContext();
    const sound = createSound({ context: ctx });
    sound.unlock();

    const duckBus = gainsOf(ctx)[1];
    sound.setDuck(duckAmount(5));
    expect(duckBus.gain.value).toBeCloseTo(dbToGain(-6), 6);

    sound.setDuck(duckAmount(30));
    expect(duckBus.gain.value).toBe(1);

    // His own footsteps ride the manager bus, which does not pass the duck.
    const managerBus = gainsOf(ctx)[2];
    expect(managerBus.gain.value).toBeCloseTo(dbToGain(MIX.layers.manager), 9);
    sound.setDuck(1);
    sound.play('footstep_manager', { position: { x: 2, z: 0 } });
    expect(voiceGainOf(ctx, 'manager').gain.value).toBeCloseTo(1, 6);
  });

  it('scales the hum bus with setHum', () => {
    const ctx = fakeContext();
    const sound = createSound({ context: ctx });
    sound.unlock();
    const humBus = gainsOf(ctx)[2 + Object.keys(MIX.layers).indexOf('hum')];

    sound.setHum(0.5);
    expect(humBus.gain.value).toBeCloseTo(dbToGain(MIX.layers.hum) * 0.5, 9);
    sound.setHum(0);
    expect(humBus.gain.value).toBe(0);
    sound.setHum(1);
    expect(humBus.gain.value).toBeCloseTo(dbToGain(MIX.layers.hum), 9);
  });

  it('keeps one loop per key and stops every voice on stopAll', () => {
    const ctx = fakeContext();
    const sound = createSound({ context: ctx });
    sound.unlock();

    sound.play('hum');
    sound.play('hum');
    sound.play('ambient_bed');
    expect(sound.voiceCount()).toBe(2);

    sound.play('server_beep');
    sound.play('lift_ding');
    expect(sound.voiceCount()).toBe(4);

    sound.stopAll();
    expect(sound.voiceCount()).toBe(0);
    expect(() => sound.stopAll()).not.toThrow();
  });

  it('steals the lowest-priority voice when the voice budget is full', () => {
    const ctx = fakeContext();
    const sound = createSound({ context: ctx, maxVoices: 2 });
    sound.unlock();

    sound.play('email_chime'); // priority 5
    sound.play('lift_ding'); // priority 5
    expect(sound.voiceCount()).toBe(2);

    // The priority cue always gets in.
    expect(sound.play('footstep_manager').playing).toBe(true);
    expect(sound.voiceCount()).toBe(2);

    // Nothing outranks him, so his voice is never the one dropped.
    sound.play('hum'); // a loop is never stolen
    expect(sound.voiceCount()).toBe(3);
  });

  it('stops every sound when the context is suspended, without throwing', () => {
    const ctx = fakeContext({ state: 'suspended' });
    const sound = createSound({ context: ctx });
    expect(sound.unlock()).toBe(true);
    expect(ctx.state).toBe('running');
    ctx.state = 'suspended';
    expect(() => sound.play('printer')).not.toThrow();
    expect(ctx.state).toBe('running'); // play() nudges a suspended context
  });

  it('makes every voice from oscillators and noise: no audio file ships', () => {
    const files = readdirSync(audioDir);
    expect(files.filter((f) => /\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i.test(f))).toEqual([]);

    for (const file of files.filter((f) => f.endsWith('.js'))) {
      const source = read(file);
      expect(source, file).not.toMatch(/new Audio\(/);
      expect(source, file).not.toMatch(/decodeAudioData/);
      expect(source, file).not.toMatch(/\.(mp3|wav|ogg|m4a|flac)['"`]/);
      expect(source, file).not.toMatch(/fetch\(/);
    }
  });

  it('reads no level literal outside the mix table: no .volume anywhere', () => {
    for (const file of readdirSync(audioDir).filter((f) => f.endsWith('.js'))) {
      expect(read(file), file).not.toMatch(/\.volume\b/);
    }
    // ...and the only dB numbers are in MIX.layers and the recipe rows.
    const mixSource = read('mix.js');
    const layers = mixSource.slice(mixSource.indexOf('layers:'), mixSource.indexOf('duckDb'));
    expect(layers).toMatch(/manager: -6/);
    expect(layers).toMatch(/player: -14/);
    expect(layers).toMatch(/task: -8/);
    expect(layers).toMatch(/interface: -12/);
    expect(layers).toMatch(/hum: -24/);
    expect(layers).toMatch(/ambient: -30/);
  });

  it('plays each of Q12\'s five night voices on the night bus without throwing', () => {
    const ctx = fakeContext();
    const sound = createSound({ context: ctx });
    sound.unlock();
    const night = ['hvac_hum', 'rain_glass', 'printer_far', 'door_far', 'lift_ding_far'];
    for (const key of night) {
      const handle = sound.play(key, { position: { x: 4, z: 0 } });
      expect(handle, key).toBeTruthy();
      expect(handle.playing, `${key} is sounding`).toBe(true);
      // the voice's own gain node hangs off the night bus (or its panner)
      expect(voiceGainOf(ctx, 'night'), `${key} voice gain`).toBeTruthy();
    }
    // the two loops run once each, the three one-shots are their own voices
    expect(sound.voiceCount()).toBe(night.length);
    sound.stopAll();
    expect(sound.voiceCount()).toBe(0);
    sound.dispose();
  });

  it('never lets a level be set per call site in Sound.js', () => {
    const source = read('Sound.js');
    // The only gain writes are to buses and voice gain nodes, from MIX.
    expect(source).toMatch(/dbToGain\(MIX\.layers/);
    expect(source).toMatch(/duckGain\(duckLevel\)/);
    expect(source).not.toMatch(/gain\.value\s*=\s*0?\.\d/);
  });
});

/* --------------------------------------------------------------- the spy */

describe('the subtitle callback', () => {
  it('fires once per play, with the sound key', () => {
    const ctx = fakeContext();
    const onSubtitle = vi.fn();
    const sound = createSound({ context: ctx, onSubtitle });
    sound.unlock();
    sound.play('lift_ding', { position: { x: -3, z: 0 } });
    expect(onSubtitle).toHaveBeenCalledTimes(1);
    expect(onSubtitle).toHaveBeenCalledWith('[left] the lift dings', { name: 'lift_ding', subtitle: '[left] the lift dings' });
    sound.dispose();
  });
});
