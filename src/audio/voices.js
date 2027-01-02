/**
 * The synthesis. One builder per recipe key, each turning oscillators and
 * noise buffers into a sound on a Web Audio context. No audio file ships.
 *
 * A builder is `(ctx, out, t0, recipe) => stopFn | undefined`:
 *   ctx   the AudioContext (or anything with the same node factory methods)
 *   out   the per-voice GainNode, already scaled to the mix level and panned
 *   t0    the context time to start at
 *   stop  for a looped voice: a function that stops its sources at a time
 *
 * Voices never set a level: the gain staging lives in mix.js and Sound.js.
 */

import { sampleEnvelope } from './envelopes.js';

const NOISE_SECONDS = 2;
const noiseCache = new WeakMap();

/**
 * One second or two of white noise, made once per context and reused.
 * @param {AudioContext} ctx
 * @param {number} [seconds]
 * @returns {AudioBuffer}
 */
export function noiseBuffer(ctx, seconds = NOISE_SECONDS) {
  let buffer = noiseCache.get(ctx);
  if (buffer && buffer.duration >= seconds) return buffer;
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  noiseCache.set(ctx, buffer);
  return buffer;
}

/** An oscillator of a given type and frequency, started at t0. */
function osc(ctx, type, frequency, t0) {
  const node = ctx.createOscillator();
  node.type = type;
  node.frequency.setValueAtTime(frequency, t0);
  return node;
}

/** A gain node set to a constant at t0. */
function gain(ctx, value, t0) {
  const node = ctx.createGain();
  node.gain.setValueAtTime(value, t0);
  return node;
}

/** A biquad filter set to a type and frequency at t0. */
function filter(ctx, type, frequency, t0, q = 0.7) {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.setValueAtTime(frequency, t0);
  if (node.Q) node.Q.setValueAtTime(q, t0);
  return node;
}

/** A looping noise source that runs for `duration` from t0. */
function noise(ctx, t0, duration) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + duration + 0.02);
  return src;
}

/** Schedule an attack-decay curve on a param. */
function envelope(param, t0, duration, opts) {
  param.setValueCurveAtTime(sampleEnvelope(duration, opts), t0, duration);
}

/** Stop a set of sources at a time, ignoring ones already stopped. */
function stopAll(nodes, at) {
  for (const node of nodes) {
    try {
      node.stop(at);
    } catch {
      /* already stopped, or never started */
    }
  }
}

