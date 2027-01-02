/**
 * R6 — silence the building's loops while the pause screen is up
 * (docs/plan-queue.md, Queue 2, R6).
 *
 * The row: "the ambient bed, the HVAC and the rain keep sounding under the
 * pause screen. Duck or stop the building's loops on pause and bring them back
 * on resume."
 *
 * The fix: on pause the three loops the building keeps running - ambient_bed,
 * hvac_hum, rain_glass - are faded to silence on their own voice gain node and
 * come back to exactly the level they had on resume. They are ducked, not
 * stopped: the source keeps running, so a loop paused mid-cycle resumes
 * mid-cycle. Nothing else in the mix changes on a pause: the Manager's
 * footsteps, the fluorescent hum, the phone ring and every one-shot cue sound
 * under the pause screen exactly as they do without it.
 *
 * What is checked here:
 *   1. the mix table names the three loops, and they really are loops
 *   2. the bug: before the hold, all three are sounding at full level
 *   3. the pause silences them and the resume restores each to exactly its level
 *   4. nothing else moves: the Manager, the hum, the phone, the one-shots
 *   5. a loop paused mid-cycle is not restarted, and a loop started while the
 *      screen is up stays silent until the resume
 *   6. a loop that is already silent stays silent on resume (the power drop,
 *      a rain spell that ended)
 *   7. the pause path in Game.js: hud.onPause / hud.onResume hold and release
 *      the loops, and nothing on that path calls stopAll
 *   8. a pause during the opening move and a pause during the caught cut both
 *      hold and release the loops and leave that state untouched
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { RECIPES } from '../src/audio/recipes.js';
import {
  MIX,
  PAUSE_LOOPS,
  isPauseLoop,
  dbToGain,
  rolloffGain,
  gainToDb,
} from '../src/audio/mix.js';
import { createSound } from '../src/audio/Sound.js';
import { Game } from '../src/core/Game.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => readFileSync(root(p), 'utf8');
const gameSrc = read('../src/core/Game.js');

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

/**
 * A stand-in AudioContext: the node factory methods, no audio. Unlike the fake
 * in audio.test.js it keeps a list of the buffer sources and oscillators, so a
 * test can say whether a loop was stopped and restarted or left running.
 */
