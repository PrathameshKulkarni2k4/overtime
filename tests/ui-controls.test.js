/**
 * Q2: the rebinding screen — the Controls panel, and the way in from the pause
 * card. Keyboard only, focus trapped and given back, a swap when the key is
 * already taken, Esc cancels, and the pause card's control map follows.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STRINGS } from '../src/ui/strings.js';
import { SETTING_KEYS } from '../src/ui/Settings.js';
import { PauseScreen } from '../src/ui/PauseScreen.js';
import { ControlsPanel } from '../src/ui/ControlsPanel.js';
import { BINDING_ACTIONS, BINDING_SPEC, createBindings, defaultBindings } from '../src/ui/Bindings.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(root('../index.html'), 'utf8');
const css = readFileSync(root('../src/styles.css'), 'utf8');
const panelSrc = readFileSync(root('../src/ui/ControlsPanel.js'), 'utf8');
const bindSrc = readFileSync(root('../src/ui/Bindings.js'), 'utf8');

/* ------------------------------------------------------------- the fake DOM */

function makeEnv() {
  const els = new Map();
  let active = null;

  class El {
    constructor(id) {
      this.id = id;
      this._text = '';
      this.className = '';
      this.style = { setProperty: (name, value) => { this.style[name] = value; } };
      this.dataset = {};
      this.children = [];
      this.handlers = {};
      this.attrs = {};
      this.value = '';
      this.checked = false;
      this.controls = [];
      const classes = new Set();
      this.classList = {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      };
    }
    // As in a real DOM, writing textContent replaces the element's children.
    get textContent() { return this._text; }
    set textContent(value) {
      this._text = value === null || value === undefined ? '' : String(value);
      if (this._text === '') this.children = [];
    }
    appendChild(child) { this.children.push(child); return child; }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    focus() { active = this; this.focused = true; }
    closest(selector) {
      return selector === '.hidden' && this.classList.contains('hidden') ? this : null;
    }
    querySelectorAll() { return this.controls; }
    addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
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
    addEventListener: () => {},
    get activeElement() { return active; },
  };
  const window = {
    addEventListener: (type, fn) => { (winHandlers[type] ??= []).push(fn); },
  };
  const fireWindow = (type, event = {}) => {
    const e = {
      defaultPrevented: false,
      stopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      stopImmediatePropagation() { this.stopped = true; },
      ...event,
    };
    for (const fn of winHandlers[type] ?? []) {
      if (e.stopped) break; // stopImmediatePropagation is honoured
      fn(e);
    }
    return e;
  };
  return { byId, document, window, fireWindow, El, setActive: (el) => { active = el; } };
}

/** A keydown as the browser fires it: the code is what a binding stores. */
function key(code, keyName = code, extra = {}) {
  return { code, key: keyName, repeat: false, ...extra };
}

let env;
let savedDocument;
let savedWindow;
let storage;

beforeEach(() => {
  savedDocument = globalThis.document;
  savedWindow = globalThis.window;
  env = makeEnv();
  globalThis.document = env.document;
  globalThis.window = env.window;
  storage = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); } };
});

afterEach(() => {
  globalThis.document = savedDocument;
  globalThis.window = savedWindow;
});

/** A panel wired to a throwaway store, with its own onChange recorder. */
function makePanel() {
  const bindings = createBindings({ storage, apply: null });
  const changes = [];
  const panel = new ControlsPanel({ bindings, onChange: () => changes.push(bindings.all()) });
  return { panel, bindings, changes };
}

/* ------------------------------------------------------------------ markup */

