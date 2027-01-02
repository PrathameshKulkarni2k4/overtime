import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  STRINGS,
  CUE_KEYS,
  CONTROL_KEYS,
  SUBTITLE_DIRECTIONS,
  SUBTITLE_MAX_LENGTH,
  SUBTITLE_SECONDS,
  TASK_KEYS,
} from '../src/ui/strings.js';
import {
  SETTINGS_SPEC,
  SETTING_KEYS,
  SETTINGS_STORAGE_KEY,
  createSettings,
  defaultSettings,
  coerceSetting,
  formatSettingValue,
} from '../src/ui/Settings.js';
import { CONFIG } from '../src/config.js';
import { resolveQualityName } from '../src/render/presets.js';

// The render pipeline's numbers, read-only here: this file only checks that the
// 'quality' option reaches it, never what a preset does (tests/render.test.js).
const RENDER = CONFIG.render;

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(root('../index.html'), 'utf8');
const css = readFileSync(root('../src/styles.css'), 'utf8');
const uiDir = root('../src/ui/');
const uiFiles = readdirSync(uiDir).filter((f) => f.endsWith('.js'));
// Every UI module except the string table itself: the table is where the text
// is allowed to live.
const uiSrc = uiFiles
  .filter((f) => f !== 'strings.js')
  .map((f) => readFileSync(`${uiDir}${f}`, 'utf8'))
  .join('\n');
const uiWithStrings = uiFiles.map((f) => readFileSync(`${uiDir}${f}`, 'utf8')).join('\n');

