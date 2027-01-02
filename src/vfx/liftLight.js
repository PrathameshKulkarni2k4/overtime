/**
 * Q16: the lift car's light, flickering once as the car passes a floor.
 *
 * The ride is a set piece: the counter ticks 1 ... 2 ... 3, and on each tick
 * the light in the car dips and recovers once. The flicker is not a timer of
 * its own - the lift says which floor was just passed (Lift's `floorTick`), the
 * wiring raises this, and the pattern it plays is a pure function of that floor
 * number and the number of seconds since the boundary. Deterministic and
 * seeded the way the rest of the game is (seededRandom, as Lighting.js uses):
 * the same floor always plays the same flicker, and two floors never play the
 * same one.
 *
 * No draw call of its own: the light it drives is the lift's own indicator
 * above the door (World.setFloorIndicatorLight), whose emissive is multiplied
 * by `level`. `level` is 1 - the light at full - whenever no flicker is
 * running, so a floor with nothing happening reads exactly as it did before.
 *
 * Every number lives in VFX_DEFAULTS.liftLight (src/vfx/defaults.js), and
 * CONFIG.vfx.liftLight overrides any of them.
 */
import { resolveVfxConfig } from './defaults.js';
import { seededRandom } from '../systems/Lighting.js';

/**
 * The flicker's numbers, resolved: the defaults, with any CONFIG.vfx.liftLight
 * on top.
 * @param {object} [config] the CONFIG object (or a test double of it)
 * @returns {{strength:number, seconds:number, steps:number, low:number, seed:number}}
 */
export function liftLightConfig(config) {
  const resolved = resolveVfxConfig(config).liftLight || {};
  return {
    strength: Number(resolved.strength ?? 0.85),
    seconds: Number(resolved.seconds ?? 0.4),
    steps: Math.max(1, Math.round(Number(resolved.steps ?? 6))),
    low: Number(resolved.low ?? 0.16),
    seed: Number(resolved.seed ?? 1607),
  };
}

/**
 * The levels one floor's flicker plays, from the boundary to the recovery.
 * Pure: the same floor and the same seed always give the same list.
 * @param {number} floor the floor the car has just passed
 * @param {object} [cfg] a resolved liftLight block
 * @returns {number[]} `steps` levels in [low, 1), the last one a partial recovery
 */
export function liftLightPattern(floor, cfg = liftLightConfig()) {
  const n = Math.max(1, Math.round(Number(cfg.steps) || 1));
  const low = Math.min(1, Math.max(0, Number(cfg.low) || 0));
  const rng = seededRandom((Number(cfg.seed) || 0) + Math.imul(Math.round(Number(floor) || 0), 7919));
  const out = [];
  for (let i = 0; i < n; i += 1) out.push(low + rng() * (1 - low));
  return out;
}

/**
 * The light's level `elapsed` seconds after the car passed `floor`: 1 outside
 * the flicker window, and a dip from the floor's own pattern inside it.
 * @param {number} elapsed seconds since the boundary; negative = not running
 * @param {number} floor the floor that was passed
 * @param {object} [cfg] a resolved liftLight block
 * @returns {number} 0..1, the multiplier for the lift's own light
 */
export function liftLightLevel(elapsed, floor, cfg = liftLightConfig()) {
  const seconds = Number(cfg.seconds) || 0;
  if (!(elapsed >= 0) || seconds <= 0 || elapsed >= seconds) return 1;
  const pattern = liftLightPattern(floor, cfg);
  const step = Math.min(pattern.length - 1, Math.floor((elapsed / seconds) * pattern.length));
  const dip = pattern[step];
  const strength = Math.min(1, Math.max(0, Number(cfg.strength) || 0));
  return 1 - (1 - dip) * strength;
}

/**
 * The flicker as the wiring holds it: a level that falls away once per floor.
 * `trigger(floor)` on the boundary, `update(dt)` every frame, `level` to read.
 *
 * @param {object} [config] the CONFIG object; CONFIG.vfx.liftLight overrides
 * @returns {{trigger:Function, update:Function, level:number, active:boolean,
 *            floor:number, elapsed:number, seconds:number}}
 */
export function buildLiftLight(config) {
  const cfg = liftLightConfig(config);
  let floor = 0;
  let elapsed = -1; // -1 = no flicker running

  return {
    /** A floor boundary: start that floor's flicker. */
    trigger(which) {
      floor = Math.round(Number(which) || 0);
      elapsed = 0;
      return floor;
    },
    /** @param {number} dt seconds @returns {number} the level now */
    update(dt) {
      const step = Number(dt);
      if (elapsed >= 0 && Number.isFinite(step) && step > 0) {
        elapsed += step;
        if (elapsed >= cfg.seconds) elapsed = -1;
      }
      return this.level;
    },
    /** 0..1: 1 while nothing is flickering. */
    get level() {
      return elapsed < 0 ? 1 : liftLightLevel(elapsed, floor, cfg);
    },
    get active() {
      return elapsed >= 0;
    },
    get floor() {
      return floor;
    },
    get elapsed() {
      return elapsed;
    },
    get seconds() {
      return cfg.seconds;
    },
    /** The numbers in force, for a test that wants to read them. */
    get cfg() {
      return cfg;
    },
  };
}