describe('the markup the rebinding screen adds', () => {
  it('ships hidden, empty and as a labelled dialog', () => {
    expect(html).toMatch(/<div id="controls-panel" class="hidden"/);
    expect(html).toMatch(/id="controls-panel"[^>]*role="dialog"/);
    expect(html).toMatch(/id="controls-panel"[^>]*aria-modal="true"/);
    expect(html).toMatch(/id="controls-panel"[^>]*aria-labelledby="controls-heading"/);
    for (const id of ['controls-heading', 'controls-note', 'controls-list', 'controls-status', 'controls-reset', 'controls-close']) {
      expect(html, id).toContain(`id="${id}"`);
    }
  });

  it('every id the panel looks up is in index.html', () => {
    const ids = [...panelSrc.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(3);
    for (const id of new Set(ids)) expect(html, id).toContain(`id="${id}"`);
  });

  it('writes no word of the panel into the markup: it all comes from the string table', () => {
    for (const [k, text] of Object.entries(STRINGS)) {
      if (!/^(bind\.|key\.)/.test(k)) continue;
      expect(html, k).not.toContain(`>${text}<`);
    }
  });

  it('the pause card has a Controls button, and it is not an eleventh option', () => {
    const tag = /<button[^>]*id="pause-controls-open"[^>]*>/.exec(html);
    expect(tag, 'pause-controls-open is in the markup').toBeTruthy();
    expect(tag[0]).toContain('type="button"');
    expect(tag[0]).toContain('aria-haspopup="dialog"');
    const pause = /<div id="pause"[\s\S]*?\n    <\/div>/.exec(html);
    expect(pause[0]).toContain('id="pause-controls-open"');
    // the option table is still the options the brief names: ten of them, plus
    // Q5's reduceMotion beside reduceFlicker - eleven, and neither is a control
    // binding
    expect(SETTING_KEYS).toHaveLength(11);
    expect(SETTING_KEYS).toContain('reduceMotion');
    expect(SETTING_KEYS).not.toContain('bindings');
    expect(SETTING_KEYS).not.toContain('controls');
  });

  it('no sentence of the panel is hardcoded in the module either', () => {
    // The key names (key.*) are the browser's own values - 'Escape', 'Tab' -
    // and have to be compared against as literals; the sentences never are.
    for (const [k, text] of Object.entries(STRINGS)) {
      if (!/^bind\./.test(k)) continue;
      expect(panelSrc, k).not.toContain(`'${text}'`);
      expect(bindSrc, k).not.toContain(`'${text}'`);
    }
  });

  it('the panel paints over the pause card and never over the caught sheet', () => {
    const z = (sel) => Number(new RegExp(`#${sel} \\{[^}]*z-index: (\\d+)`).exec(css)[1]);
    expect(z('controls-panel')).toBeGreaterThan(z('pause'));
    expect(z('controls-panel')).toBeLessThan(z('caught'));
  });

  it('the stylesheet hides it with the class and gives the buttons a 48 px target', () => {
    expect(css).toMatch(/#controls-panel\.hidden \{ display: none; \}/);
    const close = /#controls-panel \.controls-close \{([^}]*)\}/.exec(css);
    expect(close, 'a rule for the Done button').toBeTruthy();
    expect(Number(/min-height: (\d+)px/.exec(close[1])[1])).toBeGreaterThanOrEqual(48);
  });

  it('signals the waiting row with a word as well as a colour', () => {
    expect(css).toMatch(/#controls-panel \.binding-btn\.listening \{[^}]*border-color: #e0a33c/);
    const { panel } = makePanel();
    panel.show();
    panel.listen('torch');
    expect(panel.rows.get('torch').keyEl.textContent).toBe(STRINGS['bind.listening']);
    expect(panel.rows.get('torch').button.classList.contains('listening')).toBe(true);
    expect(panel.rows.get('torch').button.attrs['aria-label']).toContain(STRINGS['bind.listening']);
  });
});

/* ------------------------------------------------------------------ colours */

describe('every colour the panel adds holds 4.5:1 on its own background', () => {
  const srgb = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (rgb) => 0.2126 * srgb(rgb[0]) + 0.7152 * srgb(rgb[1]) + 0.0722 * srgb(rgb[2]);
  const ratio = (a, b) => {
    const la = lum(a);
    const lb = lum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };
  const hex = (h) => { const s = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)); };
  const over = (alpha, rgb, bg) => rgb.map((c, i) => alpha * c + (1 - alpha) * bg[i]);
  const rgba = (body) => {
    const m = /rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/.exec(body);
    expect(m, `an rgba() in: ${body.slice(0, 60)}`).toBeTruthy();
    return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: Number(m[4]) };
  };
  const rule = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`\\n${escaped} \\{([^}]*)\\}`).exec(css);
    expect(m, `a rule for ${selector}`).toBeTruthy();
    return m[1];
  };
  const colourOf = (selector) => {
    const m = /(?:^|[;\s])color: (#[0-9a-fA-F]{6})/.exec(rule(selector));
    expect(m, `${selector} states a colour`).toBeTruthy();
    return hex(m[1]);
  };

  // the brightest pixel the audit sampled from a rendered frame, then the
  // panel's backdrop and the card's own background on top of it
  const CEILING = hex('#f0eadf');
  const backdrop = rgba(rule('#controls-panel'));
  const cardRgba = rgba(rule('#controls-panel .controls-card'));
  const CARD = over(cardRgba.alpha, cardRgba.rgb, over(backdrop.alpha, backdrop.rgb, CEILING));

  const texts = {
    'the action name': ['#controls-panel .binding-action', 4.5],
    'the bound key': ['#controls-panel .binding-key', 4.5],
    'the note': ['#controls-panel .controls-note', 4.5],
    'the status line': ['#controls-panel .controls-status', 4.5],
    'the heading': ['#controls-panel .controls-heading', 4.5],
  };

  for (const [name, [selector, floor]] of Object.entries(texts)) {
    it(`${name} over the card`, () => {
      expect(ratio(colourOf(selector), CARD)).toBeGreaterThanOrEqual(floor);
    });
  }

  it('the waiting row holds on its own amber wash, not only on the card', () => {
    const wash = rgba(rule('#controls-panel .binding-btn.listening'));
    const row = over(wash.alpha, wash.rgb, CARD);
    expect(ratio(colourOf('#controls-panel .binding-btn.listening .binding-key'), row)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(colourOf('#controls-panel .binding-action'), row)).toBeGreaterThanOrEqual(4.5);
  });

  it('the Done button ink holds on its fill', () => {
    const fill = /background: (#[0-9a-fA-F]{6})/.exec(rule('#controls-panel .controls-close'))[1];
    expect(ratio(colourOf('#controls-panel .controls-close'), hex(fill))).toBeGreaterThanOrEqual(4.5);
  });
});

