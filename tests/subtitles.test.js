/**
 * Q4 — subtitles to 13 of 13 (docs/ROADMAP.md row 8, docs/plan-queue.md).
 *
 * The row's "done when" is: every recipe in src/audio/recipes.js has a subtitle
 * string and a call site. The subtitle half is data and is checked here from
 * the recipe table itself. The call-site half is checked from the source text
 * the way tests/ui-a11y-settings.test.js checks the A-12 call sites: every one
 * of the 13 keys is played from game code outside src/audio, either by a
 * `sound.play('<key>'` of its own or through a row of TASK_CUES.
 *
 * Then the same rule is measured end to end in node: the cue's line goes
 * through createSound's onSubtitle into Hud.subtitle and lands as the text of
 * #subtitle, which is the element the HUD subtitle line is.
 *
 * The one gap Q4 closed: the fifth task (signature) completed with no cue at
 * all, so the last job of the night was silent and had no caption.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { RECIPES, SOUND_KEYS, recipeFor } from '../src/audio/recipes.js';
import { subtitleFor, subtitleTable } from '../src/audio/subtitles.js';
import { createSound } from '../src/audio/Sound.js';
import { TASK_ORDER } from '../src/systems/TaskSystem.js';
import { Game } from '../src/core/Game.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const srcDir = root('../src/');
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const html = readFileSync(root('../index.html'), 'utf8');

/** Every .js file under src/, minus the audio module: the call sites are outside it. */
function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = `${dir}${name}`;
    if (statSync(full).isDirectory()) out.push(...sourceFiles(`${full}/`));
    else if (name.endsWith('.js')) out.push(full);
  }
  return out;
}

const audioDir = `${srcDir}audio/`;
const callSiteSrc = sourceFiles(srcDir)
  .filter((file) => !file.startsWith(audioDir))
  .map((file) => readFileSync(file, 'utf8'))
  .join('\n');

/** TASK_CUES as Game.js writes it: task id -> sound key. */
function taskCues() {
  const found = /const TASK_CUES = \{([^}]*)\}/.exec(gameSrc);
  expect(found, 'Game.js has a TASK_CUES table').toBeTruthy();
  const out = {};
  for (const pair of found[1].matchAll(/(\w+)\s*:\s*'([\w-]+)'/g)) out[pair[1]] = pair[2];
  return out;
}

