import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { RECIPES, SOUND_KEYS, PRIORITY_CUE } from '../src/audio/recipes.js';
import { subtitleFor, subtitleTable, subtitleText } from '../src/audio/subtitles.js';
import { createSound } from '../src/audio/Sound.js';
import {
  STRINGS,
  SUBTITLE_KEYS,
  SUBTITLE_VARIANT_KEYS,
  CUE_KEYS,
  SUBTITLE_DIRECTIONS,
  SUBTITLE_MAX_LENGTH,
} from '../src/ui/strings.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => readFileSync(root(p), 'utf8');

const gameSrc = read('../src/core/Game.js');
const shipped = JSON.parse(read('../src/audio/subtitles.json'));

/**
 * Q4: subtitles to 13 of 13.
 *
 * The recipe table is the sound list; the string table (src/ui/strings.js) is
 * the one place player-facing words live. Every row of the first names a key in
 * the second (`subtitleKey`), the key is a non-empty string, the line the HUD
 * prints is that string, and something in the game actually plays the cue.
 */

/* ------------------------------------------------------------- the recipe rows */

describe('Q4: every recipe carries a subtitle key', () => {
  it('has 20 recipes (Q4: 13, Q12: the five night sounds, Q15: the new-mail ping, Q17: the badge reader), and every one of them names a key in the string table', () => {
    expect(SOUND_KEYS).toHaveLength(20);
    for (const key of SOUND_KEYS) {
      const recipe = RECIPES[key];
      expect(typeof recipe.subtitleKey, `${key} subtitleKey`).toBe('string');
      expect(recipe.subtitleKey.trim().length, `${key} subtitleKey`).toBeGreaterThan(0);
      expect(recipe.subtitleKey, `${key} subtitleKey prefix`).toBe(`sub.${key}`);
    }
  });

  it('is 20 of 20: the keys the table exports are the keys the recipes name', () => {
    expect(SUBTITLE_KEYS).toHaveLength(20);
    expect(SUBTITLE_KEYS).toEqual(SOUND_KEYS.map((key) => RECIPES[key].subtitleKey));
    // the four fixed-direction lines the brief names are still their own four
    expect(CUE_KEYS).toHaveLength(4);
  });

  it('has a key in STRINGS for every recipe, and no subtitle is empty', () => {
    for (const key of SOUND_KEYS) {
      const subtitleKey = RECIPES[key].subtitleKey;
      const text = STRINGS[subtitleKey];
      expect(typeof text, `${key}: STRINGS['${subtitleKey}']`).toBe('string');
      expect(text.trim().length, `${key}: STRINGS['${subtitleKey}'] is empty`).toBeGreaterThan(0);
      expect(text, `${key}: no line breaks`).not.toContain('\n');
    }
    for (const key of SUBTITLE_KEYS) {
      expect(typeof STRINGS[key], key).toBe('string');
      expect(STRINGS[key].trim(), `${key} is empty`).not.toBe('');
    }
  });

  it('the string table says the same words as the recipe row: one wording, two readers', () => {
    for (const key of SOUND_KEYS) {
      const recipe = RECIPES[key];
      expect(STRINGS[recipe.subtitleKey], `${key}`).toBe(recipe.subtitle);
    }
  });

  it('captions the three footstep states through their own keys', () => {
    const recipe = RECIPES.footstep_carpet;
    expect(Object.keys(recipe.variantKeys).sort()).toEqual(['crouch', 'sprint', 'walk']);
    expect(SUBTITLE_VARIANT_KEYS).toEqual(Object.values(recipe.variantKeys));
    for (const state of ['walk', 'crouch', 'sprint']) {
      const key = recipe.variantKeys[state];
      expect(typeof STRINGS[key], key).toBe('string');
      expect(STRINGS[key].trim(), `${key} is empty`).not.toBe('');
      expect(STRINGS[key], `${key} vs variants.${state}`).toBe(recipe.variants[state]);
    }
  });

  it('keeps the caption voice: a short lowercase phrase, no full stop, no shout', () => {
    for (const key of SOUND_KEYS) {
      const text = STRINGS[RECIPES[key].subtitleKey];
      expect(text, key).toBe(text.toLowerCase());
      expect(text.endsWith('.'), key).toBe(false);
      expect(text, key).not.toContain('!');
      expect(text.length, `${key}: ${text}`).toBeLessThanOrEqual(SUBTITLE_MAX_LENGTH);
    }
    // a recipe caption carries no bracket of its own: the direction is added
    // from the real pan, by subtitles.js, when the sound has a position
    for (const key of SOUND_KEYS) {
      expect(STRINGS[RECIPES[key].subtitleKey].startsWith('['), key).toBe(false);
    }
  });
});

/* --------------------------------------------------------- the line the HUD prints */

