/**
 * Q15 — the inbox is the tension (docs/plan-queue.md).
 *
 * The row's "done when": a new-mail chime and a small unread counter when an
 * email arrives; the sender line on the email panel; the 9:00 am countdown
 * beside the clock, so the deadline is always on screen.
 *
 * Acceptance: an email arriving plays the chime and raises the counter; the
 * countdown reads the real clock.
 *
 * What is checked here:
 *   1. the chime: a recipe in the sound list (interface bus, one shot, quiet,
 *      a `sub.new_mail` caption) with a synthesis voice and a call site
 *   2. the arrival: Game.deliverEmail() is the one place an email lands - it
 *      plays the ping, raises the counter, and hands the panel the mail
 *   3. the counter: counts up on arrival, empties on a read, silent when 0
 *   4. the sender line: the panel prints 'From: <sender>' from the string table
 *   5. the countdown: the building's own clock's end minus its own minutes -
 *      not a wall-clock timer - wrapping to 9:00 am and clamping at 0
 *   6. the strings: every new one is in the table, and none is hardcoded
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { CONFIG } from '../src/config.js';
import { RECIPES, SOUND_KEYS } from '../src/audio/recipes.js';
import { MIX, computeGainDb } from '../src/audio/mix.js';
import { hasVoice } from '../src/audio/voices.js';
import { subtitleFor } from '../src/audio/subtitles.js';
import { STRINGS, SUBTITLE_KEYS, SUBTITLE_MAX_LENGTH, TASK_KEYS, fill } from '../src/ui/strings.js';
import { Clock } from '../src/systems/Clock.js';
import { Game } from '../src/core/Game.js';
import { minutesToDeadline, deadlineLine } from '../src/ui/Hud.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(root('../index.html'), 'utf8');
const css = readFileSync(root('../src/styles.css'), 'utf8');
const hudSrc = readFileSync(root('../src/ui/Hud.js'), 'utf8');
const panelSrc = readFileSync(root('../src/ui/EmailPanel.js'), 'utf8');
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');

/** The deadline the night runs to, as the building's clock writes it. */
const DEADLINE_LABEL = '9:00 am';

/* ------------------------------------------------------------- the fake DOM */

function makeDom() {
  const els = new Map();

  class El {
    constructor(id) {
      this.id = id;
      this._text = '';
      this.className = '';
      this.style = {};
      this.dataset = {};
      this.attrs = {};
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
    get textContent() { return this._text; }
    set textContent(value) { this._text = String(value ?? ''); this.children = []; }
    appendChild(child) { this.children.push(child); return child; }
    addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
    fire(type, event = {}) {
      const e = {
        type,
        defaultPrevented: false,
        stopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {},
        stopImmediatePropagation() { this.stopped = true; },
        ...event,
      };
      for (const fn of this.handlers[type] ?? []) fn(e);
      return e;
    }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    getAttribute(name) { return this.attrs[name]; }
    focus() {}
  }

  const initialClasses = new Map();
  for (const m of html.matchAll(/<[^>]*id="([^"]+)"[^>]*>/g)) {
    const cls = /class="([^"]*)"/.exec(m[0]);
    initialClasses.set(m[1], cls ? cls[1].split(/\s+/).filter(Boolean) : []);
  }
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
    body: byId('body'),
    addEventListener: () => {},
  };
  const window = { addEventListener: () => {}, removeEventListener: () => {} };
  return { byId, document, window };
}

/** A storage double: one string in, one string out, like localStorage. */
function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

let savedDocument;
let savedWindow;
let savedStorage;

beforeEach(() => {
  savedDocument = globalThis.document;
  savedWindow = globalThis.window;
  savedStorage = globalThis.localStorage;
});