/** QUIET_CUES as Game.js writes it: the cues captioned only on a free line. */
function quietCues() {
  const found = /const QUIET_CUES = new Set\(\[([\s\S]*?)\]\)/.exec(gameSrc);
  expect(found, 'Game.js has a QUIET_CUES set').toBeTruthy();
  return [...found[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
}

/**
 * Q12: the sound keys Game.js plays through its night-sound table
 * (`sound: '<key>'` in NIGHT_CUE_TIMERS) - the same kind of call site a
 * TASK_CUES row is, one table down.
 */
function nightCues() {
  return [...gameSrc.matchAll(/sound:\s*'([a-z_]+)'/g)].map((m) => m[1]);
}

/** The sound key a task's completed hold plays, or null. */
function cueForTask(taskId) {
  return taskCues()[taskId] ?? null;
}

/**
 * Does this key have a call site in game code? A literal `sound.play('<key>'`
 * anywhere outside src/audio, a TASK_CUES row that plays it through
 * `sound.play(cue, ...)`, or a Q12 NIGHT_CUE_TIMERS row that plays it the same
 * way from updateNightSounds().
 */
function hasCallSite(key) {
  if (Object.values(taskCues()).includes(key)) return true;
  if (nightCues().includes(key)) return true;
  return new RegExp(`\\.play\\(\\s*'${key}'`).test(callSiteSrc);
}

/* ------------------------------------------------------ 13 of 13: the rule */

describe('Q4: 13 of 13 — every recipe has a subtitle and a call site', () => {
  it('is twenty cues now: Q4\'s thirteen, Q12\'s five night sounds, Q15\'s and Q17\'s', () => {
    // Q12: the building's night sounds are five new recipes (hvac_hum,
    // rain_glass, printer_far, door_far, lift_ding_far), so the Q4 count of 13
    // moves to 18. Nothing was removed: the first thirteen are unchanged.
    // Q15: the new-mail ping (new_mail) is the nineteenth.
    // Q17: the badge reader beside the lift (badge_beep) is the twentieth.
    expect(SOUND_KEYS.length).toBe(20);
    expect(SOUND_KEYS.slice(0, 13)).toEqual([
      'footstep_manager', 'caught_sting', 'footstep_carpet', 'keyboard', 'printer',
      'stamp', 'phone_ring', 'server_beep', 'lift_ding', 'email_chime', 'hum',
      'lamp_buzz', 'ambient_bed',
    ]);
    expect(SOUND_KEYS.every((key) => recipeFor(key) === RECIPES[key])).toBe(true);
  });

  for (const key of SOUND_KEYS) {
    it(`${key}: has a subtitle string`, () => {
      const recipe = RECIPES[key];
      expect(typeof recipe.subtitle, `${key} subtitle`).toBe('string');
      expect(recipe.subtitle.trim().length, `${key} subtitle`).toBeGreaterThan(0);
      expect(subtitleFor(key), `${key} caption`).toBe(recipe.subtitle);
      expect(JSON.parse(readFileSync(root('../src/audio/subtitles.json'), 'utf8'))[key], `${key} in subtitles.json`)
        .toBe(recipe.subtitle);
    });

    it(`${key}: has a call site in game code, outside src/audio`, () => {
      expect(hasCallSite(key), `${key} is played from src/ outside src/audio`).toBe(true);
    });
  }

  it('the shipped subtitle table covers exactly the recipes', () => {
    const table = subtitleTable();
    expect(Object.keys(table).sort()).toEqual([...SOUND_KEYS].sort());
    for (const key of SOUND_KEYS) expect(table[key].trim().length, key).toBeGreaterThan(0);
  });

  it('a key is only counted when the call site is a real sound.play', () => {
    // A key that is not in TASK_CUES has to be named in a play() call of its own.
    const cues = taskCues();
    // Q12: a NIGHT_CUE_TIMERS row is the same kind of call site as a TASK_CUES
    // row - updateNightSounds() plays it - so those keys are counted there.
    const night = nightCues();
    for (const key of SOUND_KEYS) {
      if (Object.values(cues).includes(key)) continue;
      if (night.includes(key)) continue;
      expect(callSiteSrc, key).toMatch(new RegExp(`\\.play\\(\\s*'${key}'`));
    }
    // ...and a TASK_CUES row is only a call site because playTaskCue() plays it.
    expect(gameSrc).toContain('this.sound.play(cue, { position: this.tasks.task.origin })');
    expect(gameSrc).toContain("if (result.event === 'complete') this.playTaskCue()");
  });

  it('the player\'s own footsteps stay the only quiet cue of Q4 (audit A-12)', () => {
    // Q12: the building's night sounds and the desk phone joined the quiet
    // rule (Game.js QUIET_CUES), so the list is no longer the one entry Q4
    // pinned. The player's own step is still on it, first, and the priority cue
    // is still not.
    const names = quietCues();
    expect(names[0]).toBe('footstep_carpet');
    expect(names).not.toContain('footstep_manager');
    expect(names).toEqual([
      'footstep_carpet',
      'hvac_hum',
      'rain_glass',
      'printer_far',
      'door_far',
      'lift_ding_far',
      'phone_ring',
    ]);
    expect(gameSrc).toContain('this.hud.subtitle(line, { quiet: Boolean(info && QUIET_CUES.has(info.name)) })');
  });
});

/* --------------------------------------------------- every task makes a cue */

describe('Q4: every task in TASK_ORDER makes a cue on its own event', () => {
  /**
   * The two tasks whose cue is not a completion row in TASK_CUES: the printer
   * plays its own cue when the hold on it starts, and the server beeps every
   * beepSeconds while the hold is down.
   */
  const OWN_CUE = {
    printer: { key: 'printer', needle: "this.sound.play('printer', { position: { x: item.x, z: item.z } })" },
    server: { key: 'server_beep', needle: "if (result.event === 'beep') this.sound.play('server_beep', { position: this.tasks.task.origin })" },
  };

  it('every one of the five tasks has a cue: a TASK_CUES row, or its own play()', () => {
    expect(TASK_ORDER).toEqual(['printer', 'file', 'stamp', 'server', 'signature']);
    for (const id of TASK_ORDER) {
      const own = OWN_CUE[id];
      if (own) {
        expect(cueForTask(id), `${id} is played by its own event, not TASK_CUES`).toBe(null);
        expect(RECIPES[own.key], `${id} -> ${own.key} is a recipe`).toBeTruthy();
        expect(gameSrc, `${id} plays ${own.key}`).toContain(own.needle);
        continue;
      }
      const key = cueForTask(id);
      expect(key, `${id} has a task cue`).toBeTruthy();
      expect(RECIPES[key], `${id} -> ${key} is a recipe`).toBeTruthy();
    }
  });

  it('the signature — the one task that had no cue — now plays one on completion', () => {
    const played = [];
    const fake = {
      tasks: { taskId: 'signature', task: { origin: { x: 12, z: 30 } } },
      sound: { play: (name, opts) => { played.push({ name, opts }); return { name, subtitle: 'x' }; } },
    };
    Game.prototype.playTaskCue.call(fake);
    expect(played.length).toBe(1);
    expect(played[0].name).toBe(cueForTask('signature'));
    expect(played[0].opts.position).toEqual({ x: 12, z: 30 });
  });

  it('a task with no cue row plays nothing at all (the shape of the old bug)', () => {
    const played = [];
    const fake = {
      tasks: { taskId: 'not-a-task', task: { origin: { x: 0, z: 0 } } },
      sound: { play: (name) => { played.push(name); return null; } },
    };
    expect(Game.prototype.playTaskCue.call(fake)).toBe(null);
    expect(played).toEqual([]);
  });
});

/* --------------------------------------- the caption reaches the subtitle line */

// A small DOM, enough to drive the Hud: the same shape tests/ui-options.test.js
// uses for the subtitle line.
function makeDom() {
  class El {
    constructor(id) {
      this.id = id;
      this.textContent = '';
      this.className = '';
      this.style = { setProperty: (name, value) => { this.style[name] = value; } };
      this.dataset = {};
      this.children = [];
      this.handlers = {};
      this.attrs = {};
      this.value = '';
      this.checked = false;
      const classes = new Set();
      this.classList = {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      };
    }
    appendChild(child) { this.children.push(child); return child; }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    getAttribute(name) { return this.attrs[name] ?? null; }
    focus() { this.focused = true; }
    addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
  }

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
  const winHandlers = {};
  const document = {
    getElementById: byId,
    querySelector: (sel) => byId(`selector:${sel}`),
    createElement: (tag) => new El(tag),
    documentElement: new El('html'),
    body: new El('body'),
  };
  const window = { addEventListener: (type, fn) => { (winHandlers[type] ??= []).push(fn); } };
  return { byId, document, window };
}

describe('Q4: the cue is what reaches the HUD subtitle line', () => {
  let dom;
  let Hud;
  let settings;

  beforeEach(async () => {
    vi.useFakeTimers();
    dom = makeDom();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    ({ Hud } = await import('../src/ui/Hud.js'));
    ({ settings } = await import('../src/ui/Settings.js'));
    settings.reset();
  });

  afterEach(() => {
    settings.reset();
    vi.useRealTimers();
    delete globalThis.document;
    delete globalThis.window;
  });

  /** The sound system wired the way Game.js wires it. */
  function soundInto(hud) {
    const quiet = new Set(quietCues());
    return createSound({
      listener: { x: 0, z: 0, yaw: 0 },
      onSubtitle: (line, info) => hud.subtitle(line, { quiet: Boolean(info && quiet.has(info.name)) }),
    });
  }

  it('#subtitle is the element the subtitle line is', () => {
    const hud = new Hud();
    expect(hud.subtitleEl).toBe(dom.byId('subtitle'));
    expect(html).toContain('id="subtitle"');
  });

  it('every one of the cues puts its caption on #subtitle', () => {
    const hud = new Hud();
    const sound = soundInto(hud);
    const el = dom.byId('subtitle');

    for (const key of SOUND_KEYS) {
      hud.hideSubtitle();
      const handle = sound.play(key, { position: { x: 2, z: 1 } });
      expect(handle, key).toBeTruthy();
      expect(el.textContent, key).toBe(handle.subtitle);
      expect(el.textContent, key).toContain(RECIPES[key].subtitle);
      expect(el.classList.contains('hidden'), `${key} is on screen`).toBe(false);
    }
  });

  it('a positioned cue carries the direction word, an interface cue does not', () => {
    const hud = new Hud();
    const sound = soundInto(hud);
    const el = dom.byId('subtitle');

    hud.hideSubtitle();
    const placed = sound.play('lift_ding', { position: { x: 0, z: 4 } });
    expect(el.textContent).toMatch(/^\[(left|right|centre)\] the lift dings$/);
    expect(el.textContent).toBe(subtitleFor('lift_ding', { pan: placed.pan }));

    hud.hideSubtitle();
    sound.play('email_chime');
    expect(el.textContent).toBe('a new email');
  });

  it('the quiet cue never captions over a line that is already up', () => {
    const hud = new Hud();
    const sound = soundInto(hud);
    const el = dom.byId('subtitle');

    hud.hideSubtitle();
    sound.play('stamp', { position: { x: 2, z: 1 } });
    const loud = el.textContent;
    expect(loud).toContain('a stamp comes down');

    sound.play('footstep_carpet', { position: { x: 1, z: 1 }, variant: 'walk' });
    expect(el.textContent, 'the quiet cue did not take the line').toBe(loud);

    hud.hideSubtitle();
    sound.play('footstep_carpet', { position: { x: 1, z: 1 }, variant: 'walk' });
    expect(el.textContent, 'on a free line the quiet cue is captioned').toContain('footsteps, slow');
  });

  it('the signature hold captions the HUD: the Q4 cue end to end', () => {
    const hud = new Hud();
    const sound = soundInto(hud);
    const el = dom.byId('subtitle');
    hud.hideSubtitle();

    const fake = {
      tasks: { taskId: 'signature', task: { origin: { x: 4, z: 6 } } },
      sound,
    };
    const handle = Game.prototype.playTaskCue.call(fake);
    expect(handle.name).toBe('stamp');
    expect(el.textContent).toBe(subtitleFor('stamp', { pan: handle.pan }));
    expect(el.textContent).toContain('a stamp comes down');
    expect(el.classList.contains('hidden')).toBe(false);

    // It comes down off the line on its own after SUBTITLE_SECONDS.
    vi.advanceTimersByTime(2500);
    expect(el.classList.contains('hidden')).toBe(true);
  });

  it('with subtitles switched off no cue reaches the line', () => {
    const hud = new Hud();
    settings.set('subtitles', false);
    const sound = soundInto(hud);
    const el = dom.byId('subtitle');
    hud.hideSubtitle();
    sound.play('stamp', { position: { x: 2, z: 1 } });
    expect(el.classList.contains('hidden')).toBe(true);
    expect(el.textContent).toBe('');
  });
});
