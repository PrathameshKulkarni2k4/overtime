/**
 * The sound system. `createSound(config)` returns the object Game.js drives:
 *
 *   const sound = createSound({ onSubtitle: (line) => hud.showSubtitle(line) });
 *   overlay.addEventListener('click', () => sound.unlock());   // first gesture
 *   sound.setListener({ x: cam.x, z: cam.z, yaw: player.yaw }); // every frame
 *   sound.play('footstep_carpet', { noiseRadius: player.noiseRadius });
 *   sound.setDuck(duckAmount(distanceToManager));               // every frame
 *   sound.setHum(1);                                            // lamp brightness
 *   sound.setPaused(true);                                      // the pause screen (R6)
 *   sound.stopAll();                                            // caught / floor change
 *   sound.dispose();                                            // teardown
 *
 * R6: `setPaused(true)` holds the building's loops — the ambient bed, the HVAC
 * and the rain (PAUSE_LOOPS in mix.js) — to silence while the pause screen is
 * up and `setPaused(false)` brings each one back to exactly the level it had.
 * They are ducked on their own voice gain node, not stopped, so a loop paused
 * mid-cycle resumes mid-cycle. Nothing else in the mix moves: the Manager's
 * footsteps and every one-shot cue sound on a pause as they do without one.
 *
 * Nothing here throws when there is no AudioContext (node, a headless browser,
 * a page where audio is blocked): `unlock()` returns false, `play()` still
 * returns a handle with the subtitle on it, and every other call is a no-op.
 * Every level is applied to a gain node from MIX — no volume literal lives in
 * this file.
 */

import { RECIPES, PRIORITY_CUE } from './recipes.js';
import {
  MIX,
  clamp,
  dbToGain,
  computeGainDb,
  duckAmount,
  duckGain,
  distanceBetween,
  panFor,
  voiceDeviationDb,
  isPauseLoop,
} from './mix.js';
import { VOICES } from './voices.js';
import { subtitleFor } from './subtitles.js';

/** How long a looped voice fades out when it is stopped, in seconds. */
const LOOP_FADE = 0.08;

/** The gain a looping voice fades in over, in seconds. */
const LOOP_ATTACK = 0.15;

/**
 * @param {{
 *   onSubtitle?: (line: string, info: {name: string, subtitle: string}) => void,
 *   listener?: {x: number, z: number, yaw?: number},
 *   context?: AudioContext,
 *   AudioContext?: typeof AudioContext,
 *   maxVoices?: number,
 * }} [config]
 */
