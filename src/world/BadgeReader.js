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