describe('Q4: the line that reaches the subtitle line is the string', () => {
  it('subtitleFor returns the string table entry, word for word', () => {
    for (const key of SOUND_KEYS) {
      expect(subtitleFor(key), key).toBe(STRINGS[RECIPES[key].subtitleKey]);
      expect(subtitleText(key), key).toBe(STRINGS[RECIPES[key].subtitleKey]);
    }
  });

  it('adds the direction from the pan, and only when there is a pan', () => {
    for (const key of SOUND_KEYS) {
      const words = STRINGS[RECIPES[key].subtitleKey];
      expect(subtitleFor(key, { pan: -1 }), `${key} left`).toBe(`[left] ${words}`);
      expect(subtitleFor(key, { pan: 1 }), `${key} right`).toBe(`[right] ${words}`);
      expect(subtitleFor(key, { pan: 0 }), `${key} centre`).toBe(`[centre] ${words}`);
      expect(subtitleFor(key), `${key} bare`).toBe(words);
      // the two sides are in the string table's list of direction tags
      expect(SUBTITLE_DIRECTIONS, 'left').toContain('left');
      expect(SUBTITLE_DIRECTIONS, 'right').toContain('right');
    }
  });

  it('uses the variant keys for the player footsteps', () => {
    for (const state of ['walk', 'crouch', 'sprint']) {
      const key = RECIPES.footstep_carpet.variantKeys[state];
      expect(subtitleFor('footstep_carpet', { variant: state }), state).toBe(STRINGS[key]);
    }
    expect(subtitleFor('footstep_carpet', { variant: 'nope' })).toBe(STRINGS['sub.footstep_carpet']);
  });

  it('ships the same 20 lines in subtitles.json', () => {
    expect(Object.keys(shipped).sort()).toEqual([...SOUND_KEYS].sort());
    expect(shipped).toEqual(subtitleTable());
    for (const key of SOUND_KEYS) {
      expect(shipped[key], key).toBe(STRINGS[RECIPES[key].subtitleKey]);
      expect(String(shipped[key]).trim(), `${key} shipped empty`).not.toBe('');
    }
  });

  it('has nothing left for an unknown sound', () => {
    expect(subtitleFor('nope')).toBe('');
    expect(subtitleText('nope')).toBe('');
  });
});

/* --------------------------------------------------------------- the call sites */