export function createSound(config = {}) {
  const onSubtitle = typeof config.onSubtitle === 'function' ? config.onSubtitle : null;
  const maxVoices = config.maxVoices ?? MIX.maxVoices;

  let ctx = null;
  let ownsContext = false;
  let master = null;
  let duckBus = null;
  const buses = {}; // layer name -> GainNode
  const loops = new Map(); // sound key -> voice record
  const voices = new Set(); // every voice sounding right now

  let humLevel = 1;
  let duckLevel = 0;
  // R6: the pause screen is up. The building's loops are held at silence until
  // it comes down (setPaused).
  let paused = false;
  let listener = {
    x: config.listener?.x ?? 0,
    z: config.listener?.z ?? 0,
    yaw: config.listener?.yaw ?? 0,
  };

  /* ---------------------------------------------------------------- graph */

  function buildGraph(context) {
    master = context.createGain();
    master.gain.setValueAtTime(1, context.currentTime);
    master.connect(context.destination);

    duckBus = context.createGain();
    duckBus.gain.setValueAtTime(duckGain(duckLevel), context.currentTime);
    duckBus.connect(master);

    for (const [layer, db] of Object.entries(MIX.layers)) {
      const bus = context.createGain();
      const level = dbToGain(db) * (layer === 'hum' ? humLevel : 1);
      bus.gain.setValueAtTime(level, context.currentTime);
      // The Manager's footsteps are never ducked: they are the duck.
      bus.connect(layer === 'manager' ? master : duckBus);
      buses[layer] = bus;
    }
  }

  /* ------------------------------------------------------------ lifecycle */

  /**
   * Start the AudioContext. Call it from the first user gesture: browsers
   * block audio before one.
   * @returns {boolean} true when there is a running context to play into
   */
  function unlock() {
    if (ctx) {
      resume();
      return true;
    }
    try {
      if (config.context) {
        ctx = config.context;
        ownsContext = false;
      } else {
        const Ctor = config.AudioContext ?? globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (typeof Ctor !== 'function') return false;
        ctx = new Ctor();
        ownsContext = true;
      }
      buildGraph(ctx);
    } catch {
      ctx = null;
      master = null;
      duckBus = null;
      for (const key of Object.keys(buses)) delete buses[key];
      return false;
    }
    resume();
    return true;
  }

  function resume() {
    try {
      if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        const pending = ctx.resume();
        if (pending && typeof pending.catch === 'function') pending.catch(() => {});
      }
    } catch {
      /* a blocked or closed context: the game keeps running without sound */
    }
  }

  /* --------------------------------------------------------------- voices */

  function disconnectLater(record, ms) {
    const timer = setTimeout(() => {
      try {
        record.gainNode?.disconnect();
        record.panner?.disconnect();
      } catch {
        /* already gone */
      }
    }, ms);
    if (timer && typeof timer.unref === 'function') timer.unref();
  }

  function stopVoice(record, at) {
    if (!record || record.stopped) return;
    record.stopped = true;
    const now = at ?? ctx?.currentTime ?? 0;
    try {
      if (record.looped && record.gainNode) {
        const param = record.gainNode.gain;
        if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(now);
        // R6: a loop the pause screen is already holding is at silence, so the
        // stop fades from there - it does not pop back up to its level to die.
        param.setValueAtTime(record.silenced ? 0 : record.linear, now);
        param.linearRampToValueAtTime(0, now + LOOP_FADE);
        record.stopSource?.(now + LOOP_FADE + 0.02);
        disconnectLater(record, (LOOP_FADE + 0.15) * 1000);
      } else {
        record.stopSource?.(now);
        disconnectLater(record, 60);
      }
    } catch {
      /* stopping a voice that already ended is not an error */
    }
    voices.delete(record);
    if (record.looped && loops.get(record.name) === record) loops.delete(record.name);
  }

  /**
   * R6: fade a looped voice to `target` (0 when the pause screen holds it)
   * without touching its source — the loop keeps running under the fade, so a
   * resume picks the cycle up where it was. The level it came in at is the one
   * the voice was given when it was played (record.linear), so the resume is
   * exact rather than a re-attack.
   * @param {object} record a looped voice record
   * @param {number} target 0, or record.linear
   */
  function fadeLoop(record, target) {
    if (!record || record.stopped || !record.gainNode) return;
    const now = ctx?.currentTime ?? 0;
    try {
      const param = record.gainNode.gain;
      const from = record.silenced ? 0 : record.linear;
      if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(now);
      param.setValueAtTime(from, now);
      param.linearRampToValueAtTime(target, now + MIX.pauseFade);
      record.silenced = target === 0;
    } catch {
      /* a gain node that will not take a ramp: the loop simply keeps its level */
    }
  }

  /** The lowest-priority voice that may be stolen for an incoming one. */
  function victimFor(priority) {
    let victim = null;
    for (const record of voices) {
      if (record.looped) continue;
      if (record.priority > priority && (!victim || record.priority > victim.priority)) victim = record;
    }
    return victim;
  }

  /**
   * Play a sound. A one-shot returns a handle you can ignore; a looped sound
   * plays until `stopAll()` or `dispose()`. An unknown key returns null.
   * The subtitle is emitted whether or not there is an AudioContext.
   *
   * @param {string} name sound key from RECIPES
   * @param {{
   *   position?: {x: number, z: number},
   *   pan?: number,
   *   distance?: number,
   *   noiseRadius?: number,
   *   gainDb?: number,
   *   duck?: number,
   *   variant?: string,
   * }} [opts]
   * @returns {{name: string, subtitle: string, pan: number, gainDb: number,
   *            playing: boolean, stop: () => void}|null}
   */
  function play(name, opts = {}) {
    const recipe = RECIPES[name];
    if (!recipe) return null;

    const position = opts.position ?? null;
    let pan = opts.pan;
    let distance = opts.distance;
    if (pan == null && position) pan = panFor(listener, position);
    if (distance == null && position) distance = distanceBetween(listener, position);

    // The direction is part of the line, so the pan is settled first.
    const subtitle = subtitleFor(name, { ...opts, pan });
    if (onSubtitle && subtitle) {
      try {
        onSubtitle(subtitle, { name, subtitle });
      } catch {
        /* a broken subtitle sink must not stop the game */
      }
    }

    const gainDb = computeGainDb(name, { ...opts, distance });
    const handle = {
      name,
      subtitle,
      pan: pan ?? 0,
      gainDb,
      playing: false,
      stop: () => {},
    };

    if (!ctx) return handle; // no context: the subtitle is the whole cue
    if (ctx.state === 'suspended') resume();

    if (recipe.looped) {
      const running = loops.get(name);
      if (running) {
        handle.playing = !running.stopped;
        handle.stop = () => stopVoice(running);
        return handle;
      }
    } else if (voices.size >= maxVoices) {
      const victim = victimFor(recipe.priority);
      if (!victim) return handle;
      stopVoice(victim);
    }

    const bus = buses[recipe.layer];
    if (!bus) return handle;

    try {
      const now = ctx.currentTime;
      const deviation = voiceDeviationDb(name, {
        noiseRadius: opts.noiseRadius,
        distance,
        gainDb: opts.gainDb,
        duck: opts.duck,
      });
      const linear = dbToGain(deviation);
      if (linear <= 0) return handle; // e.g. a player footstep with no noise

      const gainNode = ctx.createGain();
      // R6: a building loop that starts under the pause screen starts silent
      // and is brought up by the resume, so nothing leaks past the screen.
      const silenced = Boolean(paused && recipe.looped && isPauseLoop(name));
      if (recipe.looped) {
        gainNode.gain.setValueAtTime(0, now);
        gainNode.gain.linearRampToValueAtTime(silenced ? 0 : linear, now + LOOP_ATTACK);
      } else {
        gainNode.gain.setValueAtTime(linear, now);
      }

      let panner = null;
      if (pan != null && typeof ctx.createStereoPanner === 'function') {
        panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(clamp(pan, -1, 1), now);
        gainNode.connect(panner);
        panner.connect(bus);
      } else {
        gainNode.connect(bus);
      }

      const stopSource = VOICES[name]?.(ctx, gainNode, now + 0.001, recipe) ?? null;

      const record = {
        name,
        priority: recipe.priority,
        looped: recipe.looped,
        linear,
        gainNode,
        panner,
        stopSource,
        stopped: false,
        silenced,
      };
      voices.add(record);
      if (recipe.looped) loops.set(name, record);
      else disconnectLater(record, (recipe.length + 0.4) * 1000);

      handle.playing = true;
      handle.stop = () => stopVoice(record);
      return handle;
    } catch {
      return handle;
    }
  }

  /* ------------------------------------------------------------------ mix */

  /**
   * How loud the fluorescent hum is, 0..1 — tie it to the lamp brightness.
   * @param {number} level
   */
  function setHum(level) {
    humLevel = clamp(Number.isFinite(level) ? level : 0, 0, 1);
    const bus = buses.hum;
    if (ctx && bus) {
      try {
        bus.gain.setValueAtTime(dbToGain(MIX.layers.hum) * humLevel, ctx.currentTime);
      } catch {
        /* nothing to set */
      }
    }
  }

  /**
   * The duck: 0 = no duck, 1 = the other layers fall by MIX.duckDb (-6 dB).
   * Pass `duckAmount(distanceToManager)` every frame.
   * @param {number} amount 0..1
   */
  function setDuck(amount) {
    duckLevel = clamp(Number.isFinite(amount) ? amount : 0, 0, 1);
    if (ctx && duckBus) {
      try {
        duckBus.gain.setValueAtTime(duckGain(duckLevel), ctx.currentTime);
      } catch {
        /* nothing to set */
      }
    }
  }

  /**
   * R6: the pause screen. `true` fades the building's loops — the ambient bed,
   * the HVAC and the rain — to silence; `false` brings each one back to exactly
   * the level it had. A loop that was already stopped, or that started while
   * the screen was up, is handled the same way: silence stays silence.
   *
   * Nothing else is touched. The Manager's footsteps, the hum, the phone ring
   * and every one-shot cue sound on a pause exactly as they do without one.
   *
   * @param {boolean} on is the pause screen up?
   */
  function setPaused(on) {
    paused = Boolean(on);
    for (const record of loops.values()) {
      if (!record.looped || !isPauseLoop(record.name)) continue;
      fadeLoop(record, paused ? 0 : record.linear);
    }
  }

  /**
   * Where the camera is and which way it looks: the pan and the distance of
   * every positional sound are measured from here.
   * @param {{x: number, z: number, yaw?: number}} next
   */
  function setListener(next) {
    if (!next) return;
    listener = {
      x: Number.isFinite(next.x) ? next.x : listener.x,
      z: Number.isFinite(next.z) ? next.z : listener.z,
      yaw: Number.isFinite(next.yaw) ? next.yaw : listener.yaw,
    };
  }

  /** Stop every voice, loops included. Call it on pause, caught, floor change. */
  function stopAll() {
    for (const record of [...voices]) stopVoice(record);
    loops.clear();
    voices.clear();
  }

  /** Stop everything, close the context we opened, and forget the graph. */
  function dispose() {
    stopAll();
    try {
      if (ownsContext && ctx && typeof ctx.close === 'function') {
        const pending = ctx.close();
        if (pending && typeof pending.catch === 'function') pending.catch(() => {});
      }
    } catch {
      /* a context that will not close is still gone from here */
    }
    try {
      master?.disconnect();
      duckBus?.disconnect();
    } catch {
      /* nothing connected */
    }
    ctx = null;
    master = null;
    duckBus = null;
    paused = false;
    for (const key of Object.keys(buses)) delete buses[key];
  }

  return {
    unlock,
    play,
    setHum,
    setDuck,
    setListener,
    setPaused,
    stopAll,
    dispose,
    /** R6: is the pause screen holding the building's loops? */
    isPaused: () => paused,
    /** Is there a context to play into? */
    isUnlocked: () => Boolean(ctx),
    /** How many voices are sounding right now (loops included). */
    voiceCount: () => voices.size,
    /** The sound list, for a caller that wants to iterate it. */
    recipes: RECIPES,
    /** The key nothing is allowed to be louder than. */
    priorityCue: PRIORITY_CUE,
  };
}

export default createSound;
