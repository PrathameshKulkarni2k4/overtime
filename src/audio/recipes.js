/**
 * The sound list: one row per cue, and nothing else.
 *
 * This file is data only — no Web Audio, no browser globals — so it can be
 * imported and asserted on under vitest in node. `voices.js` holds the
 * synthesis for each key, `mix.js` holds the levels and the duck rule,
 * `subtitles.js` turns a key into the line the HUD prints.
 *
 * Every row carries, per the audio-designer checklist:
 *   key       the name `sound.play(key)` takes
 *   name      the human name of the cue
 *   recipe    the synthesis, in words, exactly as the design book lists it
 *   length    seconds. For a one-shot it is the whole sound. For a looped
 *             sound it is the length of one cycle of the loop; `looped: true`
 *             marks a sound that runs until it is stopped.
 *   layer     which bus the cue is mixed on (see MIX.layers in mix.js)
 *   gainDb    the level in dB. It is a literal here so the table reads as the
 *             sound list, and tests/audio.test.js asserts it equals
 *             MIX.layers[layer] — MIX is the one place a level is set.
 *   priority  1 is the cue the player must not miss. Lower wins.
 *   subtitle  the line printed when subtitles are on.
 *   subtitleKey  the key in src/ui/strings.js that holds that same line, so the
 *             one string table owns the wording. tests/audio-subtitles.test.js
 *             asserts every row has one, that it exists in STRINGS, and that
 *             STRINGS[key] is word for word this row's `subtitle`.
 *   variants  optional subtitle per footstep state, same table.
 *   variantKeys  the STRINGS key for each variant, same rule.
 */

export const RECIPES = Object.freeze({
  footstep_manager: Object.freeze({
    key: 'footstep_manager',
    name: 'Footstep, Manager',
    recipe: 'noise burst at 120 Hz + sine thud at 60 Hz',
    length: 0.18,
    looped: false,
    layer: 'manager',
    gainDb: -6,
    priority: 1,
    subtitle: 'footsteps, heavy',
    subtitleKey: 'sub.footstep_manager',
  }),

  caught_sting: Object.freeze({
    key: 'caught_sting',
    name: 'Caught sting',
    recipe: 'sine drop 80 to 30 Hz over 0.6 s',
    length: 0.6,
    looped: false,
    layer: 'interface',
    gainDb: -12,
    priority: 2,
    subtitle: 'caught',
    subtitleKey: 'sub.caught_sting',
  }),

  footstep_carpet: Object.freeze({
    key: 'footstep_carpet',
    name: 'Footstep, carpet',
    recipe: 'noise burst through a low-pass at 400 Hz',
    length: 0.08,
    looped: false,
    layer: 'player',
    gainDb: -14,
    priority: 3,
    subtitle: 'footsteps, slow',
    subtitleKey: 'sub.footstep_carpet',
    variants: Object.freeze({
      walk: 'footsteps, slow',
      crouch: 'footsteps, quiet',
      sprint: 'footsteps, running',
    }),
    variantKeys: Object.freeze({
      walk: 'sub.footstep_carpet.walk',
      crouch: 'sub.footstep_carpet.crouch',
      sprint: 'sub.footstep_carpet.sprint',
    }),
  }),

  keyboard: Object.freeze({
    key: 'keyboard',
    name: 'Keyboard',
    recipe: 'six short noise clicks, random pitch',
    length: 0.4,
    looped: false,
    layer: 'task',
    gainDb: -8,
    priority: 4,
    subtitle: 'keyboard clatter',
    subtitleKey: 'sub.keyboard',
  }),

  printer: Object.freeze({
    key: 'printer',
    name: 'Printer',
    recipe: '60 Hz saw with a 12 Hz amplitude pulse + paper noise',
    length: 4,
    looped: false,
    layer: 'task',
    gainDb: -8,
    priority: 4,
    subtitle: 'a printer starts',
    subtitleKey: 'sub.printer',
  }),

  stamp: Object.freeze({
    key: 'stamp',
    name: 'Stamp',
    recipe: 'short low thud + paper snap',
    length: 0.2,
    looped: false,
    layer: 'task',
    gainDb: -8,
    priority: 4,
    subtitle: 'a stamp comes down',
    subtitleKey: 'sub.stamp',
  }),

  phone_ring: Object.freeze({
    key: 'phone_ring',
    name: 'Phone ring',
    recipe: 'alternating 440 and 480 Hz, 1 s on, 2 s off',
    length: 3,
    looped: true,
    layer: 'task',
    gainDb: -8,
    priority: 4,
    subtitle: 'a phone rings',
    subtitleKey: 'sub.phone_ring',
  }),

  server_beep: Object.freeze({
    key: 'server_beep',
    name: 'Server beep',
    recipe: '1 kHz square, 60 ms',
    length: 0.06,
    looped: false,
    layer: 'task',
    gainDb: -8,
    priority: 4,
    subtitle: 'a server beeps',
    subtitleKey: 'sub.server_beep',
  }),

  lift_ding: Object.freeze({
    key: 'lift_ding',
    name: 'Lift ding',
    recipe: 'two sine partials at 880 and 1320 Hz',
    length: 0.6,
    looped: false,
    layer: 'interface',
    gainDb: -12,
    priority: 5,
    subtitle: 'the lift dings',
    subtitleKey: 'sub.lift_ding',
  }),

  email_chime: Object.freeze({
    key: 'email_chime',
    name: 'Email chime',
    recipe: 'two notes a fourth apart, sine, short decay',
    length: 0.3,
    looped: false,
    layer: 'interface',
    gainDb: -12,
    priority: 5,
    subtitle: 'a new email',
    subtitleKey: 'sub.email_chime',
  }),

  hum: Object.freeze({
    key: 'hum',
    name: 'Fluorescent hum',
    recipe: '100 Hz sawtooth + 50 Hz sine, slow tremolo',
    length: 1.43,
    looped: true,
    layer: 'hum',
    gainDb: -24,
    priority: 6,
    subtitle: 'fluorescent hum',
    subtitleKey: 'sub.hum',
  }),

  lamp_buzz: Object.freeze({
    key: 'lamp_buzz',
    name: 'Lamp buzz',
    recipe: '100 Hz saw, low volume',
    length: 1,
    looped: true,
    layer: 'hum',
    gainDb: -24,
    priority: 6,
    subtitle: 'a lamp buzzes',
    subtitleKey: 'sub.lamp_buzz',
  }),

  ambient_bed: Object.freeze({
    key: 'ambient_bed',
    name: 'Ambient bed',
    recipe: 'brown-ish noise through a low-pass at 220 Hz, slow swell',
    length: 4,
    looped: true,
    layer: 'ambient',
    gainDb: -30,
    priority: 7,
    subtitle: 'the building hums',
    subtitleKey: 'sub.ambient_bed',
  }),
});

/** Every sound key, in table order. */
export const SOUND_KEYS = Object.freeze(Object.keys(RECIPES));

/** The highest-priority cue: the one nothing is allowed to be louder than. */
export const PRIORITY_CUE = 'footstep_manager';

/** Priority numbers, lowest number first. The mix order, in one place. */
export const PRIORITY_ORDER = Object.freeze(
  [...SOUND_KEYS].sort((a, b) => RECIPES[a].priority - RECIPES[b].priority || a.localeCompare(b)),
);

/**
 * The recipe for a key, or null. Never throws on an unknown key.
 * @param {string} key
 * @returns {object|null}
 */
export function recipeFor(key) {
  return Object.prototype.hasOwnProperty.call(RECIPES, key) ? RECIPES[key] : null;
}