/* --------------------------------------------------------------------- rows */

describe('the panel lists the ten actions and the key each one holds', () => {
  it('builds one row per action, in the table\'s order', () => {
    const { panel } = makePanel();
    expect(panel.rows.size).toBe(10);
    expect([...panel.rows.keys()]).toEqual(BINDING_ACTIONS);
    expect(panel.listEl.children).toHaveLength(10);
  });

  it('fills every word from the string table', () => {
    const { panel } = makePanel();
    expect(env.byId('controls-heading').textContent).toBe(STRINGS['bind.heading']);
    expect(env.byId('controls-note').textContent).toBe(STRINGS['bind.note']);
    expect(env.byId('controls-reset').textContent).toBe(STRINGS['bind.reset']);
    expect(env.byId('controls-close').textContent).toBe(STRINGS['bind.close']);
    for (const action of BINDING_ACTIONS) {
      const row = panel.rows.get(action);
      expect(row.nameEl.textContent).toBe(STRINGS[BINDING_SPEC[action].labelKey]);
      expect(row.keyEl.textContent).toBe(panel.bindings.label(action));
    }
    expect(panel.rows.get('forward').keyEl.textContent).toBe('W');
    expect(panel.rows.get('pause').keyEl.textContent).toBe('Esc');
    expect(panel.rows.get('sprint').keyEl.textContent).toBe('Shift');
  });

  it('names each row as a button a screen reader can read', () => {
    const { panel } = makePanel();
    const row = panel.rows.get('torch');
    expect(row.button.id).toBe('bind-torch');
    expect(row.button.attrs['aria-label']).toBe('Torch: F. Press to change.');
  });
});

/* ------------------------------------------------------- opening and closing */