// A small DOM, enough to drive the Hud, the pause screen and the options panel.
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
    appendChild(child) {
      this.children.push(child);
      return child;
    }
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    }
    focus() {
      this.focused = true;
    }
    addEventListener(type, fn) {
      (this.handlers[type] ??= []).push(fn);
    }
    fire(type, event = {}) {
      const e = {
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
  const window = {
    addEventListener: (type, fn) => {
      (winHandlers[type] ??= []).push(fn);
    },
  };
  const fireWindow = (type, event = {}) => {
    const e = {
      defaultPrevented: false,
      stopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopImmediatePropagation() { this.stopped = true; },
      stopPropagation() {},
      ...event,
    };
    for (const fn of winHandlers[type] ?? []) fn(e);
    return e;
  };
  return { byId, document, window, fireWindow, El };
}

/** A localStorage stand-in that remembers what was written. */
function makeStorage(seed = {}) {
  const data = { ...seed };
  return {
    data,
    getItem: (key) => (Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
  };
}

describe('settings: the option table from the design book', () => {
  // Q5 added 'reduceMotion' beside 'reduceFlicker': the table is eleven now.
  // It is its own switch because flicker (flashing light) and motion (the
  // screen moving) are two different needs. Game.applySetting('reduceMotion')
  // skips the caught cut and the respawn fade.
  it('has the eleven options the brief names, in the order the panel lists them', () => {
    expect(SETTING_KEYS).toEqual([
      'mouseSensitivity',
      'invertY',
      'fov',
      'headBob',
      'reduceFlicker',
      'reduceMotion',
      'subtitles',
      'hudScale',
      'holdToInteract',
      'difficulty',
      'quality',
    ]);
    expect(SETTING_KEYS).toHaveLength(11);
  });

  it('holds the stated ranges and defaults', () => {
    const s = SETTINGS_SPEC;
    expect(s.mouseSensitivity.kind).toBe('range');
    expect([s.mouseSensitivity.min, s.mouseSensitivity.max]).toEqual([0.0008, 0.006]);
    expect(s.mouseSensitivity.default).toBe(0.0022);
    expect(s.fov.kind).toBe('range');
    expect([s.fov.min, s.fov.max, s.fov.default]).toEqual([65, 90, 72]);
    expect(s.headBob.kind).toBe('range');
    expect([s.headBob.min, s.headBob.max]).toEqual([0, 100]);
    expect(s.hudScale.kind).toBe('range');
    expect([s.hudScale.min, s.hudScale.max]).toEqual([80, 140]);
    expect(s.invertY.kind).toBe('checkbox');
    expect(s.reduceFlicker.kind).toBe('checkbox');
    // Q5: reduce motion, a checkbox of its own, off by default
    expect(s.reduceMotion.kind).toBe('checkbox');
    expect(s.reduceMotion.default).toBe(false);
    expect(s.subtitles.kind).toBe('checkbox');
    expect(s.subtitles.default).toBe(true);
    expect(s.holdToInteract.kind).toBe('select');
    expect(s.holdToInteract.values).toEqual(['hold', 'toggle']);
    expect(s.difficulty.kind).toBe('select');
    expect(s.difficulty.values).toEqual(['assisted', 'standard', 'overtime']);
    expect(s.difficulty.default).toBe('standard');
    // M5: the render preset the player can change
    expect(s.quality.kind).toBe('select');
    expect(s.quality.values).toEqual(['low', 'medium', 'high']);
    expect(s.quality.default).toBe('medium');
  });

  it('gives every option a default inside its own range or list', () => {
    for (const key of SETTING_KEYS) {
      const spec = SETTINGS_SPEC[key];
      const value = spec.default;
      if (spec.kind === 'range') {
        expect(value, key).toBeGreaterThanOrEqual(spec.min);
        expect(value, key).toBeLessThanOrEqual(spec.max);
        // the default sits on the step grid the slider uses
        const steps = (value - spec.min) / spec.step;
        expect(Number.isInteger(Math.round(steps * 1e6) / 1e6), key).toBe(true);
      } else if (spec.kind === 'select') {
        expect(spec.values, key).toContain(value);
      } else {
        expect(typeof value, key).toBe('boolean');
      }
    }
  });

  it('labels every option from the string table, and the table has no empty label', () => {
    for (const key of SETTING_KEYS) {
      const spec = SETTINGS_SPEC[key];
      expect(STRINGS[spec.labelKey], spec.labelKey).toBeTruthy();
      if (spec.kind === 'checkbox') {
        expect(STRINGS[spec.onKey], spec.onKey).toBeTruthy();
        expect(STRINGS[spec.offKey], spec.offKey).toBeTruthy();
      }
      if (spec.kind === 'select') {
        for (const value of spec.values) {
          expect(STRINGS[spec.valueKeys[value]], spec.valueKeys[value]).toBeTruthy();
        }
      }
      if (spec.kind === 'range') expect(STRINGS[spec.formatKey], spec.formatKey).toBeTruthy();
    }
  });

  it('defaultSettings() is a fresh copy every time', () => {
    const a = defaultSettings();
    a.fov = 90;
    expect(defaultSettings().fov).toBe(72);
    expect(Object.keys(a)).toEqual(SETTING_KEYS);
  });
});

describe('settings: coercion keeps a bad value out of the game', () => {
  it('clamps a range to its ends', () => {
    expect(coerceSetting('fov', 200)).toBe(90);
    expect(coerceSetting('fov', 10)).toBe(65);
    expect(coerceSetting('hudScale', 500)).toBe(140);
    expect(coerceSetting('hudScale', 1)).toBe(80);
    expect(coerceSetting('mouseSensitivity', 9)).toBe(0.006);
    expect(coerceSetting('mouseSensitivity', 0)).toBe(0.0008);
  });

  it('snaps a range to its step, and turns junk into the default', () => {
    expect(coerceSetting('fov', 72.6)).toBe(73);
    expect(coerceSetting('hudScale', 101)).toBe(100);
    expect(coerceSetting('headBob', 33)).toBe(35);
    expect(coerceSetting('fov', 'not a number')).toBe(72);
    expect(coerceSetting('fov', NaN)).toBe(72);
    expect(coerceSetting('fov', undefined)).toBe(72);
    expect(coerceSetting('fov', null)).toBe(72);
  });

  it('reads a checkbox as a boolean', () => {
    expect(coerceSetting('invertY', 'true')).toBe(true);
    expect(coerceSetting('invertY', true)).toBe(true);
    expect(coerceSetting('invertY', 'off')).toBe(false);
    expect(coerceSetting('invertY', 0)).toBe(false);
    expect(coerceSetting('invertY', 'maybe')).toBe(false);
    expect(coerceSetting('subtitles', 'no')).toBe(true); // back to the default
  });

  it('only accepts a select value it knows', () => {
    expect(coerceSetting('difficulty', 'overtime')).toBe('overtime');
    expect(coerceSetting('difficulty', 'nightmare')).toBe('standard');
    expect(coerceSetting('holdToInteract', 'toggle')).toBe('toggle');
    expect(coerceSetting('holdToInteract', 'sometimes')).toBe('hold');
    // quality: a preset the renderer does not know falls back to the default
    expect(coerceSetting('quality', 'low')).toBe('low');
    expect(coerceSetting('quality', 'HIGH')).toBe('medium');
    expect(coerceSetting('quality', 'ultra')).toBe('medium');
    expect(coerceSetting('quality', undefined)).toBe('medium');
  });

  it('returns undefined for a key that is not an option', () => {
    expect(coerceSetting('nonsense', 1)).toBeUndefined();
  });
});

describe('settings: the store', () => {
  it('starts on the defaults and reads back with get()', () => {
    const store = createSettings({ storage: makeStorage() });
    expect(store.get('fov')).toBe(72);
    expect(store.get('subtitles')).toBe(true);
    expect(store.get('difficulty')).toBe('standard');
    expect(store.all()).toEqual(defaultSettings());
  });

  it('stores a coerced value and ignores an unknown key', () => {
    const store = createSettings({ storage: makeStorage() });
    expect(store.set('fov', 84)).toBe(84);
    expect(store.get('fov')).toBe(84);
    expect(store.set('fov', 999)).toBe(90);
    expect(store.set('nope', 1)).toBeUndefined();
    expect(store.get('nope')).toBeUndefined();
  });

  it('tells subscribers, and stops when they unsubscribe', () => {
    const store = createSettings({ storage: makeStorage() });
    const seen = [];
    const off = store.subscribe((key, value) => seen.push([key, value]));
    store.set('fov', 80);
    store.set('fov', 80); // unchanged, so no second call
    store.set('invertY', true);
    expect(seen).toEqual([['fov', 80], ['invertY', true]]);
    expect(store.listenerCount).toBe(1);
    off();
    expect(store.listenerCount).toBe(0);
    store.set('fov', 90);
    expect(seen).toHaveLength(2);
  });

  it('saves every change under one key, and loads it back in a new store', () => {
    const storage = makeStorage();
    const first = createSettings({ storage });
    first.set('mouseSensitivity', 0.004);
    first.set('invertY', true);
    first.set('fov', 88);
    first.set('difficulty', 'assisted');
    first.set('subtitles', false);

    expect(JSON.parse(storage.data[SETTINGS_STORAGE_KEY]).fov).toBe(88);

    const second = createSettings({ storage });
    expect(second.get('mouseSensitivity')).toBe(0.004);
    expect(second.get('invertY')).toBe(true);
    expect(second.get('fov')).toBe(88);
    expect(second.get('difficulty')).toBe('assisted');
    expect(second.get('subtitles')).toBe(false);
    // untouched options are still their defaults
    expect(second.get('hudScale')).toBe(100);
  });

  it('survives corrupt or out-of-range saved options', () => {
    const storage = makeStorage({ [SETTINGS_STORAGE_KEY]: '{not json' });
    expect(createSettings({ storage }).get('fov')).toBe(72);

    const bad = makeStorage({
      [SETTINGS_STORAGE_KEY]: JSON.stringify({ fov: 900, difficulty: 'x', subtitles: 'yes', nope: 1 }),
    });
    const store = createSettings({ storage: bad });
    expect(store.get('fov')).toBe(90);
    expect(store.get('difficulty')).toBe('standard');
    expect(store.get('subtitles')).toBe(true);
    expect(store.get('nope')).toBeUndefined();
  });

  it('works with no storage at all', () => {
    const store = createSettings({ storage: null });
    expect(store.set('fov', 66)).toBe(66);
    expect(store.get('fov')).toBe(66);
  });

  it('reset() puts every option back and tells the listeners', () => {
    const store = createSettings({ storage: makeStorage() });
    store.set('fov', 90);
    store.set('difficulty', 'overtime');
    const seen = [];
    store.subscribe((key) => seen.push(key));
    store.reset();
    expect(store.get('fov')).toBe(72);
    expect(store.get('difficulty')).toBe('standard');
    expect(seen.sort()).toEqual(['difficulty', 'fov']);
  });

  it('formats each value the way the panel reads it out', () => {
    expect(formatSettingValue('mouseSensitivity', 0.0022)).toBe('0.0022');
    expect(formatSettingValue('fov', 72)).toBe('72°');
    expect(formatSettingValue('headBob', 100)).toBe('100%');
    expect(formatSettingValue('hudScale', 120)).toBe('120%');
    expect(formatSettingValue('invertY', true)).toBe('On');
    expect(formatSettingValue('invertY', false)).toBe('Off');
    expect(formatSettingValue('subtitles', true)).toBe('On');
    expect(formatSettingValue('holdToInteract', 'hold')).toBe('Hold');
    expect(formatSettingValue('holdToInteract', 'toggle')).toBe('Toggle');
    expect(formatSettingValue('difficulty', 'overtime')).toBe('Overtime');
    expect(formatSettingValue('quality', 'low')).toBe('Low');
    expect(formatSettingValue('quality', 'medium')).toBe('Medium');
    expect(formatSettingValue('quality', 'high')).toBe('High');
  });
});

describe('subtitles: the cue strings', () => {
  it('has the four cues the brief and the design book name', () => {
    expect(CUE_KEYS).toEqual(['cue.lift.ding', 'cue.footsteps.slow', 'cue.printer.start', 'cue.phone.ring']);
    expect(STRINGS['cue.lift.ding']).toBe('[behind you] a lift dings');
    expect(STRINGS['cue.footsteps.slow']).toBe('[left] footsteps, slow');
    expect(STRINGS['cue.printer.start']).toBe('[far] a printer starts');
  });

  it('every cue is one line, 60 characters or less, with a known direction tag', () => {
    expect(SUBTITLE_MAX_LENGTH).toBe(60);
    expect(SUBTITLE_SECONDS).toBe(2);
    for (const key of CUE_KEYS) {
      const text = STRINGS[key];
      expect(text, key).not.toContain('\n');
      expect(text.length, `${key}: ${text}`).toBeLessThanOrEqual(SUBTITLE_MAX_LENGTH);
      expect(text.startsWith('['), key).toBe(true);
      const close = text.indexOf(']');
      expect(close, key).toBeGreaterThan(1);
      const direction = text.slice(1, close);
      expect(SUBTITLE_DIRECTIONS, `${key}: ${direction}`).toContain(direction);
      expect(text.slice(close + 1).trim().length, key).toBeGreaterThan(0);
    }
  });

  it('every cue is lowercase after its tag: a caption, not a sentence', () => {
    for (const key of CUE_KEYS) {
      const body = STRINGS[key].slice(STRINGS[key].indexOf(']') + 1).trim();
      expect(body, key).toBe(body.toLowerCase());
      expect(body.endsWith('.'), key).toBe(false);
    }
  });
});

describe('the markup and the strings: nothing hardcoded', () => {
  it('index.html carries the pause screen, the options and the subtitle line', () => {
    expect(html).toContain('id="pause"');
    expect(html).toContain('id="pause-resume"');
    expect(html).toContain('id="pause-restart"');
    expect(html).toContain('id="pause-controls"');
    expect(html).toContain('id="options"');
    expect(html).toContain('id="subtitle"');
  });

  it('has one input per option, of the kind its spec asks for', () => {
    for (const key of SETTING_KEYS) {
      const spec = SETTINGS_SPEC[key];
      const tag = new RegExp(`<[^>]*id="opt-${key}"[^>]*>`).exec(html);
      expect(tag, `opt-${key}`).toBeTruthy();
      if (spec.kind === 'range') expect(tag[0], key).toContain('type="range"');
      if (spec.kind === 'checkbox') expect(tag[0], key).toContain('type="checkbox"');
      if (spec.kind === 'select') expect(tag[0]).toContain('<select');
      expect(html, `label-${key}`).toContain(`id="label-${key}"`);
      expect(html, `value-${key}`).toContain(`id="value-${key}"`);
    }
  });

  it('every id the UI looks up is in index.html', () => {
    const ids = [...uiSrc.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(20);
    for (const id of new Set(ids)) expect(html, id).toContain(`id="${id}"`);
  });

  it('the pause, options and cue strings are not written into the UI or the markup', () => {
    const owned = Object.entries(STRINGS).filter(([k]) =>
      /^(pause\.|controls\.|options\.|cue\.|subtitle\.)/.test(k),
    );
    expect(owned.length).toBeGreaterThan(30);
    const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const [key, text] of owned) {
      // quoted in a module, or sitting between two tags in the markup
      const literal = new RegExp(`(['"\`])${escape(text)}['"\`]`);
      const inMarkup = new RegExp(`>${escape(text)}<`);
      expect(uiSrc, key).not.toMatch(literal);
      expect(html, key).not.toMatch(inMarkup);
    }
  });

  it('every pause, option and cue key exists in the string table', () => {
    const keys = [...uiWithStrings.matchAll(/STRINGS\[\s*['"]([^'"]+)['"]\s*\]/g)].map((m) => m[1]);
    const missing = [...new Set(keys)].filter((k) => STRINGS[k] === undefined);
    expect(missing).toEqual([]);
    for (const key of [...CONTROL_KEYS, ...CUE_KEYS]) expect(STRINGS[key], key).toBeTruthy();
    for (const key of CONTROL_KEYS) expect(key.startsWith('controls.'), key).toBe(true);
  });

  it('the pause screen leaves the top strip clear of the clock and the noise bar', () => {
    // the backdrop and the padding both start below the HUD's top row
    expect(css).toContain('#pause { position: fixed; inset: 0;');
    expect(css).toMatch(/#pause \{[^}]*padding: 104px/);
    expect(css).toMatch(/#pause::before \{[^}]*inset: 104px 0 0 0/);
  });

  it('the HUD scale option is a CSS variable the stylesheet multiplies by', () => {
    expect(css).toContain('var(--hud-scale, 1)');
    expect(uiSrc).toContain('--hud-scale');
  });
});

describe('Hud: the pause screen and the subtitle line', () => {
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

  /** The night has started: the title overlay is down. */
  function startNight() {
    dom.byId('overlay').classList.add('hidden');
  }

  it('opens the pause screen with Esc once the night has started', () => {
    const hud = new Hud();
    startNight();
    expect(dom.byId('pause').classList.contains('hidden')).toBe(true);

    dom.fireWindow('keydown', { key: 'Escape' });
    expect(hud.paused).toBe(true);
    expect(dom.byId('pause').classList.contains('hidden')).toBe(false);
    expect(dom.byId('pause-heading').textContent).toBe(STRINGS['pause.heading']);
    expect(dom.byId('pause-resume').textContent).toBe(STRINGS['pause.resume']);
    expect(dom.byId('pause-restart').textContent).toBe(STRINGS['pause.restart']);

    // Esc again closes it
    dom.fireWindow('keydown', { key: 'Escape' });
    expect(hud.paused).toBe(false);
    expect(dom.byId('pause').classList.contains('hidden')).toBe(true);
  });

  it('does not open over the title, the caught screen or an ending', () => {
    const hud = new Hud();
    dom.fireWindow('keydown', { key: 'Escape' }); // title overlay still up
    expect(hud.paused).toBe(false);

    startNight();
    hud.showCaught(1);
    dom.fireWindow('keydown', { key: 'Escape' });
    expect(hud.paused).toBe(false);
    hud.hideCaught();

    hud.showEnding('left', { filedTasks: [], timeMinutes: 30 });
    dom.fireWindow('keydown', { key: 'Escape' });
    expect(hud.paused).toBe(false);
  });

  it('showPause()/hidePause() drive the overlay and call Game back', () => {
    const hud = new Hud();
    startNight();
    const calls = [];
    hud.onPause = () => calls.push('pause');
    hud.onResume = () => calls.push('resume');

    hud.showPause();
    hud.showPause(); // already open: no second call
    expect(hud.paused).toBe(true);
    expect(calls).toEqual(['pause']);

    hud.hidePause();
    hud.hidePause();
    expect(hud.paused).toBe(false);
    expect(calls).toEqual(['pause', 'resume']);
  });

  it('lists the control map from the string table', () => {
    const hud = new Hud();
    expect(hud.pause.controlsEl.children).toHaveLength(CONTROL_KEYS.length);
    hud.pause.controlsEl.children.forEach((row, i) => {
      expect(row.textContent).toBe(STRINGS[CONTROL_KEYS[i]]);
    });
    expect(dom.byId('pause-controls-heading').textContent).toBe(STRINGS['pause.controls.heading']);
    expect(dom.byId('options-heading').textContent).toBe(STRINGS['options.heading']);
  });

  it('the resume button closes the pause screen and calls onResume', () => {
    const hud = new Hud();
    startNight();
    const calls = [];
    hud.onResume = () => calls.push('resume');
    hud.showPause();
    dom.byId('pause-resume').fire('click');
    expect(hud.paused).toBe(false);
    expect(calls).toEqual(['resume']);
  });

  it('asks before restarting the night, and only then calls onNewNight', () => {
    const hud = new Hud();
    startNight();
    let restarts = 0;
    hud.onNewNight = () => { restarts += 1; return 'restarted'; };
    hud.showPause();

    dom.byId('pause-restart').fire('click');
    expect(dom.byId('pause-confirm').classList.contains('hidden')).toBe(false);
    expect(dom.byId('pause-confirm-text').textContent).toBe(STRINGS['pause.restart.question']);
    expect(dom.byId('pause-restart-yes').textContent).toBe(STRINGS['pause.restart.yes']);
    expect(dom.byId('pause-restart-no').textContent).toBe(STRINGS['pause.restart.no']);
    expect(restarts).toBe(0);

    // "stay paused" puts the question away and leaves the night alone
    dom.byId('pause-restart-no').fire('click');
    expect(dom.byId('pause-confirm').classList.contains('hidden')).toBe(true);
    expect(restarts).toBe(0);
    expect(hud.paused).toBe(true);

    // asking again and confirming restarts, and closes the pause screen first
    dom.byId('pause-restart').fire('click');
    dom.byId('pause-restart-yes').fire('click');
    expect(restarts).toBe(1);
    expect(hud.paused).toBe(false);
    expect(dom.byId('pause-confirm').classList.contains('hidden')).toBe(true);
  });

  it('shows a subtitle cue for 2 s and then takes it down', () => {
    const hud = new Hud();
    const el = dom.byId('subtitle');
    expect(el.classList.contains('hidden')).toBe(true);

    expect(hud.subtitle(STRINGS['cue.lift.ding'])).toBe(true);
    expect(el.textContent).toBe('[behind you] a lift dings');
    expect(el.classList.contains('hidden')).toBe(false);

    vi.advanceTimersByTime(1999);
    expect(el.classList.contains('hidden')).toBe(false);
    vi.advanceTimersByTime(1);
    expect(el.classList.contains('hidden')).toBe(true);
  });

  it('takes a cue key as well as the finished line, and restarts the 2 s on a new cue', () => {
    const hud = new Hud();
    const el = dom.byId('subtitle');

    hud.subtitle('cue.printer.start');
    expect(el.textContent).toBe('[far] a printer starts');
    vi.advanceTimersByTime(1500);

    hud.subtitle('cue.footsteps.slow');
    expect(el.textContent).toBe('[left] footsteps, slow');
    vi.advanceTimersByTime(1500); // the first cue's 2 s would have run out here
    expect(el.classList.contains('hidden')).toBe(false);
    vi.advanceTimersByTime(500);
    expect(el.classList.contains('hidden')).toBe(true);
  });

  it('says nothing while subtitles are switched off', () => {
    const hud = new Hud();
    const el = dom.byId('subtitle');
    settings.set('subtitles', false);

    expect(hud.subtitle('cue.lift.ding')).toBe(false);
    expect(el.classList.contains('hidden')).toBe(true);
    expect(el.textContent).toBe('');

    settings.set('subtitles', true);
    expect(hud.subtitle('cue.lift.ding')).toBe(true);
    expect(el.textContent).toBe(STRINGS['cue.lift.ding']);
  });

  it('takes a cue down at once when subtitles are switched off mid-cue', () => {
    const hud = new Hud();
    const el = dom.byId('subtitle');
    hud.subtitle('cue.phone.ring');
    expect(el.classList.contains('hidden')).toBe(false);
    settings.set('subtitles', false);
    expect(el.classList.contains('hidden')).toBe(true);
  });

  it('ignores an empty cue', () => {
    const hud = new Hud();
    expect(hud.subtitle('')).toBe(false);
    expect(hud.subtitle('   ')).toBe(false);
    expect(hud.subtitle(undefined)).toBe(false);
    expect(dom.byId('subtitle').classList.contains('hidden')).toBe(true);
  });

  it('exposes the settings store so Game can read a value', () => {
    const hud = new Hud();
    expect(hud.settings.get('fov')).toBe(72);
    expect(hud.settings.get('holdToInteract')).toBe('hold');
    expect(hud.settings.get('difficulty')).toBe('standard');
    expect(hud.settings.get('quality')).toBe('medium');
  });

  it('shows the frame-time readout Game supplies through hud.frameStats', () => {
    const hud = new Hud();
    startNight();
    // nothing wired yet: the line stays down
    hud.showPause();
    expect(dom.byId('pause-stats').classList.contains('hidden')).toBe(true);
    hud.hidePause();

    // Game does exactly this: hud.frameStats = () => game.frameStats()
    hud.frameStats = () => ({
      frameMs: 12.4,
      fps: 81,
      budgetMs: 16.6,
      drawCalls: 42,
      drawCallBudget: 120,
      withinBudget: true,
      quality: 'medium',
    });
    hud.showPause();
    expect(dom.byId('pause-stats').textContent).toBe('12.4 ms · 42 draws · medium');
    expect(dom.byId('pause-stats').classList.contains('hidden')).toBe(false);

    // a callback that returns nothing takes the line down again
    hud.hidePause();
    hud.frameStats = () => null;
    hud.showPause();
    expect(dom.byId('pause-stats').classList.contains('hidden')).toBe(true);
  });
});

describe('OptionsPanel: the markup drives the store and the store drives the markup', () => {
  let dom;
  let OptionsPanel;
  let settings;

  beforeEach(async () => {
    dom = makeDom();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    ({ OptionsPanel } = await import('../src/ui/OptionsPanel.js'));
    ({ settings } = await import('../src/ui/Settings.js'));
    settings.reset();
  });

  afterEach(() => {
    settings.reset();
    delete globalThis.document;
    delete globalThis.window;
  });

  it('fills every label, readout and range limit from the spec and the string table', () => {
    const panel = new OptionsPanel(settings);
    expect(dom.byId('label-fov').textContent).toBe('Field of view');
    expect(dom.byId('label-subtitles').textContent).toBe('Subtitles');
    expect(dom.byId('label-difficulty').textContent).toBe('Difficulty');

    const fov = dom.byId('opt-fov');
    expect(fov.min).toBe('65');
    expect(fov.max).toBe('90');
    expect(fov.step).toBe('1');
    expect(fov.value).toBe('72');
    expect(dom.byId('value-fov').textContent).toBe('72°');
    expect(dom.byId('value-mouseSensitivity').textContent).toBe('0.0022');
    expect(dom.byId('value-hudScale').textContent).toBe('100%');
    expect(dom.byId('value-subtitles').textContent).toBe('On');
    expect(dom.byId('value-invertY').textContent).toBe('Off');
    expect(dom.byId('value-holdToInteract').textContent).toBe('Hold');

    // a select gets one option per allowed value, named from the table
    const difficulty = dom.byId('opt-difficulty');
    expect(difficulty.children.map((o) => o.value)).toEqual(['assisted', 'standard', 'overtime']);
    expect(difficulty.children.map((o) => o.textContent)).toEqual(['Assisted', 'Standard', 'Overtime']);
    expect(difficulty.value).toBe('standard');
    panel.dispose();
  });

  it('writes a moved slider into the store and updates the readout', () => {
    const panel = new OptionsPanel(settings);
    const slider = dom.byId('opt-fov');
    slider.value = '84';
    slider.fire('input');
    expect(settings.get('fov')).toBe(84);
    expect(dom.byId('value-fov').textContent).toBe('84°');
    panel.dispose();
  });

  it('writes a ticked checkbox and a chosen option into the store', () => {
    const panel = new OptionsPanel(settings);
    const box = dom.byId('opt-invertY');
    box.checked = true;
    box.fire('change');
    expect(settings.get('invertY')).toBe(true);
    expect(dom.byId('value-invertY').textContent).toBe('On');

    const select = dom.byId('opt-difficulty');
    select.value = 'overtime';
    select.fire('change');
    expect(settings.get('difficulty')).toBe('overtime');
    expect(dom.byId('value-difficulty').textContent).toBe('Overtime');
    panel.dispose();
  });

  it('coerces what the input sends: a slider past its end lands on the end', () => {
    const panel = new OptionsPanel(settings);
    const slider = dom.byId('opt-hudScale');
    slider.value = '999';
    slider.fire('input');
    expect(settings.get('hudScale')).toBe(140);
    expect(slider.value).toBe('140');
    panel.dispose();
  });

  it('applies the HUD scale as a CSS variable and the subtitle option to the body', () => {
    const panel = new OptionsPanel(settings);
    expect(dom.document.documentElement.style['--hud-scale']).toBe('1');
    expect(dom.document.body.dataset.subtitles).toBe('on');

    settings.set('hudScale', 130);
    settings.set('subtitles', false);
    expect(dom.document.documentElement.style['--hud-scale']).toBe('1.3');
    expect(dom.document.body.dataset.subtitles).toBe('off');
    panel.dispose();
  });

  it('shows a value set from outside the panel', () => {
    const panel = new OptionsPanel(settings);
    settings.set('fov', 90);
    expect(dom.byId('opt-fov').value).toBe('90');
    expect(dom.byId('value-fov').textContent).toBe('90°');
    panel.dispose();
  });
});

describe('PauseScreen: the reset button and the store', () => {
  it('resets every option to its default', async () => {
    const dom = makeDom();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    const { PauseScreen } = await import('../src/ui/PauseScreen.js');
    const { settings } = await import('../src/ui/Settings.js');
    settings.reset();

    // eslint-disable-next-line no-new
    new PauseScreen({ settings });
    settings.set('fov', 88);
    settings.set('difficulty', 'assisted');
    expect(dom.byId('value-fov').textContent).toBe('88°');

    dom.byId('options-reset').fire('click');
    expect(settings.get('fov')).toBe(72);
    expect(settings.get('difficulty')).toBe('standard');
    expect(dom.byId('value-fov').textContent).toBe('72°');
    expect(dom.byId('opt-fov').value).toBe('72');

    settings.reset();
    delete globalThis.document;
    delete globalThis.window;
  });
});

describe('quality: the render preset as an option (M5)', () => {
  let dom;
  let OptionsPanel;
  let settings;

  beforeEach(async () => {
    dom = makeDom();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    ({ OptionsPanel } = await import('../src/ui/OptionsPanel.js'));
    ({ settings } = await import('../src/ui/Settings.js'));
    settings.reset();
  });

  afterEach(() => {
    settings.reset();
    delete globalThis.document;
    delete globalThis.window;
  });

  it('is a select in the panel, one word per preset, from the string table', () => {
    const panel = new OptionsPanel(settings);
    expect(dom.byId('label-quality').textContent).toBe('Graphics quality');
    const select = dom.byId('opt-quality');
    expect(select.children.map((o) => o.value)).toEqual(['low', 'medium', 'high']);
    expect(select.children.map((o) => o.textContent)).toEqual(['Low', 'Medium', 'High']);
    expect(select.value).toBe('medium');
    expect(dom.byId('value-quality').textContent).toBe('Medium');
    panel.dispose();
  });

  it('writes a chosen preset into the store, and coerces a preset the renderer does not know', () => {
    const panel = new OptionsPanel(settings);
    const select = dom.byId('opt-quality');
    select.value = 'low';
    select.fire('change');
    expect(settings.get('quality')).toBe('low');
    expect(dom.byId('value-quality').textContent).toBe('Low');

    select.value = 'ultra';
    select.fire('change');
    expect(settings.get('quality')).toBe('medium');
    expect(select.value).toBe('medium');
    panel.dispose();
  });

  it('applies live: the store tells the subscriber Game registers', () => {
    const panel = new OptionsPanel(settings);
    const applied = [];
    // Game does exactly this: settings.subscribe((key, value) => this.applySetting(key, value))
    const off = settings.subscribe((key, value) => {
      if (key === 'quality') applied.push(value);
    });
    const select = dom.byId('opt-quality');
    select.value = 'high';
    select.fire('change');
    select.value = 'low';
    select.fire('change');
    expect(applied).toEqual(['high', 'low']);
    off();
    panel.dispose();
  });

  it('is the value the render pipeline resolves: resolveQualityName() follows the option', () => {
    expect(resolveQualityName(settings, RENDER)).toBe('medium'); // the default
    settings.set('quality', 'low');
    expect(resolveQualityName(settings, RENDER)).toBe('low');
    settings.set('quality', 'high');
    expect(resolveQualityName(settings, RENDER)).toBe('high');
  });

  it('persists under the one settings key and comes back in a new store', () => {
    const storage = makeStorage();
    const first = createSettings({ storage });
    first.set('quality', 'high');
    expect(JSON.parse(storage.data[SETTINGS_STORAGE_KEY]).quality).toBe('high');
    expect(createSettings({ storage }).get('quality')).toBe('high');
  });

  it('reset() puts the preset back to medium', () => {
    settings.set('quality', 'low');
    settings.reset();
    expect(settings.get('quality')).toBe('medium');
    expect(dom.byId('value-quality').textContent).toBe('Medium');
  });

  it('the markup carries the select, its label and its readout', () => {
    expect(html).toMatch(/<select[^>]*id="opt-quality"[^>]*>/);
    expect(html).toContain('id="label-quality"');
    expect(html).toContain('id="value-quality"');
    expect(html).toContain('data-setting="quality"');
  });
});

describe('the frame-time readout in the pause card (M5)', () => {
  let dom;
  let PauseScreen;
  let settings;

  /** What Game.frameStats() returns: one measured reading. */
  const READING = {
    frameMs: 12.4,
    fps: 81,
    budgetMs: 16.6,
    drawCalls: 42,
    drawCallBudget: 120,
    withinBudget: true,
    quality: 'medium',
  };

  beforeEach(async () => {
    dom = makeDom();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    ({ PauseScreen } = await import('../src/ui/PauseScreen.js'));
    ({ settings } = await import('../src/ui/Settings.js'));
    settings.reset();
  });

  afterEach(() => {
    settings.reset();
    delete globalThis.document;
    delete globalThis.window;
  });

  it('shows the numbers Game measured: "12.4 ms · 42 draws · medium"', () => {
    const screen = new PauseScreen({ settings, frameStats: () => ({ ...READING }) });
    screen.show();
    const el = dom.byId('pause-stats');
    expect(el.textContent).toBe('12.4 ms · 42 draws · medium');
    expect(el.classList.contains('hidden')).toBe(false);
    expect(el.dataset.overBudget).toBe('false');
    screen.hide();
  });

  it('names the over-budget state in words as well as colour', () => {
    const screen = new PauseScreen({
      settings,
      frameStats: () => ({ ...READING, frameMs: 24.8, withinBudget: false }),
    });
    screen.show();
    const el = dom.byId('pause-stats');
    expect(el.textContent).toBe('24.8 ms · 42 draws · medium · over budget');
    expect(el.dataset.overBudget).toBe('true');
    screen.hide();
  });

  it('stays hidden when no callback is wired', () => {
    const screen = new PauseScreen({ settings });
    screen.show();
    const el = dom.byId('pause-stats');
    expect(el.classList.contains('hidden')).toBe(true);
    expect(el.textContent).toBe('');
    screen.hide();
  });

  it('stays hidden when the callback returns nothing, and a broken one cannot stop the pause', () => {
    const empty = new PauseScreen({ settings, frameStats: () => null });
    empty.show();
    expect(dom.byId('pause-stats').classList.contains('hidden')).toBe(true);
    expect(empty.visible).toBe(true);
    empty.hide();

    const broken = new PauseScreen({
      settings,
      frameStats: () => {
        throw new Error('no frame timer');
      },
    });
    expect(() => broken.show()).not.toThrow();
    expect(dom.byId('pause-stats').classList.contains('hidden')).toBe(true);
    expect(broken.visible).toBe(true);
    broken.hide();

    // a reading missing its numbers is no reading either
    const partial = new PauseScreen({ settings, frameStats: () => ({ quality: 'low' }) });
    partial.show();
    expect(dom.byId('pause-stats').classList.contains('hidden')).toBe(true);
    partial.hide();
  });

  it('shows the preset the game reports, not the option: the adaptive rule can drop it', () => {
    settings.set('quality', 'high');
    const screen = new PauseScreen({
      settings,
      frameStats: () => ({ ...READING, quality: 'low' }),
    });
    screen.show();
    expect(dom.byId('pause-stats').textContent).toBe('12.4 ms · 42 draws · low');
    screen.hide();
  });

  it('reads the callback again every time the pause screen opens', () => {
    let reading = { ...READING };
    const screen = new PauseScreen({ settings, frameStats: () => reading });
    screen.show();
    expect(dom.byId('pause-stats').textContent).toBe('12.4 ms · 42 draws · medium');
    screen.hide();

    reading = { ...READING, frameMs: 9.6, drawCalls: 31, quality: 'high' };
    screen.show();
    expect(dom.byId('pause-stats').textContent).toBe('9.6 ms · 31 draws · high');
    screen.hide();
  });

  it('the markup carries the readout line, hidden until there is a reading', () => {
    expect(html).toMatch(/<p[^>]*id="pause-stats"[^>]*>/);
    expect(html).toMatch(/class="pause-stats hidden"[^>]*id="pause-stats"/);
    expect(css).toMatch(/#pause \.pause-stats\.hidden \{ display: none; \}/);
  });
});
