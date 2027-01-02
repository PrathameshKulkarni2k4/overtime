/**
 * Subtitles: a played sound becomes one line of text with a direction.
 *   play('footstep_carpet', { pan: -1 })  ->  "[left] footsteps, slow"
 * The wording is read from the one string table (src/ui/strings.js) through the
 * recipe row's `subtitleKey`, so the recipe count and the subtitle count are
 * always equal and no cue's text is written twice. The recipe row keeps its own
 * `subtitle` as the fallback and as what sounds.md and subtitles.json list;
 * tests/audio-subtitles.test.js asserts the two are the same words.
 */

import { RECIPES } from './recipes.js';
import { MIX } from './mix.js';
import { STRINGS } from '../ui/strings.js';

/**
 * The words of a cue, with no direction on it: the string table's line for the
 * recipe's `subtitleKey`, or the recipe's own subtitle when the table has no
 * such key. A variant (footstep_carpet: walk | crouch | sprint) is looked up
 * the same way through `variantKeys`.
 * @param {string} name sound key
 * @param {string} [variant]
 * @returns {string} the words, or '' for an unknown key
 */
export function subtitleText(name, variant) {
  const recipe = RECIPES[name];
  if (!recipe) return '';
  const variantKey = variant && recipe.variantKeys ? recipe.variantKeys[variant] : null;
  if (variantKey && typeof STRINGS[variantKey] === 'string') return STRINGS[variantKey];
  if (variant && recipe.variants && recipe.variants[variant]) return recipe.variants[variant];
  if (typeof STRINGS[recipe.subtitleKey] === 'string') return STRINGS[recipe.subtitleKey];
  return recipe.subtitle || '';
}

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
  const text = subtitleText(name, opts.variant);
  if (!text) return '';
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
