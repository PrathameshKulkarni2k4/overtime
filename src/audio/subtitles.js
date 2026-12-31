/**
 * Subtitles: a played sound becomes one line of text with a direction.
 *   play('footstep_carpet', { pan: -1 })  ->  "[left] footsteps, slow"
 * The strings come from RECIPES, so there is exactly one place a cue's wording
 * lives and the recipe count and the subtitle count are always equal.
 */

import { RECIPES } from './recipes.js';
import { MIX } from './mix.js';

/**
 * The direction word for a pan, or null when the caller gave no pan at all
 * (an interface sound with no position in the world).
 * @param {number|undefined|null} pan -1..1
 * @returns {'left'|'right'|'centre'|null}
 */
export function directionFor(pan) {
  if (pan == null || !Number.isFinite(pan)) return null;
  if (pan <= -MIX.panDeadZone) return 'left';
  if (pan >= MIX.panDeadZone) return 'right';
  return 'centre';
}

/**
 * The subtitle line for a sound.
 * @param {string} name sound key
 * @param {{pan?: number, variant?: string}} [opts] pan -1..1; variant picks a
 *   variant string (footstep_carpet: walk | crouch | sprint)
 * @returns {string} the line, or '' for an unknown key
 */
export function subtitleFor(name, opts = {}) {
  const recipe = RECIPES[name];
  if (!recipe) return '';
  const text = (opts.variant && recipe.variants && recipe.variants[opts.variant]) || recipe.subtitle;
  const direction = directionFor(opts.pan);
  return direction ? `[${direction}] ${text}` : text;
}

/**
 * The subtitle for every sound key, as a flat object — the shape
 * src/audio/subtitles.json ships in. tests/audio.test.js asserts the two agree.
 * @returns {Record<string, string>}
 */
export function subtitleTable() {
  const table = {};
  for (const key of Object.keys(RECIPES)) table[key] = subtitleFor(key);
  return table;
}