export const VOICES = {
  /* 100 Hz sawtooth + 50 Hz sine, slow tremolo. Loops. */
  hum(ctx, out, t0) {
    const saw = osc(ctx, 'sawtooth', 100, t0);
    const sine = osc(ctx, 'sine', 50, t0);
    const sawGain = gain(ctx, 0.25, t0);
    const sineGain = gain(ctx, 0.4, t0);
    const sum = gain(ctx, 1, t0);
    const tremolo = gain(ctx, 0.7, t0);
    const lfo = osc(ctx, 'sine', 0.7, t0);
    const depth = gain(ctx, 0.3, t0);

    lfo.connect(depth);
    depth.connect(tremolo.gain);
    saw.connect(sawGain);
    sine.connect(sineGain);
    sawGain.connect(sum);
    sineGain.connect(sum);
    sum.connect(tremolo);
    tremolo.connect(out);

    saw.start(t0);
    sine.start(t0);
    lfo.start(t0);
    return (at) => stopAll([saw, sine, lfo], at);
  },

  /* 100 Hz saw, low volume. Loops. */
  lamp_buzz(ctx, out, t0) {
    const saw = osc(ctx, 'sawtooth', 100, t0);
    const lowpass = filter(ctx, 'lowpass', 700, t0);
    const level = gain(ctx, 0.12, t0);
    saw.connect(lowpass);
    lowpass.connect(level);
    level.connect(out);
    saw.start(t0);
    return (at) => stopAll([saw], at);
  },

  /* Noise burst through a low-pass at 400 Hz. */
  footstep_carpet(ctx, out, t0, recipe) {
    const dur = recipe.length;
    const src = noise(ctx, t0, dur);
    const lowpass = filter(ctx, 'lowpass', 400, t0);
    const level = ctx.createGain();
    envelope(level.gain, t0, dur, { attack: 0.006, curve: 2.2 });
    src.connect(lowpass);
    lowpass.connect(level);
    level.connect(out);
  },

  /* Noise burst at 120 Hz + sine thud at 60 Hz. */
  footstep_manager(ctx, out, t0, recipe) {
    const dur = recipe.length;

    const src = noise(ctx, t0, dur);
    const lowpass = filter(ctx, 'lowpass', 120, t0);
    const body = ctx.createGain();
    envelope(body.gain, t0, dur, { attack: 0.004, curve: 2.4 });
    src.connect(lowpass);
    lowpass.connect(body);
    body.connect(out);

    const thud = osc(ctx, 'sine', 60, t0);
    const thudGain = ctx.createGain();
    envelope(thudGain.gain, t0, dur, { attack: 0.004, curve: 2 });
    thud.connect(thudGain);
    thudGain.connect(out);
    thud.start(t0);
    thud.stop(t0 + dur + 0.02);
  },

  /* Six short noise clicks, random pitch. */
  keyboard(ctx, out, t0, recipe) {
    const dur = recipe.length;
    const clicks = 6;
    for (let i = 0; i < clicks; i += 1) {
      const at = t0 + (i / clicks) * dur;
      const src = noise(ctx, at, 0.04);
      const band = filter(ctx, 'bandpass', 900 + Math.random() * 2300, at, 4);
      const level = ctx.createGain();
      envelope(level.gain, at, 0.04, { attack: 0.001, curve: 3 });
      src.connect(band);
      band.connect(level);
      level.connect(out);
    }
  },

  /* 60 Hz saw with a 12 Hz amplitude pulse + paper noise. */
  printer(ctx, out, t0, recipe) {
    const dur = recipe.length;

    const saw = osc(ctx, 'sawtooth', 60, t0);
    const sawGain = gain(ctx, 0.18, t0);
    const pulse = gain(ctx, 0.55, t0);
    const lfo = osc(ctx, 'square', 12, t0);
    const depth = gain(ctx, 0.45, t0);
    const fade = ctx.createGain();
    envelope(fade.gain, t0, dur, { attack: 0.08, curve: 0.8 });

    lfo.connect(depth);
    depth.connect(pulse.gain);
    saw.connect(sawGain);
    sawGain.connect(pulse);
    pulse.connect(fade);
    fade.connect(out);

    const paper = noise(ctx, t0, dur);
    const band = filter(ctx, 'bandpass', 2200, t0, 0.8);
    const paperGain = ctx.createGain();
    envelope(paperGain.gain, t0, dur, { attack: 0.05, curve: 1.2 });
    paper.connect(band);
    band.connect(paperGain);
    paperGain.connect(out);

    saw.start(t0);
    saw.stop(t0 + dur + 0.02);
    lfo.start(t0);
    lfo.stop(t0 + dur + 0.02);
  },

  /* Short low thud + paper snap. */
  stamp(ctx, out, t0, recipe) {
    const dur = recipe.length;
    const thudDur = dur * 0.8;
    // The thud and the snap are shaped to peak at 1; this trim keeps the whole
    // cue under the Manager's footstep once the task bus is applied.
    const trim = gain(ctx, 0.7, t0);
    trim.connect(out);

    const thud = osc(ctx, 'sine', 110, t0);
    thud.frequency.exponentialRampToValueAtTime(55, t0 + thudDur * 0.55);
    const thudGain = ctx.createGain();
    envelope(thudGain.gain, t0, thudDur, { attack: 0.002, curve: 2.5 });
    thud.connect(thudGain);
    thudGain.connect(trim);
    thud.start(t0);
    thud.stop(t0 + thudDur + 0.02);

    const snap = noise(ctx, t0, 0.05);
    const highpass = filter(ctx, 'highpass', 2400, t0);
    const snapGain = ctx.createGain();
    envelope(snapGain.gain, t0, 0.05, { attack: 0.001, curve: 3 });
    snap.connect(highpass);
    highpass.connect(snapGain);
    snapGain.connect(trim);
  },

  /* Two sine partials at 880 and 1320 Hz. */
  lift_ding(ctx, out, t0, recipe) {
    const dur = recipe.length;
    const partials = [
      [880, 0.32],
      [1320, 0.18],
    ];
    for (const [frequency, level] of partials) {
      const tone = osc(ctx, 'sine', frequency, t0);
      const toneGain = ctx.createGain();
      const shape = ctx.createGain();
      envelope(shape.gain, t0, dur, { attack: 0.004, curve: 2.6 });
      toneGain.gain.setValueAtTime(level, t0);
      tone.connect(toneGain);
      toneGain.connect(shape);
      shape.connect(out);
      tone.start(t0);
      tone.stop(t0 + dur + 0.02);
    }
  },

  /* Alternating 440 and 480 Hz, 1 s on, 2 s off, until stopped. */
  phone_ring(ctx, out, t0, recipe) {
    const on = 1;
    const off = 2;
    const cycle = recipe.length || on + off;
    const step = 0.125;

    const tone = osc(ctx, 'sine', 440, t0);
    const gate = gain(ctx, 0, t0);
    tone.connect(gate);
    gate.connect(out);
    tone.start(t0);

    let stopped = false;
    let timer = null;
    let next = t0;

    const scheduleCycle = (start) => {
      for (let i = 0; i < Math.round(on / step); i += 1) {
        tone.frequency.setValueAtTime(i % 2 === 0 ? 440 : 480, start + i * step);
      }
      gate.gain.setValueAtTime(0, start);
      gate.gain.linearRampToValueAtTime(1, start + 0.01);
      gate.gain.setValueAtTime(1, start + on - 0.02);
      gate.gain.linearRampToValueAtTime(0, start + on);
    };

    // Keep two cycles scheduled ahead, topping up on a timer: the ring has to
    // be able to go on indefinitely without scheduling a night's worth of nodes.
    const topUp = () => {
      if (stopped) return;
      while (next < ctx.currentTime + cycle * 2) {
        scheduleCycle(next);
        next += cycle;
      }
      timer = setTimeout(topUp, Math.max(200, cycle * 1000 * 0.75));
      if (timer && typeof timer.unref === 'function') timer.unref();
    };
    topUp();

    return (at) => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stopAll([tone], at);
    };
  },

  /* Two notes a fourth apart, sine, short decay. */
  email_chime(ctx, out, t0, recipe) {
    const dur = recipe.length;
    const notes = [
      [523.25, 0, dur * 0.55], // C5
      [698.46, dur * 0.33, dur * 0.67], // F5, a fourth up
    ];
    for (const [frequency, offset, length] of notes) {
      const at = t0 + offset;
      const tone = osc(ctx, 'sine', frequency, at);
      const level = ctx.createGain();
      envelope(level.gain, at, length, { attack: 0.005, curve: 2.8 });
      tone.connect(level);
      level.connect(out);
      tone.start(at);
      tone.stop(at + length + 0.02);
    }
  },

  /* Q15: one soft sine ping at 660 Hz with a fifth above it, short decay. */
  new_mail(ctx, out, t0, recipe) {
    const dur = recipe.length;
    const notes = [
      [659.25, 0, dur], // E5, the ping
      [987.77, dur * 0.22, dur * 0.78], // B5, a fifth up, the tail
    ];
    for (const [frequency, offset, length] of notes) {
      const at = t0 + offset;
      const tone = osc(ctx, 'sine', frequency, at);
      const level = ctx.createGain();
      envelope(level.gain, at, length, { attack: 0.004, curve: 3.2 });
      tone.connect(level);
      level.connect(out);
      tone.start(at);
      tone.stop(at + length + 0.02);
    }
  },

  /* Q17: two 1.9 kHz square blips, 90 ms apart - the badge reader at the lift. */
  badge_beep(ctx, out, t0, recipe) {
    const dur = recipe.length;
    const blip = dur * 0.3; // each blip, in seconds: the gap between them is the rest
    for (const offset of [0, dur * 0.46]) {
      const at = t0 + offset;
      // A square wave reads far louder than its level (server_beep trims itself
      // the same way), so each blip is trimmed to sit under the Manager's step.
      const trim = gain(ctx, 0.7, at);
      trim.connect(out);
      const tone = osc(ctx, 'square', 1900, at);
      const lowpass = filter(ctx, 'lowpass', 4000, at);
      const level = ctx.createGain();
      envelope(level.gain, at, blip, { attack: 0.002, curve: 0.8 });
      tone.connect(lowpass);
      lowpass.connect(level);
      level.connect(trim);
      tone.start(at);
      tone.stop(at + blip + 0.02);
    }
  },

  /* 1 kHz square, 60 ms. */
  server_beep(ctx, out, t0, recipe) {
    const dur = recipe.length;
    // A square wave is all odd harmonics: it reads far louder than its level,
    // so the voice trims itself to sit under the Manager's footstep.
    const trim = gain(ctx, 0.72, t0);
    trim.connect(out);

    const tone = osc(ctx, 'square', 1000, t0);
    const lowpass = filter(ctx, 'lowpass', 4000, t0);
    const level = ctx.createGain();
    envelope(level.gain, t0, dur, { attack: 0.002, curve: 0.8 });
    tone.connect(lowpass);
    lowpass.connect(level);
    level.connect(trim);
    tone.start(t0);
    tone.stop(t0 + dur + 0.02);
  },

  /* Sine drop 80 to 30 Hz over 0.6 s. */
  caught_sting(ctx, out, t0, recipe) {
    const dur = recipe.length;
    const tone = osc(ctx, 'sine', 80, t0);
    tone.frequency.exponentialRampToValueAtTime(30, t0 + dur);
    const level = ctx.createGain();
    envelope(level.gain, t0, dur, { attack: 0.012, curve: 1.6 });
    tone.connect(level);
    level.connect(out);
    tone.start(t0);
    tone.stop(t0 + dur + 0.02);
  },

  /* Noise through a low-pass at 220 Hz, slow swell. Loops. */
  ambient_bed(ctx, out, t0) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    src.loop = true;
    const lowpass = filter(ctx, 'lowpass', 220, t0);
    const level = gain(ctx, 0.6, t0);
    const swell = gain(ctx, 0.8, t0);
    const lfo = osc(ctx, 'sine', 0.08, t0);
    const depth = gain(ctx, 0.2, t0);

    lfo.connect(depth);
    depth.connect(swell.gain);
    src.connect(lowpass);
    lowpass.connect(level);
    level.connect(swell);
    swell.connect(out);
    src.start(t0);
    lfo.start(t0);
    return (at) => stopAll([src, lfo], at);
  },

  /* ---------------------------------------------- Q12: the night sounds */

  /* 55 Hz saw through a low-pass at 180 Hz + duct noise, 0.5 Hz swell. Loops. */
  hvac_hum(ctx, out, t0) {
    const saw = osc(ctx, 'sawtooth', 55, t0);
    const sawLow = filter(ctx, 'lowpass', 180, t0);
    const sawLevel = gain(ctx, 0.35, t0);

    // The duct: a loop of noise behind the fan, and the reason the hum is
    // everywhere rather than coming from one point in the room.
    const duct = ctx.createBufferSource();
    duct.buffer = noiseBuffer(ctx);
    duct.loop = true;
    const ductLow = filter(ctx, 'lowpass', 320, t0);
    const ductLevel = gain(ctx, 0.5, t0);

    const swell = gain(ctx, 0.75, t0);
    const lfo = osc(ctx, 'sine', 0.5, t0);
    const depth = gain(ctx, 0.25, t0);

    lfo.connect(depth);
    depth.connect(swell.gain);
    saw.connect(sawLow);
    sawLow.connect(sawLevel);
    sawLevel.connect(swell);
    duct.connect(ductLow);
    ductLow.connect(ductLevel);
    ductLevel.connect(swell);
    swell.connect(out);

    saw.start(t0);
    duct.start(t0);
    lfo.start(t0);
    return (at) => stopAll([saw, duct, lfo], at);
  },

  /* Noise through a band-pass at 3000 Hz + a 900 Hz pane band, 0.4 Hz swell. Loops. */
  rain_glass(ctx, out, t0) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    src.loop = true;

    // Two bands: the hiss of the rain itself, and the lower one that is the
    // pane taking it - it is the pane that makes it read as rain on glass.
    const hiss = filter(ctx, 'bandpass', 3000, t0, 0.6);
    const hissLevel = gain(ctx, 0.4, t0);
    const pane = filter(ctx, 'bandpass', 900, t0, 1.4);
    const paneLevel = gain(ctx, 0.3, t0);

    const swell = gain(ctx, 0.8, t0);
    const lfo = osc(ctx, 'sine', 0.4, t0);
    const depth = gain(ctx, 0.2, t0);

    lfo.connect(depth);
    depth.connect(swell.gain);
    src.connect(hiss);
    hiss.connect(hissLevel);
    hissLevel.connect(swell);
    src.connect(pane);
    pane.connect(paneLevel);
    paneLevel.connect(swell);
    swell.connect(out);

    src.start(t0);
    lfo.start(t0);
    return (at) => stopAll([src, lfo], at);
  },

  /* 90 Hz saw through a low-pass at 420 Hz with a 6 Hz pulse + thin paper noise. */
  printer_far(ctx, out, t0, recipe) {
    const dur = recipe.length;

    // The printer you are not standing at: the same saw as `printer`, through
    // the wall - low-passed, pulsing at half its rate, and its paper noise
    // cut back to a thin band.
    const saw = osc(ctx, 'sawtooth', 90, t0);
    const sawLow = filter(ctx, 'lowpass', 420, t0);
    const sawLevel = gain(ctx, 0.2, t0);
    const pulse = gain(ctx, 0.6, t0);
    const lfo = osc(ctx, 'square', 6, t0);
    const depth = gain(ctx, 0.4, t0);
    const fade = ctx.createGain();
    envelope(fade.gain, t0, dur, { attack: 0.3, curve: 0.9 });

    lfo.connect(depth);
    depth.connect(pulse.gain);
    saw.connect(sawLow);
    sawLow.connect(sawLevel);
    sawLevel.connect(pulse);
    pulse.connect(fade);
    fade.connect(out);

    const paper = noise(ctx, t0, dur);
    const band = filter(ctx, 'bandpass', 1400, t0, 0.7);
    const paperLevel = gain(ctx, 0.22, t0);
    envelope(paperLevel.gain, t0, dur, { attack: 0.2, curve: 1.4 });
    paper.connect(band);
    band.connect(paperLevel);
    paperLevel.connect(out);

    saw.start(t0);
    saw.stop(t0 + dur + 0.02);
    lfo.start(t0);
    lfo.stop(t0 + dur + 0.02);
  },

  /* 95 to 48 Hz sine thud + low-passed body noise + a latch click 0.35 s in. */
  door_far(ctx, out, t0, recipe) {
    const dur = recipe.length;
    const thudDur = dur * 0.45;
    // The thud and the latch are shaped to peak at 1; this trim keeps the whole
    // cue under the Manager's footstep once the night bus is applied.
    const trim = gain(ctx, 0.6, t0);
    trim.connect(out);

    // The door itself, on the floor below: a low sine that falls as the leaf
    // meets the frame, and the body of the noise that goes with it.
    const thud = osc(ctx, 'sine', 95, t0);
    thud.frequency.exponentialRampToValueAtTime(48, t0 + thudDur);
    const thudLevel = ctx.createGain();
    envelope(thudLevel.gain, t0, thudDur, { attack: 0.008, curve: 2.2 });
    thud.connect(thudLevel);
    thudLevel.connect(trim);
    thud.start(t0);
    thud.stop(t0 + thudDur + 0.02);

    const body = noise(ctx, t0, dur * 0.5);
    const lowpass = filter(ctx, 'lowpass', 260, t0);
    const bodyLevel = ctx.createGain();
    envelope(bodyLevel.gain, t0, dur * 0.5, { attack: 0.01, curve: 1.8 });
    body.connect(lowpass);
    lowpass.connect(bodyLevel);
    bodyLevel.connect(trim);

    // The latch, a moment after the door has shut.
    const latchAt = t0 + dur * 0.35;
    const latch = noise(ctx, latchAt, 0.05);
    const latchBand = filter(ctx, 'bandpass', 900, latchAt, 2);
    const latchLevel = ctx.createGain();
    envelope(latchLevel.gain, latchAt, 0.05, { attack: 0.001, curve: 3 });
    latch.connect(latchBand);
    latchBand.connect(latchLevel);
    latchLevel.connect(trim);
  },

  /* Two sine partials at 880 and 1320 Hz through a low-pass at 900 Hz, long decay. */
  lift_ding_far(ctx, out, t0, recipe) {
    const dur = recipe.length;
    // The same two partials as the lift you are standing at, heard through a
    // wall: the 1320 Hz partial is mostly gone and the 880 rings on longer.
    const partials = [
      [880, 0.28],
      [1320, 0.16],
    ];
    for (const [frequency, level] of partials) {
      const tone = osc(ctx, 'sine', frequency, t0);
      const toneLevel = gain(ctx, level, t0);
      const wall = filter(ctx, 'lowpass', 900, t0);
      const shape = ctx.createGain();
      envelope(shape.gain, t0, dur, { attack: 0.02, curve: 1.8 });
      tone.connect(toneLevel);
      toneLevel.connect(wall);
      wall.connect(shape);
      shape.connect(out);
      tone.start(t0);
      tone.stop(t0 + dur + 0.02);
    }
  },
};

/**
 * Whether a voice exists for a key. Every recipe must have one.
 * @param {string} name
 * @returns {boolean}
 */
export function hasVoice(name) {
  return typeof VOICES[name] === 'function';
}