afterEach(() => {
  globalThis.document = savedDocument;
  globalThis.window = savedWindow;
  if (savedStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = savedStorage;
});

/** A Hud over a fresh fake DOM. */
async function makeHud() {
  const dom = makeDom();
  globalThis.document = dom.document;
  globalThis.window = dom.window;
  globalThis.localStorage = makeStorage();
  const { Hud } = await import('../src/ui/Hud.js');
  const hud = new Hud();
  return { dom, hud };
}

/** An EmailPanel over a fresh fake DOM. */
async function makePanel() {
  const dom = makeDom();
  globalThis.document = dom.document;
  globalThis.window = dom.window;
  const { EmailPanel } = await import('../src/ui/EmailPanel.js');
  const panel = new EmailPanel();
  return { dom, panel };
}

/** A sound system that records what it was asked to play. */
function recorder() {
  return {
    played: [],
    play(key) { this.played.push(key); return true; },
  };
}

/** One frame of HUD state for a clock, in the shape Game.update() hands over. */
function view(clock) {
  return { clock, state: 'patrol', noise: 0, maxNoise: 12, objective: '', keycard: 0 };
}

/* ----------------------------------------------------------------- the chime */

describe('Q15: the new-mail chime', () => {
  it('is a recipe in the sound list: interface bus, one shot, quiet, its own caption', () => {
    expect(SOUND_KEYS).toContain('new_mail');
    const recipe = RECIPES.new_mail;
    expect(recipe.key).toBe('new_mail');
    expect(recipe.name).toBeTruthy();
    expect(recipe.recipe).toBeTruthy();
    // it is a cue from the panel, not a thing in the room: the interface bus,
    // the same one the filing chime rides, and it never loops
    expect(recipe.layer).toBe('interface');
    expect(recipe.gainDb).toBe(MIX.layers.interface);
    expect(recipe.gainDb).toBeLessThan(0);
    expect(recipe.looped).toBe(false);
    expect(recipe.length).toBeGreaterThan(0);
    expect(recipe.length).toBeLessThanOrEqual(0.5);
    // the caption lives in the one string table
    expect(recipe.subtitleKey).toBe('sub.new_mail');
    expect(STRINGS[recipe.subtitleKey]).toBe(recipe.subtitle);
    expect(SUBTITLE_KEYS).toContain('sub.new_mail');
  });

  it('says its line the way every cue does: a short lowercase phrase, no full stop', () => {
    const line = STRINGS['sub.new_mail'];
    expect(line).toBe(line.toLowerCase());
    expect(line.endsWith('.')).toBe(false);
    expect(line).not.toContain('!');
    expect(line.length).toBeLessThanOrEqual(SUBTITLE_MAX_LENGTH);
    expect(subtitleFor('new_mail')).toBe(line);
  });

  it('is quiet: it cannot be mixed louder than the Manager\'s footsteps', () => {
    expect(recipeHasVoice('new_mail')).toBe(true);
    expect(computeGainDb('new_mail')).toBeLessThanOrEqual(computeGainDb('footstep_manager'));
    expect(RECIPES.new_mail.priority).toBeGreaterThan(RECIPES.footstep_manager.priority);
    // it is not a quiet cue: the one thing the player must not miss
    const quiet = /const QUIET_CUES = new Set\(\[([\s\S]*?)\]\)/.exec(gameSrc);
    expect(quiet, 'QUIET_CUES is still declared in Game.js').toBeTruthy();
    expect(quiet[1]).not.toContain('new_mail');
  });

  it('plays when an email arrives - and only then', () => {
    const game = Object.create(Game.prototype);
    game.sound = recorder();
    game.hud = { unread: 0, mailArrived() { this.unread += 1; return this.unread; } };
    game.email = { key: null, receive(key) { this.key = key; return this; } };

    // an email arriving: the panel takes it, the counter goes up, the ping plays
    expect(Game.prototype.deliverEmail.call(game, 'printer')).toBe(1);
    expect(game.sound.played).toEqual(['new_mail']);
    expect(game.email.key).toBe('printer');

    // the mail the night boots with is there without a sound (chime: false)
    game.sound.played.length = 0;
    Game.prototype.deliverEmail.call(game, 'printer', { chime: false });
    expect(game.sound.played).toEqual([]);

    // the task chain is the arrival the player hears
    expect(gameSrc).toMatch(/result\.event === 'unlocked'\) this\.deliverEmail\(this\.tasks\.emailKey\)/);
    // the boot mail and the night change are the two silent ones
    expect(gameSrc).toMatch(/this\.deliverEmail\(this\.tasks\.emailKey, \{ chime: false \}\)/);
    expect(gameSrc).toMatch(/sound\.play\('new_mail'\)/);
  });
});

/** hasVoice, spelled out so a missing voice fails this file's own name. */
function recipeHasVoice(key) {
  return hasVoice(key) && typeof RECIPES[key] === 'object';
}

/* --------------------------------------------------------------- the counter */