describe('the panel opens, holds the focus and gives it back', () => {
  it('starts hidden and closed', () => {
    const { panel } = makePanel();
    expect(panel.visible).toBe(false);
    expect(env.byId('controls-panel').classList.contains('hidden')).toBe(true);
  });

  it('show() puts it up and lands the focus on the first binding', () => {
    const { panel } = makePanel();
    expect(panel.show()).toBe(true);
    expect(panel.visible).toBe(true);
    expect(env.byId('controls-panel').classList.contains('hidden')).toBe(false);
    expect(env.document.activeElement).toBe(panel.rows.get('forward').button);
    expect(panel.show()).toBe(false); // already up: no second open
  });

  it('hide() takes it down and gives the focus back to the button that opened it', () => {
    const { panel } = makePanel();
    const opener = env.byId('pause-controls-open');
    opener.focus();
    panel.show();
    expect(env.document.activeElement).not.toBe(opener);
    panel.hide();
    expect(panel.visible).toBe(false);
    expect(env.byId('controls-panel').classList.contains('hidden')).toBe(true);
    expect(env.document.activeElement).toBe(opener);
  });

  it('Done closes it', () => {
    const { panel } = makePanel();
    panel.show();
    env.byId('controls-close').fire('click');
    expect(panel.visible).toBe(false);
  });

  it('Tab and Shift+Tab cycle inside the panel and never leave it', () => {
    const { panel } = makePanel();
    panel.show();
    const rows = BINDING_ACTIONS.map((a) => panel.rows.get(a).button);
    env.byId('controls-panel').controls = [...rows, env.byId('controls-reset'), env.byId('controls-close')];
    const walk = panel.focusables();
    expect(walk).toHaveLength(12);

    panel.focusOn(walk[0]);
    const first = env.fireWindow('keydown', { key: 'Tab' });
    expect(first.defaultPrevented).toBe(true);
    expect(env.document.activeElement).toBe(walk[1]);

    panel.focusOn(walk.at(-1));
    env.fireWindow('keydown', { key: 'Tab' });
    expect(env.document.activeElement).toBe(walk[0]);

    env.fireWindow('keydown', { key: 'Tab', shiftKey: true });
    expect(env.document.activeElement).toBe(walk.at(-1));
  });

  it('pulls the focus back in when it starts outside the panel', () => {
    const { panel } = makePanel();
    panel.show();
    env.byId('controls-panel').controls = [panel.rows.get('forward').button, env.byId('controls-close')];
    env.setActive(env.byId('body'));
    env.fireWindow('keydown', { key: 'Tab' });
    expect(panel.focusables()).toContain(env.document.activeElement);
  });
});

/* -------------------------------------------------------------- the capture */