describe('Q4: every recipe is played, so every caption can fire', () => {
  /** The keys Game.js hands to sound.play() as a literal. */
  const literalPlays = new Set(
    [...gameSrc.matchAll(/sound\.play\(\s*'([a-z_]+)'/g)].map((m) => m[1]),
  );
  /** The keys Game.js hands to sound.play() through its own tables (TASK_CUES). */
  const tablePlays = new Set();
  for (const m of gameSrc.matchAll(/const\s+([A-Z_]+)\s*=\s*\{([^}]*)\}/g)) {
    for (const pair of m[2].matchAll(/:\s*'([a-z_]+)'/g)) tablePlays.add(pair[1]);
  }
  /** Q12: the night-sound table's own rows: `sound: '<key>'` in NIGHT_CUE_TIMERS. */
  for (const m of gameSrc.matchAll(/sound:\s*'([a-z_]+)'/g)) tablePlays.add(m[1]);
  const played = new Set([...literalPlays, ...tablePlays]);

  it('finds a sound.play() site for all 20 recipes', () => {
    const missing = SOUND_KEYS.filter((key) => !played.has(key));
    expect(missing, `no call site for: ${missing.join(', ')}`).toEqual([]);
    expect(SOUND_KEYS.filter((key) => played.has(key))).toHaveLength(20);
  });

  it('wires the caption sink to the HUD once, with the quiet flag on the info', () => {
    expect(gameSrc).toContain(
      'this.hud.subtitle(line, { quiet: Boolean(info && QUIET_CUES.has(info.name)) })',
    );
    expect(gameSrc).toMatch(/this\.sound = createSound\(\{\s*\n\s*onSubtitle:/);
  });

  it('keeps the quiet-cue rule: the player\'s footsteps and Q12\'s night sounds are the quiet cues', () => {
    const quiet = /const QUIET_CUES = new Set\(\[([\s\S]*?)\]\)/.exec(gameSrc);
    expect(quiet, 'QUIET_CUES is still declared in Game.js').toBeTruthy();
    const names = [...quiet[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    // Q12: the five night sounds and the desk phone join the player's own step.
    expect(names).toEqual([
      'footstep_carpet',
      'hvac_hum',
      'rain_glass',
      'printer_far',
      'door_far',
      'lift_ding_far',
      'phone_ring',
    ]);
    // and it is the player's cue that is quiet, never the priority cue
    expect(names).not.toContain(PRIORITY_CUE);
    expect(quiet[1]).not.toContain('footstep_manager');
  });

  it('plays each cue with its own caption through createSound, and the line is the string', () => {
    const lines = [];
    const sound = createSound({ onSubtitle: (line, info) => lines.push([info.name, line]) });
    for (const key of SOUND_KEYS) sound.play(key);
    expect(lines).toEqual(SOUND_KEYS.map((key) => [key, STRINGS[RECIPES[key].subtitleKey]]));
    expect(lines).toHaveLength(20);
  });
});

/* ----------------------------------------------------------------- the HUD line */

// A minimal DOM, enough for Hud to construct in the node test env.
function makeDom() {
  class El {
    constructor(id) {
      this.id = id;
      this.textContent = '';
      this.className = '';
      this.style = {};
      this.dataset = {};
      this.children = [];
      this.handlers = {};
      const classes = new Set();
      this.classList = {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      };
    }
    appendChild(child) {
      this.children.push(child);
      return child;
    }
    addEventListener(type, fn) {
      (this.handlers[type] ??= []).push(fn);
    }
    fire(type, event = {}) {
      const e = { defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() { this.stopped = true; }, ...event };
      for (const fn of this.handlers[type] ?? []) fn(e);
      return e;
    }
    setAttribute(name, value) {
      this[name] = value;
    }
  }
  const html = read('../index.html');
  const initialClasses = new Map();
  for (const m of html.matchAll(/<[^>]*id="([^"]+)"[^>]*>/g)) {
    const cls = /class="([^"]*)"/.exec(m[0]);
    initialClasses.set(m[1], cls ? cls[1].split(/\s+/).filter(Boolean) : []);
  }
  const els = new Map();
  const byId = (id) => {
    if (!els.has(id)) {
      const el = new El(id);
      for (const c of initialClasses.get(id) ?? []) el.classList.add(c);
      els.set(id, el);
    }
    return els.get(id);
  };
  const document = {
    getElementById: byId,
    querySelector: (sel) => byId(`selector:${sel}`),
    createElement: (tag) => new El(tag),
  };
  const window = { addEventListener: () => {} };
  return { byId, document, window };
}

describe('Q4: the subtitle line shows the cue', () => {
  let dom;
  let Hud;

  beforeEach(async () => {
    vi.useFakeTimers();
    dom = makeDom();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    ({ Hud } = await import('../src/ui/Hud.js'));
  });

  it('shows each of the 20 strings, one at a time', () => {
    const hud = new Hud();
    const el = dom.byId('subtitle');
    for (const key of SOUND_KEYS) {
      const text = STRINGS[RECIPES[key].subtitleKey];
      expect(hud.subtitle(text), key).toBe(true);
      expect(el.textContent, key).toBe(text);
      expect(el.classList.contains('hidden'), key).toBe(false);
    }
    vi.advanceTimersByTime(2000);
    expect(el.classList.contains('hidden')).toBe(true);
  });

  it('shows the recipe caption that a played cue emits, through the same sink Game uses', () => {
    const hud = new Hud();
    const el = dom.byId('subtitle');
    const sound = createSound({
      onSubtitle: (line, info) =>
        hud.subtitle(line, { quiet: Boolean(info && info.name === 'footstep_carpet') }),
    });
    for (const key of SOUND_KEYS) {
      if (key === 'footstep_carpet') continue; // the quiet cue, below
      sound.play(key);
      expect(el.textContent, key).toBe(STRINGS[RECIPES[key].subtitleKey]);
    }

    // the player's own footsteps are the quiet cue: they caption only when the
    // line is free, and never over the Manager (QUIET_CUES, src/core/Game.js)
    hud.subtitle(STRINGS['sub.footstep_manager']);
    sound.play('footstep_carpet');
    expect(el.textContent).toBe('footsteps, heavy');

    hud.hideSubtitle();
    sound.play('footstep_carpet');
    expect(el.textContent).toBe(STRINGS['sub.footstep_carpet']);
  });

  it('holds the quiet cue back: the player\'s footsteps never caption over the Manager', () => {
    const hud = new Hud();
    const el = dom.byId('subtitle');

    // the Manager's step is on the line
    expect(hud.subtitle(STRINGS['sub.footstep_manager'])).toBe(true);
    expect(el.textContent).toBe('footsteps, heavy');

    // a quiet cue does not take the line away from him
    expect(hud.subtitle(STRINGS['sub.footstep_carpet'], { quiet: true })).toBe(false);
    expect(el.textContent).toBe('footsteps, heavy');

    // anything that is not quiet still does
    expect(hud.subtitle(STRINGS['sub.lift_ding'])).toBe(true);
    expect(el.textContent).toBe('the lift dings');
  });

  it('says nothing at all while subtitles are off, for any of the 20', () => {
    const hud = new Hud();
    const el = dom.byId('subtitle');
    hud.settings.set('subtitles', false);
    for (const key of SOUND_KEYS) {
      expect(hud.subtitle(STRINGS[RECIPES[key].subtitleKey]), key).toBe(false);
    }
    expect(el.classList.contains('hidden')).toBe(true);
    hud.settings.set('subtitles', true);
  });
});