describe('Q15: the unread counter', () => {
  it('starts empty, counts arrivals, and empties again on a read', async () => {
    const { dom, hud } = await makeHud();
    const el = dom.byId('unread');
    // nothing unread: no text, so the CSS (:empty) keeps it off the screen
    expect(el.textContent).toBe('');
    expect(hud.unreadCount).toBe(0);

    expect(hud.mailArrived()).toBe(1);
    expect(el.textContent).toBe(fill(STRINGS['hud.unread'], { count: 1 }));
    expect(el.textContent).toBe('1 unread');

    expect(hud.mailArrived()).toBe(2);
    expect(el.textContent).toBe('2 unread');

    expect(hud.clearUnread()).toBe(0);
    expect(el.textContent).toBe('');
    expect(hud.unreadCount).toBe(0);
  });

  it('carries its accessible name from the string table', async () => {
    const { dom } = await makeHud();
    expect(dom.byId('unread').attrs['aria-label']).toBe(STRINGS['hud.unread.label']);
    expect(dom.byId('unread').attrs['aria-label']).toBeTruthy();
  });

  it('is hidden by the stylesheet whenever it is empty', () => {
    expect(css).toMatch(/#unread:empty \{[^}]*display: none/);
    expect(css).toMatch(/#deadline:empty \{[^}]*display: none/);
  });

  it('is raised by the arrival and cleared when the panel is opened', async () => {
    const { dom, hud } = await makeHud();
    const { panel } = await makePanel();
    // the wiring the Game constructor makes: the panel says it was read, and
    // the HUD is where the count lives
    expect(gameSrc).toMatch(/this\.email\.onRead = \(\) => \{/);
    expect(gameSrc).toMatch(/if \(this\.hud\) this\.hud\.clearUnread\(\);/);
    panel.onRead = () => hud.clearUnread();

    const game = Object.create(Game.prototype);
    game.sound = recorder();
    game.hud = hud;
    game.email = panel;
    Game.prototype.deliverEmail.call(game, 'printer');
    expect(dom.byId('unread').textContent).toBe('1 unread');
    expect(game.sound.played).toEqual(['new_mail']);

    // holding Tab opens the panel: that is the read, and the counter clears
    panel.setVisible(true);
    expect(dom.byId('unread').textContent).toBe('');
    expect(panel.visible).toBe(true);

    // letting Tab go and holding it again re-fires the read, never the count
    panel.setVisible(false);
    panel.setVisible(true);
    expect(dom.byId('unread').textContent).toBe('');
    expect(hud.unreadCount).toBe(0);
  });

  it('the panel calls onRead once per opening, not on every frame it is held', async () => {
    const { panel } = await makePanel();
    let reads = 0;
    panel.onRead = () => { reads += 1; };
    panel.setVisible(true);
    panel.setVisible(true);
    panel.setVisible(true);
    expect(reads).toBe(1);
    panel.setVisible(false);
    expect(reads).toBe(1);
    panel.setVisible(true);
    expect(reads).toBe(2);
  });
});

/* ------------------------------------------------------------ the sender line */

describe('Q15: the sender line on the email panel', () => {
  it('prints "From: <sender>" from the string table for every task email', async () => {
    const { dom, panel } = await makePanel();
    for (const key of TASK_KEYS) {
      panel.receive(key);
      expect(dom.byId('email-from').textContent, key)
        .toBe(`${STRINGS['email.label.from']}: ${STRINGS[`email.${key}.from`] ?? ''}`);
    }
  });

  it('is the first thing on the panel, above the subject and the body', () => {
    const panelHtml = /<div id="email-panel"[\s\S]*?<\/div>\s*<\/div>|<div id="email-panel"[\s\S]*?<div class="email-body" id="email-body"><\/div>/.exec(html);
    expect(panelHtml, 'the email panel is in the markup').toBeTruthy();
    const from = html.indexOf('id="email-from"');
    expect(from).toBeGreaterThan(-1);
    expect(from).toBeLessThan(html.indexOf('id="email-subject"'));
    expect(from).toBeLessThan(html.indexOf('id="email-body"'));
  });

  it('never hardcodes the label: it comes from STRINGS', () => {
    expect(panelSrc).toContain("STRINGS['email.label.from']");
    // no comment stripped: only the code is asked
    const code = panelSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toContain('From: ');
  });
});

/* ------------------------------------------------------- the 9:00 am countdown */

describe('Q15: the 9:00 am countdown beside the clock', () => {
  it('reads the real clock: 8:14 pm at the start of the night is 766 minutes to 9:00 am', async () => {
    const { dom, hud } = await makeHud();
    const clock = new Clock();
    hud.update(view(clock));
    // the deadline is the night's own end, and the minutes are its own minutes
    expect(clock.startMinutes).toBe(CONFIG.clock.startMinutes);
    expect(clock.endMinutes).toBe(CONFIG.clock.endMinutes);
    expect(dom.byId('deadline').textContent)
      .toBe(fill(STRINGS['hud.deadline'], { time: DEADLINE_LABEL, minutes: 766 }));
    expect(dom.byId('deadline').textContent).toBe('to 9:00 am · 766 min');
    expect(hud.deadlineMinutes).toBe(766);
  });

  it('counts down as the clock ticks, on the clock\'s own rate', async () => {
    const { dom, hud } = await makeHud();
    const clock = new Clock();
    hud.update(view(clock));
    const before = dom.byId('deadline').textContent;

    clock.tick(60); // 60 s at 0.4 game minutes a second = 24 minutes of the night
    hud.update(view(clock));
    expect(dom.byId('deadline').textContent).toBe('to 9:00 am · 742 min');
    expect(dom.byId('deadline').textContent).not.toBe(before);

    // filing a task jumps the clock forty minutes: the countdown drops with it
    clock.advance(CONFIG.clock.taskJump);
    hud.update(view(clock));
    expect(dom.byId('deadline').textContent).toBe('to 9:00 am · 702 min');
  });

  it('wraps to 9:00 am and clamps at 0 when the night is over', async () => {
    const { dom, hud } = await makeHud();
    const clock = new Clock();

    clock.minutes = clock.endMinutes - 1;
    hud.update(view(clock));
    expect(dom.byId('deadline').textContent).toBe('to 9:00 am · 1 min');

    clock.minutes = clock.endMinutes;
    hud.update(view(clock));
    expect(clock.done).toBe(true);
    expect(dom.byId('deadline').textContent).toBe('to 9:00 am · 0 min');
    expect(hud.deadlineMinutes).toBe(0);

    // past the deadline the clock stays at 9:00 am and the countdown stays at 0
    clock.minutes = clock.endMinutes + 90;
    hud.update(view(clock));
    expect(dom.byId('deadline').textContent).toBe('to 9:00 am · 0 min');
    expect(minutesToDeadline({ minutes: 9999, endMinutes: 1980 })).toBe(0);
  });

  it('reads the clock, never the wall clock: no timer, no Date.now', async () => {
    const { dom, hud } = await makeHud();
    const clock = new Clock();
    hud.update(view(clock));
    const line = dom.byId('deadline').textContent;
    // the same clock gives the same line, however many frames go by
    for (let i = 0; i < 5; i += 1) hud.update(view(clock));
    expect(dom.byId('deadline').textContent).toBe(line);
    // and the deadline maths holds no timer of its own: a paused night, where
    // Game stops ticking the clock, stops the countdown with it
    expect(hudSrc).not.toMatch(/Date\.now/);
    expect(hudSrc).not.toMatch(/performance\.now/);
    expect(hudSrc).not.toMatch(/setInterval/);
    // the two numbers it is built from are the ones the HUD already shows
    expect(deadlineLine(clock)).toBe(line);
    expect(deadlineLine({ minutes: clock.minutes + 1, endMinutes: clock.endMinutes }))
      .toBe('to 9:00 am · 765 min');
  });

  it('says nothing when the clock cannot say - a stub with no numbers on it', async () => {
    const { dom, hud } = await makeHud();
    hud.update({ clock: { label: '9:02 pm' }, state: 'patrol', noise: 0, maxNoise: 12, objective: '' });
    expect(dom.byId('clock').textContent).toBe('9:02 pm');
    expect(dom.byId('deadline').textContent).toBe('');
    expect(hud.deadlineMinutes).toBeNull();
    expect(deadlineLine(null)).toBe('');
    expect(minutesToDeadline({})).toBeNull();
  });
});

/* ------------------------------------------------------------------ the strings */

describe('Q15: every new string is in the one table and none is hardcoded', () => {
  const NEW_KEYS = ['hud.deadline', 'hud.unread', 'hud.unread.label', 'sub.new_mail'];

  it('has a value for each of the new keys, and none is empty', () => {
    for (const key of NEW_KEYS) {
      expect(typeof STRINGS[key], key).toBe('string');
      expect(STRINGS[key].trim().length, `${key} is empty`).toBeGreaterThan(0);
    }
  });

  it('fills its placeholders from the caller', () => {
    expect(fill(STRINGS['hud.deadline'], { time: '9:00 am', minutes: 42 })).toBe('to 9:00 am · 42 min');
    expect(fill(STRINGS['hud.unread'], { count: 3 })).toBe('3 unread');
  });

  it('is not written into the UI code or the markup', () => {
    for (const key of NEW_KEYS) {
      const text = STRINGS[key];
      expect(hudSrc, `${key} in Hud.js`).not.toContain(text);
      expect(panelSrc, `${key} in EmailPanel.js`).not.toContain(text);
      expect(html, `${key} in index.html`).not.toContain(text);
    }
    expect(hudSrc).toContain("STRINGS['hud.deadline']");
    expect(hudSrc).toContain("STRINGS['hud.unread']");
    expect(hudSrc).toContain("STRINGS['hud.unread.label']");
  });

  it('puts both elements in the top strip with the clock, so the deadline is always on screen', () => {
    const strip = /<div class="hud-top">([\s\S]*?)<\/div>/.exec(html);
    expect(strip, 'the top strip is in the markup').toBeTruthy();
    expect(strip[1]).toContain('id="clock"');
    expect(strip[1]).toContain('id="deadline"');
    expect(strip[1]).toContain('id="unread"');
    // both ship empty: nothing is written into the markup
    expect(html).toMatch(/id="deadline"[^>]*><\/span>/);
    expect(html).toMatch(/id="unread"[^>]*><\/span>/);
  });
});
