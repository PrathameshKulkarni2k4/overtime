/**
 * Q17 — the badge reader at the lift.
 *
 * A reader beside the lift door that beeps when the Manager walks past it: the
 * building logging him in, at an hour when nobody is in. It is dressing. It is
 * not in any noise field, it never reaches the Manager, it does not touch the
 * clock, the tasks or the player: it is a small sound at a fixed position.
 *
 * The rule is pure and lives here so it can be tested without a World, a scene
 * or a browser. It is edge-triggered AND time-gated:
 *
 *   - the Manager has to walk INTO the radius (he was outside it on the frame
 *     before), so standing next to the reader does not beep every frame;
 *   - and the cooldown has to have run out, so a Manager pacing in and out of
 *     the radius cannot machine-gun it.
 *
 * World.updateBadgeReader() is the one caller: it measures the Manager's
 * distance to the reader, steps this state, and hands the beep's position (the
 * reader's own) back to Game, which plays it with `sound.play('badge_beep',
 * { position })`.
 */

/** The reader's defaults, matching CONFIG.paperwork.badge. */
export const BADGE_READER_DEFAULTS = Object.freeze({
  radius: 2.2,          // metres: how close counts as walking past it
  cooldownSeconds: 3,   // seconds of quiet after one beep
});

/**
 * A fresh reader state. One per floor: the cooldown and the inside/outside
 * memory belong to the reader, not to the game.
 * @returns {{inside:boolean, cooldown:number, beeps:number}}
 */
export function createBadgeReaderState() {
  return { inside: false, cooldown: 0, beeps: 0 };
}

/**
 * One frame of the reader. Advances the cooldown by `dt` and says whether the
 * reader beeps on this frame.
 *
 * @param {{inside:boolean, cooldown:number, beeps:number}} state the reader's state (mutated)
 * @param {number} distance metres from the Manager to the reader (Infinity when he is not on this floor)
 * @param {number} dt seconds since the last frame
 * @param {{radius?:number, cooldownSeconds?:number}} [cfg]
 * @returns {boolean} true on the one frame the reader beeps
 */
export function stepBadgeReader(state, distance, dt, cfg = BADGE_READER_DEFAULTS) {
  if (!state) return false;
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const radius = Number.isFinite(cfg?.radius) ? cfg.radius : BADGE_READER_DEFAULTS.radius;
  const cooldownSeconds = Number.isFinite(cfg?.cooldownSeconds)
    ? cfg.cooldownSeconds
    : BADGE_READER_DEFAULTS.cooldownSeconds;

  state.cooldown = Math.max(0, (Number.isFinite(state.cooldown) ? state.cooldown : 0) - step);
  const inside = Number.isFinite(distance) && distance <= radius;

  let beeped = false;
  if (inside && !state.inside && state.cooldown <= 0) {
    beeped = true;
    state.cooldown = Math.max(0, cooldownSeconds);
    state.beeps = (Number.isFinite(state.beeps) ? state.beeps : 0) + 1;
  }
  state.inside = inside;
  return beeped;
}

/**
 * R3 — the reader's pilot light.
 *
 * The LED on the plate is its own little mesh with its own emissive material
 * (src/world/Kit.js badgeReaderLedGeometry, built in World.buildBadgeReader),
 * so the beep can light it without lighting the plate it sits on. The rule is
 * pure and lives here beside the beep rule, for the same reason: it can be
 * tested with no World, no scene and no browser.
 *
 * It is one number, `glow`, between 0 and 1:
 *
 *   - the beep frame takes it to 1 and holds it there for `holdSeconds`;
 *   - then it fades back to 0 over `fadeSeconds`;
 *   - nothing else lights it. Standing in the radius does not, and the
 *     cooldown is not a blink: one beep, one blink.
 *
 * hold + fade (0.34 s) is shorter than the beep's own 3 s cooldown, so the
 * light is back at rest long before the reader could read him again.
 */
export const BADGE_LED_DEFAULTS = Object.freeze({
  holdSeconds: 0.12,   // how long it stays at full after the beep, in seconds
  fadeSeconds: 0.22,   // how long it takes to fade back to rest after that
  dimIntensity: 0.12,  // the emissive it rests at (a live LED, not a dead one)
  onIntensity: 1,      // the emissive a beep takes it to
});

/**
 * A fresh pilot-light state. One per reader.
 * @returns {{remaining:number, glow:number}}
 */
export function createBadgeLedState() {
  return { remaining: 0, glow: 0 };
}

/**
 * One frame of the pilot light. Advances the fade by `dt` and returns the
 * glow, 0 at rest and 1 at full.
 *
 * @param {{remaining:number, glow:number}} state the light's state (mutated)
 * @param {boolean} beeped did the reader beep on this frame (World.updateBadgeReader's beeped)
 * @param {number} dt seconds since the last frame
 * @param {{holdSeconds?:number, fadeSeconds?:number}} [cfg]
 * @returns {number} the glow, 0..1
 */
export function stepBadgeLed(state, beeped, dt, cfg = BADGE_LED_DEFAULTS) {
  if (!state) return 0;
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const hold = Number.isFinite(cfg?.holdSeconds)
    ? Math.max(0, cfg.holdSeconds)
    : BADGE_LED_DEFAULTS.holdSeconds;
  const fade = Number.isFinite(cfg?.fadeSeconds)
    ? Math.max(0, cfg.fadeSeconds)
    : BADGE_LED_DEFAULTS.fadeSeconds;

  const before = Number.isFinite(state.remaining) ? state.remaining : 0;
  // A beep restarts the blink from full, whatever the light was doing.
  state.remaining = beeped ? hold + fade : Math.max(0, before - step);

  let glow;
  if (state.remaining <= 0) glow = 0;
  else if (fade > 0 && state.remaining < fade) glow = state.remaining / fade;
  else glow = 1;
  state.glow = glow;
  return glow;
}

/**
 * The emissive intensity for a glow: the material rests at `dimIntensity` and
 * a beep takes it to `onIntensity`. Linear in between.
 *
 * @param {number} glow 0..1, from stepBadgeLed
 * @param {{dimIntensity?:number, onIntensity?:number}} [cfg]
 * @returns {number} the emissiveIntensity to set on the LED's material
 */
export function badgeLedIntensity(glow, cfg = BADGE_LED_DEFAULTS) {
  const dim = Number.isFinite(cfg?.dimIntensity)
    ? cfg.dimIntensity
    : BADGE_LED_DEFAULTS.dimIntensity;
  const on = Number.isFinite(cfg?.onIntensity)
    ? cfg.onIntensity
    : BADGE_LED_DEFAULTS.onIntensity;
  const g = Number.isFinite(glow) ? Math.max(0, Math.min(1, glow)) : 0;
  return dim + (on - dim) * g;
}
