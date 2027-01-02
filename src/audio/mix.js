/**
 * The mix: every level, the duck rule, the priority order, the pan and the
 * distance roll-off. Pure maths, no Web Audio — Sound.js applies these numbers
 * to gain nodes, tests/audio.test.js asserts them.
 *
 * Levels are numbers in dB set in ONE place: MIX.layers. A recipe's own
 * `gainDb` is checked against it by the test, so the table reads as the sound
 * list and the mix reads as the mix.
 */

import { RECIPES } from './recipes.js';

export const MIX = Object.freeze({
  /**
   * The layer buses, in dB relative to full scale. Nothing is mixed on a bus
   * that is not in this table.
   */
  layers: Object.freeze({
    manager: -6, // the Manager's footsteps: the priority cue
    player: -14, // the player's own footsteps, at a sprint
    task: -8, // task objects: keyboard, printer, stamp, phone, server
    interface: -12, // lift ding, email chime, the caught sting
    hum: -24, // fluorescent hum, lamp buzz
    night: -26, // Q12: the building's own night sounds - HVAC, rain, a far printer, a door, a far lift
    ambient: -30, // the room tone
  }),

  /** The duck: -6 dB off every non-manager layer while he is close. */
  duckDb: -6,
  /** ...and "close" is 12 m, his audible radius. */
  duckRadius: 12,

  /**
   * R6: how long a building loop takes to fall silent when the pause screen
   * opens and to come back when it closes, in seconds. Short enough that the
   * screen is already quiet, long enough that it is a fade and not a cut.
   */
  pauseFade: 0.06,

  /** The noise radius that counts as a full-volume player footstep (a sprint). */
  playerRefNoise: 12,

  /** 1/r roll-off: distance at which the gain is still 0 dB. */
  rolloffRef: 2,
  /** The quietest a positional sound ever gets, as a linear gain. */
  rolloffFloor: 0.01,

  /** A pan inside this dead zone reads as centre in the subtitles. */
  panDeadZone: 0.35,

  /** How many one-shots may sound at once before the lowest priority is stolen. */
  maxVoices: 12,
});

/**
 * R6: the building's own loops — the ambient bed, the HVAC and the rain on the
 * glass. They run for the whole night, so they would run under the pause
 * screen too; these are the loops Sound.setPaused() holds to silence while the
 * screen is up and brings back to exactly the level they had on resume.
 *
 * Only these three. The fluorescent hum and the lamp buzz follow the lamps, the
 * phone ring is a task cue with its own hold, and the Manager's footsteps and
 * every one-shot cue sound on a pause exactly as they do without one — the
 * pause is not allowed to take a cue the player must not miss.
 */
export const PAUSE_LOOPS = Object.freeze(['ambient_bed', 'hvac_hum', 'rain_glass']);

/** Is this sound key one of the building's loops that the pause screen holds? */
export function isPauseLoop(name) {
  return PAUSE_LOOPS.includes(name);
}

export const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

/** dB to a linear gain. -Infinity is silence. */
export function dbToGain(db) {
  if (!Number.isFinite(db)) return 0;
  return Math.pow(10, db / 20);
}

/** A linear gain to dB. Zero is -Infinity. */
export function gainToDb(gain) {
  return gain > 0 ? 20 * Math.log10(gain) : -Infinity;
}

/**
 * The duck rule: how much of the -6 dB duck applies, 0..1.
 * @param {number} managerDistance metres from the camera to the Manager
 * @returns {number} 1 inside 12 m, 0 outside
 */
export function duckAmount(managerDistance) {
  if (!Number.isFinite(managerDistance)) return 0;
  return managerDistance <= MIX.duckRadius ? 1 : 0;
}

/** The linear gain of the shared duck bus for an amount 0..1. */
export function duckGain(amount) {
  return dbToGain(clamp(amount, 0, 1) * MIX.duckDb);
}