function fakeContext() {
  const nodes = [];
  const sources = [];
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
  const source = (extra) =>
    node({
      started: false,
      startAt: null,
      stopAt: null,
      stopCalls: 0,
      start(t) {
        this.started = true;
        this.startAt = t;
      },
      stop(t) {
        this.stopCalls += 1;
        this.stopAt = t;
      },
      ...extra,
    });
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    state: 'running',
    nodes,
    sources,
    destination: { connect() {}, disconnect() {} },
    createGain: () => node({ gain: fakeParam(1) }),
    createOscillator: () => {
      const o = source({ type: 'sine', frequency: fakeParam(440) });
      sources.push(o);
      return o;
    },
    createBufferSource: () => {
      const s = source({ buffer: null, loop: false });
      sources.push(s);
      return s;
    },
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

/** A sound system with a fake context, unlocked and ready. */
function liveSound() {
  const ctx = fakeContext();
  const sound = createSound({ context: ctx, listener: { x: 0, z: 0, yaw: 0 } });
  sound.unlock();
  return { ctx, sound };
}

/**
 * Play a cue and hand back the voice's own gain param (the node Sound.js puts
 * the per-voice level on - the first gain node the call creates).
 */
function playTracked(sound, ctx, name, opts) {
  const mark = ctx.nodes.length;
  const handle = sound.play(name, opts);
  const created = ctx.nodes.slice(mark);
  const voice = created.find((n) => n.gain);
  return { handle, voice, gain: voice ? voice.gain : null, created };
}

/** A Game-shaped object: only what the pause wiring reads. */
function fakeGame(sound, extra = {}) {
  const g = Object.create(Game.prototype);
  g.sound = sound;
  return Object.assign(g, extra);
}

/** The three loops the pause screen holds, in mix-table order. */
const LOOPS = ['ambient_bed', 'hvac_hum', 'rain_glass'];

/* ------------------------------------------------------------ the mix table */

describe('R6 — the loops the pause screen holds', () => {
  it('names the ambient bed, the HVAC and the rain, and nothing else', () => {
    expect([...PAUSE_LOOPS]).toEqual(LOOPS);
    expect(Object.isFrozen(PAUSE_LOOPS)).toBe(true);
  });

  it('every key in the table is a real looped recipe', () => {
    for (const key of PAUSE_LOOPS) {
      expect(RECIPES[key], key).toBeTruthy();
      expect(RECIPES[key].looped, `${key} is a loop`).toBe(true);
    }
    // ...and the loops that are NOT the building's own air are left alone.
    for (const key of ['hum', 'lamp_buzz', 'phone_ring']) {
      expect(RECIPES[key].looped, `${key} is a loop`).toBe(true);
      expect(isPauseLoop(key), `${key} is not held`).toBe(false);
    }
    expect(isPauseLoop('footstep_manager')).toBe(false);
    expect(isPauseLoop('door_far')).toBe(false);
    expect(isPauseLoop('nonsense')).toBe(false);
  });

  it('gives the pause fade a short time in the mix, not a literal in Sound.js', () => {
    expect(MIX.pauseFade).toBeGreaterThan(0);
    expect(MIX.pauseFade).toBeLessThanOrEqual(0.2);
  });
});

/* ------------------------------------------------------------------ the bug */

describe('R6 — the bug the row describes', () => {
  it('before the hold, the ambient bed, the HVAC and the rain are all sounding', () => {
    const { ctx, sound } = liveSound();
    const bed = playTracked(sound, ctx, 'ambient_bed');
    const hvac = playTracked(sound, ctx, 'hvac_hum');
    const rain = playTracked(sound, ctx, 'rain_glass', { position: { x: 4, z: 0 } });

    for (const [name, p] of [['ambient_bed', bed], ['hvac_hum', hvac], ['rain_glass', rain]]) {
      expect(p.gain, `${name} has a voice gain`).toBeTruthy();
      expect(p.gain.value, `${name} is sounding`).toBeGreaterThan(0);
    }
    // The bed and the HVAC are at full voice level; the rain is rolled off by
    // its distance - 4 m, so half.
    expect(bed.gain.value).toBeCloseTo(1, 6);
    expect(hvac.gain.value).toBeCloseTo(1, 6);
    expect(rain.gain.value).toBeCloseTo(rolloffGain(4), 6);
    expect(sound.voiceCount()).toBe(3);
  });

  it('the pause screen silences all three of them', () => {
    const { ctx, sound } = liveSound();
    const bed = playTracked(sound, ctx, 'ambient_bed');
    const hvac = playTracked(sound, ctx, 'hvac_hum');
    const rain = playTracked(sound, ctx, 'rain_glass', { position: { x: 4, z: 0 } });

    const game = fakeGame(sound);
    game.holdBuildingLoops(true);

    expect(sound.isPaused()).toBe(true);
    expect(bed.gain.value, 'ambient bed').toBe(0);
    expect(hvac.gain.value, 'hvac hum').toBe(0);
    expect(rain.gain.value, 'rain on the glass').toBe(0);

    // Ducked, not stopped: the voices are still there, so the resume is exact
    // and the loop never restarts.
    expect(sound.voiceCount()).toBe(3);
    expect(bed.voice.dest, 'still wired to its bus').toBe(busOf(ctx, 'ambient'));
    expect(hvac.voice.dest).toBe(busOf(ctx, 'night'));
    expect(rain.voice.dest, 'the panner').toBeTruthy();
  });

  it('the resume restores each loop to exactly the level it had', () => {
    const { ctx, sound } = liveSound();
    const bed = playTracked(sound, ctx, 'ambient_bed');
    const hvac = playTracked(sound, ctx, 'hvac_hum');
    // The rain is rolled off by its distance, so "exactly" is a real number and
    // not just the 1 the bed and the HVAC come in at.
    const rain = playTracked(sound, ctx, 'rain_glass', { position: { x: 4, z: 0 } });
    expect(rain.gain.value).toBeLessThan(1);

    const before = {
      ambient_bed: bed.gain.value,
      hvac_hum: hvac.gain.value,
      rain_glass: rain.gain.value,
    };
    const game = fakeGame(sound);

    game.holdBuildingLoops(true);
    for (const key of LOOPS) expect(sound.voiceCount()).toBe(3);
    game.holdBuildingLoops(false);

    expect(sound.isPaused()).toBe(false);
    expect(bed.gain.value, 'ambient bed').toBe(before.ambient_bed);
    expect(hvac.gain.value, 'hvac hum').toBe(before.hvac_hum);
    expect(rain.gain.value, 'rain on the glass').toBe(before.rain_glass);
    expect(rain.gain.value).toBeCloseTo(rolloffGain(4), 6);
  });

  it('pausing twice and resuming twice is the same as once', () => {
    const { ctx, sound } = liveSound();
    const bed = playTracked(sound, ctx, 'ambient_bed');
    const game = fakeGame(sound);

    game.holdBuildingLoops(true);
    game.holdBuildingLoops(true);
    expect(bed.gain.value).toBe(0);
    game.holdBuildingLoops(false);
    game.holdBuildingLoops(false);
    expect(bed.gain.value).toBeCloseTo(1, 6);
  });

  it('the fade is a ramp, not a cut, and it is short', () => {
    const { ctx, sound } = liveSound();
    const bed = playTracked(sound, ctx, 'ambient_bed');
    const game = fakeGame(sound);
    bed.gain.events.length = 0;

    game.holdBuildingLoops(true);
    const ramps = bed.gain.events.filter((e) => e[0] === 'ramp');
    expect(ramps.length).toBe(1);
    expect(ramps[0][1]).toBe(0);
    expect(ramps[0][2]).toBeCloseTo(ctx.currentTime + MIX.pauseFade, 9);
    // The scheduled attack is cancelled, so the fade does not fight it.
    expect(bed.gain.events.some((e) => e[0] === 'cancel')).toBe(true);
  });
});

/* ------------------------------------------------- nothing else moves on pause */

describe('R6 — the rest of the mix keeps the behaviour it has today', () => {
  it('leaves the hum, the lamp buzz and the phone ring sounding', () => {
    const { ctx, sound } = liveSound();
    const hum = playTracked(sound, ctx, 'hum');
    const buzz = playTracked(sound, ctx, 'lamp_buzz', { position: { x: 2, z: 0 } });
    const phone = playTracked(sound, ctx, 'phone_ring', { position: { x: 3, z: 0 } });
    const humBefore = hum.gain.value;
    const buzzBefore = buzz.gain.value;
    const phoneBefore = phone.gain.value;

    fakeGame(sound).holdBuildingLoops(true);

    expect(hum.gain.value).toBe(humBefore);
    expect(buzz.gain.value).toBe(buzzBefore);
    expect(phone.gain.value).toBe(phoneBefore);
    expect(hum.gain.value).toBeGreaterThan(0);
    expect(phone.gain.value).toBeGreaterThan(0);
  });

  it("lets the Manager's footsteps sound on pause exactly as they do without it", () => {
    const paused = liveSound();
    const free = liveSound();
    fakeGame(paused.sound).holdBuildingLoops(true);

    const a = playTracked(paused.sound, paused.ctx, 'footstep_manager', { position: { x: 2, z: 0 } });
    const b = playTracked(free.sound, free.ctx, 'footstep_manager', { position: { x: 2, z: 0 } });
    expect(a.handle.playing).toBe(true);
    expect(a.gain.value).toBe(b.gain.value);
    expect(a.gain.value).toBeGreaterThan(0);

    // ...and the duck bus the pause does not touch is still the duck bus.
    expect(busOf(paused.ctx, 'manager').gain.value).toBeCloseTo(dbToGain(MIX.layers.manager), 9);
    expect(gainsOf(paused.ctx)[1].gain.value).toBe(1);
  });

  it('lets the one-shot cues sound on pause exactly as they do without it', () => {
    const paused = liveSound();
    const free = liveSound();
    fakeGame(paused.sound).holdBuildingLoops(true);

    for (const key of ['caught_sting', 'lift_ding', 'printer_far', 'door_far', 'email_chime']) {
      const a = playTracked(paused.sound, paused.ctx, key, { position: { x: 3, z: 0 } });
      const b = playTracked(free.sound, free.ctx, key, { position: { x: 3, z: 0 } });
      expect(a.handle.playing, `${key} plays on pause`).toBe(true);
      expect(a.gain.value, `${key} level`).toBe(b.gain.value);
    }
  });

  it('does not silence the ambient bed through its bus: only the voice', () => {
    const { ctx, sound } = liveSound();
    playTracked(sound, ctx, 'ambient_bed');
    const busBefore = busOf(ctx, 'ambient').gain.value;
    const nightBefore = busOf(ctx, 'night').gain.value;

    fakeGame(sound).holdBuildingLoops(true);

    // A one-shot on the night bus (the far printer) is untouched by the hold.
    expect(busOf(ctx, 'ambient').gain.value).toBe(busBefore);
    expect(busOf(ctx, 'night').gain.value).toBe(nightBefore);
    const far = playTracked(sound, ctx, 'printer_far', { position: { x: 5, z: 0 } });
    expect(far.gain.value).toBeCloseTo(rolloffGain(5), 6);
  });
});

/* --------------------------------------------------------- loops mid-cycle */

describe('R6 — a loop caught mid-cycle', () => {
  it('is not restarted: the source keeps running through the pause', () => {
    const { ctx, sound } = liveSound();
    const bed = playTracked(sound, ctx, 'ambient_bed');
    const rain = playTracked(sound, ctx, 'rain_glass', { position: { x: 4, z: 0 } });
    const sourcesBefore = ctx.sources.length;
    const loopSources = ctx.sources.filter((s) => s.loop === true);
    expect(loopSources.length).toBeGreaterThan(0);

    const game = fakeGame(sound);
    // Half a cycle in: the loop is running, its gain is fully up.
    ctx.currentTime = 3.7;
    game.holdBuildingLoops(true);
    expect(bed.gain.value).toBe(0);
    for (const s of loopSources) expect(s.stopCalls, 'the loop is not stopped').toBe(0);
    // No voice was rebuilt: the loop resumes where it was, not from the top.
    expect(ctx.sources.length).toBe(sourcesBefore);
    expect(sound.voiceCount()).toBe(2);

    ctx.currentTime = 9.1;
    game.holdBuildingLoops(false);
    expect(bed.gain.value).toBeCloseTo(1, 6);
    expect(rain.gain.value).toBeCloseTo(rolloffGain(4), 6);
    expect(ctx.sources.length).toBe(sourcesBefore);
    for (const s of loopSources) expect(s.stopCalls).toBe(0);
  });

  it('a loop started while the screen is up stays silent until the resume', () => {
    const { ctx, sound } = liveSound();
    const game = fakeGame(sound);
    game.holdBuildingLoops(true);

    const hvac = playTracked(sound, ctx, 'hvac_hum');
    expect(hvac.handle.playing).toBe(true);
    expect(hvac.gain.value).toBe(0);

    // A loop the pause does not hold still comes up normally.
    const hum = playTracked(sound, ctx, 'hum');
    expect(hum.gain.value).toBeCloseTo(1, 6);

    game.holdBuildingLoops(false);
    expect(hvac.gain.value).toBeCloseTo(1, 6);
    expect(hum.gain.value).toBeCloseTo(1, 6);
  });

  it('a rain spell that has ended before the resume is not brought back', () => {
    const { ctx, sound } = liveSound();
    const rain = playTracked(sound, ctx, 'rain_glass', { position: { x: 4, z: 0 } });
    const game = fakeGame(sound);

    game.holdBuildingLoops(true);
    expect(rain.gain.value).toBe(0);
    // The hold expires under the pause screen: the voice is stopped outright.
    rain.handle.stop();
    expect(sound.voiceCount()).toBe(0);

    game.holdBuildingLoops(false);
    expect(sound.voiceCount()).toBe(0);
    expect(rain.gain.value).toBe(0);
  });

  it('a loop already silent (the power drop) stays silent on the resume', () => {
    const { ctx, sound } = liveSound();
    const bed = playTracked(sound, ctx, 'ambient_bed');
    const game = fakeGame(sound);

    // The power drop stops the bed and the HVAC (Game.startPowerDrop).
    bed.handle.stop();
    expect(sound.voiceCount()).toBe(0);

    game.holdBuildingLoops(true);
    game.holdBuildingLoops(false);
    // Nothing was resurrected by the resume.
    expect(sound.voiceCount()).toBe(0);
    expect(bed.gain.value).toBe(0);
  });

  it('a pause hold with no context and no loops is a no-op', () => {
    const sound = createSound(); // no AudioContext in node
    const game = fakeGame(sound);
    expect(() => game.holdBuildingLoops(true)).not.toThrow();
    expect(sound.isPaused()).toBe(true);
    expect(() => game.holdBuildingLoops(false)).not.toThrow();
    expect(sound.isPaused()).toBe(false);

    // A game whose sound has not been built yet.
    const bare = Object.create(Game.prototype);
    expect(() => bare.holdBuildingLoops(true)).not.toThrow();
  });
});

/* ------------------------------------------------------------ the pause path */

describe('R6 — the pause path in Game.js', () => {
  it('holds the loops in hud.onPause and releases them in hud.onResume', () => {
    const onPause = gameSrc.slice(gameSrc.indexOf('this.hud.onPause = () => {'));
    const pauseBody = onPause.slice(0, onPause.indexOf('};'));
    expect(pauseBody).toMatch(/this\.holdBuildingLoops\(true\)/);

    const onResume = gameSrc.slice(gameSrc.indexOf('this.hud.onResume = () => {'));
    const resumeBody = onResume.slice(0, onResume.indexOf('};'));
    expect(resumeBody).toMatch(/this\.holdBuildingLoops\(false\)/);
  });

  it('never stops the voices on a pause: stopAll would take the Manager with it', () => {
    const onPause = gameSrc.slice(gameSrc.indexOf('this.hud.onPause = () => {'));
    const pauseBody = onPause.slice(0, onPause.indexOf('};'));
    expect(pauseBody).not.toMatch(/stopAll/);
    expect(pauseBody).not.toMatch(/setDuck/);
  });

  it('holdBuildingLoops is what sets the hold, and it is one call', () => {
    const { sound } = liveSound();
    const game = fakeGame(sound);
    expect(typeof game.holdBuildingLoops).toBe('function');
    game.holdBuildingLoops(true);
    expect(sound.isPaused()).toBe(true);
    game.holdBuildingLoops(false);
    expect(sound.isPaused()).toBe(false);
    // Truthy/falsy is normalised, so a stray undefined cannot leave it held.
    game.holdBuildingLoops(undefined);
    expect(sound.isPaused()).toBe(false);
    game.holdBuildingLoops(1);
    expect(sound.isPaused()).toBe(true);
    game.holdBuildingLoops(false);
  });

  it('a pause during the opening move holds and releases, and leaves the move alone', () => {
    const { ctx, sound } = liveSound();
    const bed = playTracked(sound, ctx, 'ambient_bed');
    const hvac = playTracked(sound, ctx, 'hvac_hum');
    // startNight() starts the loops, then beginOpeningMove() sets these.
    const intro = { elapsed: 0.4, seconds: 2.4, from: { x: 0, y: 6, z: 8 }, done: false };
    const game = fakeGame(sound, { opening: true, intro, started: true, paused: false });

    game.holdBuildingLoops(true);
    expect(bed.gain.value).toBe(0);
    expect(hvac.gain.value).toBe(0);
    // The opening is not touched by the pause: the move picks up where it was.
    expect(game.opening).toBe(true);
    expect(game.intro).toBe(intro);
    expect(game.intro.elapsed).toBe(0.4);

    game.holdBuildingLoops(false);
    expect(bed.gain.value).toBeCloseTo(1, 6);
    expect(hvac.gain.value).toBeCloseTo(1, 6);
    expect(game.opening).toBe(true);
    expect(game.intro).toBe(intro);
  });

  it('a pause during the caught cut holds and releases, and leaves the cut alone', () => {
    const { ctx, sound } = liveSound();
    const bed = playTracked(sound, ctx, 'ambient_bed');
    const rain = playTracked(sound, ctx, 'rain_glass', { position: { x: 4, z: 0 } });
    const game = fakeGame(sound, {
      caughtTimer: 1.2,
      caughtEl: { classList: { add() {}, remove() {}, contains: () => false } },
    });

    game.holdBuildingLoops(true);
    expect(bed.gain.value).toBe(0);
    expect(rain.gain.value).toBe(0);
    // The caught cut is not cut short, and its sting still plays (one-shot).
    expect(game.caughtTimer).toBe(1.2);
    const sting = playTracked(sound, ctx, 'caught_sting');
    expect(sting.handle.playing).toBe(true);
    expect(sting.gain.value).toBeCloseTo(1, 6);

    game.holdBuildingLoops(false);
    expect(bed.gain.value).toBeCloseTo(1, 6);
    expect(rain.gain.value).toBeCloseTo(rolloffGain(4), 6);
    expect(game.caughtTimer).toBe(1.2);
  });
});