describe('press a binding, press a key, it saves', () => {
  it('Enter or Space on a row starts listening for that row', () => {
    const { panel } = makePanel();
    panel.show();
    panel.rows.get('torch').button.fire('click'); // what Enter/Space on the button does
    expect(panel.listening).toBe('torch');
    expect(env.byId('controls-status').textContent).toBe('Press a key for Torch. Esc cancels.');
  });

  it('the next key is bound to it, saved, and read out in words', () => {
    const { panel, bindings, changes } = makePanel();
    panel.show();
    panel.listen('forward');
    const event = env.fireWindow('keydown', key('ArrowUp', 'ArrowUp'));
    expect(event.defaultPrevented).toBe(true);
    expect(bindings.get('forward')).toBe('ArrowUp');
    expect(panel.listening).toBeNull();
    expect(env.byId('controls-status').textContent).toBe('Move forward is now Up arrow.');
    expect(panel.rows.get('forward').keyEl.textContent).toBe('Up arrow');
    expect(changes).toHaveLength(1); // the pause card was told
    expect(JSON.parse(storage.data['overtime.bindings.v1']).forward).toBe('ArrowUp');
  });

  it('a second key after the save is not bound to anything', () => {
    const { panel, bindings } = makePanel();
    panel.show();
    panel.listen('forward');
    env.fireWindow('keydown', key('KeyI', 'i'));
    env.fireWindow('keydown', key('KeyO', 'o'));
    expect(bindings.get('forward')).toBe('KeyI');
    expect(bindings.get('back')).toBe('KeyS');
  });

  it('a key another action holds is swapped, and the status line says so', () => {
    const { panel, bindings } = makePanel();
    panel.show();
    panel.listen('forward');
    env.fireWindow('keydown', key('KeyD', 'd'));
    expect(bindings.get('forward')).toBe('KeyD');
    expect(bindings.get('right')).toBe('KeyW');
    expect(env.byId('controls-status').textContent).toBe('Move forward is now D; Strafe right moved to W.');
    expect(panel.rows.get('right').keyEl.textContent).toBe('W');
  });

  it('binds a key that has no letter of its own', () => {
    const { panel, bindings } = makePanel();
    panel.show();
    panel.listen('pause');
    env.fireWindow('keydown', key('KeyP', 'p'));
    expect(bindings.get('pause')).toBe('KeyP');
    expect(panel.rows.get('pause').keyEl.textContent).toBe('P');
    expect(env.byId('controls-status').textContent).toBe('Pause is now P.');
  });

  it('refuses a press the browser could not name and stays listening', () => {
    const { panel, bindings } = makePanel();
    panel.show();
    panel.listen('torch');
    env.fireWindow('keydown', key('Unidentified', 'Unidentified'));
    expect(bindings.get('torch')).toBe('KeyF');
    expect(panel.listening).toBe('torch');
    expect(env.byId('controls-status').textContent).toBe(STRINGS['bind.refused']);
  });

  it('Esc cancels the waiting row and leaves the binding alone', () => {
    const { panel, bindings } = makePanel();
    panel.show();
    panel.listen('torch');
    const event = env.fireWindow('keydown', { key: 'Escape', code: 'Escape' });
    expect(event.defaultPrevented).toBe(true);
    expect(panel.listening).toBeNull();
    expect(bindings.get('torch')).toBe('KeyF');
    expect(env.byId('controls-status').textContent).toBe(STRINGS['bind.cancelled']);
    expect(panel.rows.get('torch').keyEl.textContent).toBe('F');
    expect(panel.visible).toBe(true); // the first Esc only cancels the capture
  });

  it('a second Esc closes the panel', () => {
    const { panel } = makePanel();
    panel.show();
    panel.listen('torch');
    env.fireWindow('keydown', { key: 'Escape', code: 'Escape' });
    env.fireWindow('keydown', { key: 'Escape', code: 'Escape' });
    expect(panel.visible).toBe(false);
  });

  it('the waiting row is the only one that takes the key: pressing another row moves the wait', () => {
    const { panel, bindings } = makePanel();
    panel.show();
    panel.listen('torch');
    panel.rows.get('crouch').button.fire('click');
    expect(panel.listening).toBe('crouch');
    env.fireWindow('keydown', key('KeyV', 'v'));
    expect(bindings.get('crouch')).toBe('KeyV');
    expect(bindings.get('torch')).toBe('KeyF');
  });

  it('holds every key it does not need, so nothing behind the panel reacts', () => {
    const { panel } = makePanel();
    panel.show();
    const event = env.fireWindow('keydown', { key: 'w', code: 'KeyW' });
    expect(event.stopped).toBe(true);
    expect(event.defaultPrevented).toBe(false); // Space and Enter still press the focused button
  });
});

/* -------------------------------------------------------------- the reset */

describe('the reset button puts all ten back', () => {
  it('restores the defaults, saves them and says so', () => {
    const { panel, bindings, changes } = makePanel();
    panel.show();
    panel.listen('forward');
    env.fireWindow('keydown', key('KeyI', 'i'));
    panel.listen('pause');
    env.fireWindow('keydown', key('KeyP', 'p'));
    expect(bindings.all()).not.toEqual(defaultBindings());

    env.byId('controls-reset').fire('click');
    expect(bindings.all()).toEqual(defaultBindings());
    expect(env.byId('controls-status').textContent).toBe(STRINGS['bind.reset.done']);
    expect(panel.rows.get('forward').keyEl.textContent).toBe('W');
    expect(panel.rows.get('pause').keyEl.textContent).toBe('Esc');
    expect(JSON.parse(storage.data['overtime.bindings.v1'])).toEqual(defaultBindings());
    expect(changes.length).toBeGreaterThan(0);
  });

  it('drops a waiting row too, so a stale wait cannot swallow the next key', () => {
    const { panel, bindings } = makePanel();
    panel.show();
    panel.listen('torch');
    env.byId('controls-reset').fire('click');
    expect(panel.listening).toBeNull();
    env.fireWindow('keydown', key('KeyG', 'g'));
    expect(bindings.get('torch')).toBe('KeyF');
  });
});