/**
 * The 1/r distance roll-off. 1 at or inside the reference distance, then
 * 1/r, floored so a distant cue never vanishes to nothing.
 * @param {number} distance metres
 * @returns {number} linear gain 0..1
 */
export function rolloffGain(distance) {
  if (!Number.isFinite(distance)) return 1;
  const d = Math.max(distance, MIX.rolloffRef);
  return clamp(MIX.rolloffRef / d, MIX.rolloffFloor, 1);
}

/**
 * The player's own footsteps are scaled by how much noise they are making:
 * a crouch-walk (1.2 m) is far quieter than a sprint (12 m).
 * @param {number} noiseRadius metres of noise, as NoiseField/Player report it
 * @returns {number} dB offset; -Infinity for a player standing still
 */
export function playerScaleDb(noiseRadius) {
  if (noiseRadius == null) return 0;
  const scale = clamp(noiseRadius / MIX.playerRefNoise, 0, 1);
  if (scale <= 0) return -Infinity;
  return gainToDb(scale);
}

/**
 * The stereo pan of a source: the sine of the angle between where the camera
 * looks and where the sound is. -1 hard left, 0 ahead, +1 hard right.
 * The camera is a three.js YXZ camera, so its right vector is (cos yaw, -sin yaw).
 * @param {{x:number, z:number, yaw?:number}} listener camera position and yaw
 * @param {{x:number, z:number}} source
 * @returns {number} -1..1
 */
export function panFor(listener, source) {
  if (!listener || !source) return 0;
  const dx = source.x - listener.x;
  const dz = source.z - listener.z;
  const length = Math.hypot(dx, dz);
  if (length < 1e-6) return 0;
  const yaw = Number.isFinite(listener.yaw) ? listener.yaw : 0;
  return clamp((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / length, -1, 1);
}

/** Horizontal distance from the camera to a source, in metres. */
export function distanceBetween(listener, source) {
  if (!listener || !source) return 0;
  return Math.hypot(source.x - listener.x, source.z - listener.z);
}

/**
 * The per-voice offset in dB: everything that is NOT the layer's level —
 * the player's noise scaling, the 1/r roll-off, an explicit offset, and the
 * duck when the caller asks for one. Sound.js puts this on the voice's gain
 * node; the layer bus already carries MIX.layers.
 * @param {string} name sound key
 * @param {{noiseRadius?: number, distance?: number, duck?: number, gainDb?: number}} [opts]
 * @returns {number|null} dB offset, or null for an unknown key
 */
export function voiceDeviationDb(name, opts = {}) {
  const recipe = RECIPES[name];
  if (!recipe) return null;
  let db = 0;
  if (recipe.layer === 'player') db += playerScaleDb(opts.noiseRadius);
  if (opts.distance != null) db += gainToDb(rolloffGain(opts.distance));
  if (Number.isFinite(opts.gainDb)) db += opts.gainDb;
  if (recipe.layer !== 'manager') db += MIX.duckDb * clamp(opts.duck ?? 0, 0, 1);
  return db;
}

/**
 * The absolute level of a sound in dB: its layer's level plus its own offsets,
 * including the duck when the Manager is within 12 m.
 * @param {string} name sound key
 * @param {{noiseRadius?: number, distance?: number, duck?: number, gainDb?: number,
 *          managerDistance?: number}} [opts]
 * @returns {number|null} dB, or null for an unknown key
 */
export function computeGainDb(name, opts = {}) {
  const recipe = RECIPES[name];
  if (!recipe) return null;
  const duck = opts.duck != null ? clamp(opts.duck, 0, 1) : duckAmount(opts.managerDistance);
  return MIX.layers[recipe.layer] + voiceDeviationDb(name, { ...opts, duck });
}

/** The absolute level of a sound as a linear gain, 0..1. */
export function computeGain(name, opts = {}) {
  const db = computeGainDb(name, opts);
  return db == null ? 0 : dbToGain(db);
}