/* ------------------------------------------------------- the pause card */

describe('the pause card: the Controls button, the map and the pause key', () => {
  let screen;
  let bindings;
  let panel;

  beforeEach(() => {
    bindings = createBindings({ storage, apply: null });
    screen = new PauseScreen({ bindings });
    panel = screen.controlsPanel;
  });

  it('labels the Controls button from the string table', () => {
    expect(env.byId('pause-controls-open').textContent).toBe(STRINGS['bind.open']);
    expect(screen.controlsOpen).toBe(false);
  });

  it('clicking Controls opens the panel over the card, and the card stays up', () => {
    screen.show();
    env.byId('pause-controls-open').fire('click');
    expect(panel.visible).toBe(true);
    expect(env.byId('controls-panel').classList.contains('hidden')).toBe(false);
    expect(screen.visible).toBe(true);
    expect(screen.controlsOpen).toBe(true);
  });

  it('the pause key does not toggle the card while the panel is up', () => {
    screen.show();
    env.byId('pause-controls-open').fire('click');
    env.fireWindow('keydown', { key: 'Escape', code: 'Escape' });
    expect(panel.visible).toBe(false); // the panel took the Esc
    expect(screen.visible).toBe(true); // and the card is still paused
    env.fireWindow('keydown', { key: 'Escape', code: 'Escape' });
    expect(screen.visible).toBe(false);
  });

  it('closing the card takes the panel with it', () => {
    screen.show();
    env.byId('pause-controls-open').fire('click');
    screen.hide();
    expect(panel.visible).toBe(false);
    expect(env.byId('controls-panel').classList.contains('hidden')).toBe(true);
  });

  it('the control map on the card follows a rebind at once', () => {
    screen.show();
    const rowOf = (key) => {
      const i = screen.controlKeys().indexOf(key);
      return screen.controlsEl.children[i].textContent;
    };
    expect(rowOf('controls.torch')).toBe(STRINGS['controls.torch']);
    expect(rowOf('controls.move')).toBe(STRINGS['controls.move']);

    env.byId('pause-controls-open').fire('click');
    panel.listen('torch');
    env.fireWindow('keydown', key('KeyG', 'g'));
    expect(rowOf('controls.torch')).toBe('G — torch');

    panel.listen('forward');
    env.fireWindow('keydown', key('ArrowUp', 'ArrowUp'));
    expect(rowOf('controls.move')).toBe('Up arrow A S D — move');
  });

  it('the pause hint reads the key pause is bound to', () => {
    screen.show();
    expect(env.byId('pause-hint').textContent).toBe(STRINGS['pause.hint']);
    bindings.set('pause', 'KeyP');
    screen.fillStaticText();
    expect(env.byId('pause-hint').textContent).toBe('P — resume');
  });

  it('the bound pause key opens the card, and the old one no longer does', () => {
    bindings.set('pause', 'KeyP');
    for (const id of ['overlay', 'caught', 'ending']) env.byId(id).classList.add('hidden');
    env.fireWindow('keydown', { key: 'Escape', code: 'Escape' });
    expect(screen.visible).toBe(false);
    env.fireWindow('keydown', { key: 'p', code: 'KeyP' });
    expect(screen.visible).toBe(true);
    env.fireWindow('keydown', { key: 'p', code: 'KeyP' });
    expect(screen.visible).toBe(false);
  });

  it('the touch control map is untouched: the touch layer is not bindable', () => {
    env.document.body.dataset.touch = 'on';
    bindings.set('torch', 'KeyG');
    screen.show();
    const rows = screen.controlsEl.children.map((row) => row.textContent);
    expect(rows).toContain(STRINGS['controls.touch.torch']);
    expect(rows).not.toContain(STRINGS['controls.torch']);
    env.document.body.dataset.touch = 'off';
  });
});
