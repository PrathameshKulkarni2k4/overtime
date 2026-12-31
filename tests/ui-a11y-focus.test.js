/**
 * A-08, A-09, A-10, A-17, A-18: the keyboard path through the title, the pause
 * dialog and the ending screen.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Input, dialogOpen, DIALOG_IDS } from '../src/core/Input.js';
import { PauseScreen } from '../src/ui/PauseScreen.js';
import { STRINGS } from '../src/ui/strings.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(root('../index.html'), 'utf8');
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const hudSrc = readFileSync(root('../src/ui/Hud.js'), 'utf8');
const pauseSrc = readFileSync(root('../src/ui/PauseScreen.js'), 'utf8');

/* ------------------------------------------------------------- the fake DOM */

function makeEnv() {
  const els = new Map();
  let active = null;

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
      this.controls = [];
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
    focus() { active = this; this.focused = true; }
    closest(selector) {
      return selector === '.hidden' && this.classList.contains('hidden') ? this : null;
    }
    querySelectorAll() { return this.controls; }
    addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
    fire(type, event = {}) {
      const e = {
        defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {},
        stopImmediatePropagation() {},
        ...event,
      };
      for (const fn of this.handlers[type] ?? []) fn(e);
      return e;
    }
  }

  // The ids and the classes the markup gives them.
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
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      stopImmediatePropagation() {},
      ...event,
    };
    for (const fn of winHandlers[type] ?? []) fn(e);
    return e;
  };
  return { byId, document, window, fireWindow, El, setActive: (el) => { active = el; } };
}

let env;
let savedDocument;
let savedWindow;

beforeEach(() => {
  savedDocument = globalThis.document;
  savedWindow = globalThis.window;
  env = makeEnv();
  globalThis.document = env.document;
  globalThis.window = env.window;
});

afterEach(() => {
  globalThis.document = savedDocument;
  globalThis.window = savedWindow;
});

/* ---------------------------------------------------------------- A-08 Tab */

/** A keydown event as the browser fires it. */
function keyEvent(code, extra = {}) {
  return {
    code,
    key: code,
    repeat: false,
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; },
    ...extra,
  };
}

describe('A-08: Tab is the email log during play and the browser\'s inside a dialog', () => {
  const codes = ['pause', 'ending', 'caught', 'overlay'];

  it('names the four overlays that own the keyboard', () => {
    expect(DIALOG_IDS).toEqual(codes);
  });

  it('swallows Tab during play, so the email log still opens', () => {
    for (const id of codes) env.byId(id).classList.add('hidden');
    expect(dialogOpen()).toBe(false);

    const input = new Input(env.window);
    const event = keyEvent('Tab');
    input.onKeyDown(event);
    expect(event.defaultPrevented).toBe(true);
    expect(input.down('Tab')).toBe(true);
  });

  for (const id of codes) {
    it(`leaves Tab alone while #${id} is on screen`, () => {
      for (const other of codes) env.byId(other).classList.add('hidden');
      env.byId(id).classList.remove('hidden');
      expect(dialogOpen()).toBe(true);

      const input = new Input(env.window);
      const event = keyEvent('Tab');
      input.onKeyDown(event);
      expect(event.defaultPrevented).toBe(false);
      // and the game does not read it as a held key either
      expect(input.down('Tab')).toBe(false);
    });
  }

  it('still swallows every other key inside a dialog', () => {
    env.byId('pause').classList.remove('hidden');
    const input = new Input(env.window);
    input.onKeyDown(keyEvent('KeyW'));
    expect(input.down('KeyW')).toBe(true);
  });
});

/* ------------------------------------------------------- A-08/A-17 the trap */

describe('the pause dialog: focus order, the trap and the way back', () => {
  let screen;
  let controls;

  beforeEach(() => {
    screen = new PauseScreen();
    const resume = env.byId('pause-resume');
    const fov = env.byId('opt-fov');
    const restart = env.byId('pause-restart');
    const yes = env.byId('pause-restart-yes');
    const no = env.byId('pause-restart-no');
    // the confirm buttons sit inside the hidden restart question
    yes.classList.add('hidden');
    no.classList.add('hidden');
    controls = [resume, fov, restart, yes, no];
    env.byId('pause').controls = controls;
  });

  it('opens on the resume button', () => {
    screen.show();
    expect(env.document.activeElement).toBe(controls[0]);
  });

  it('walks the controls in markup order with Tab', () => {
    screen.show();
    env.fireWindow('keydown', { key: 'Tab' });
    expect(env.document.activeElement).toBe(controls[1]);
    env.fireWindow('keydown', { key: 'Tab' });
    expect(env.document.activeElement).toBe(controls[2]);
  });

  it('leaves the hidden restart question out of the walk', () => {
    screen.show();
    const walk = screen.focusables();
    expect(walk).not.toContain(env.byId('pause-restart-yes'));
    expect(walk).not.toContain(env.byId('pause-restart-no'));
  });

  it('wraps from the last control to the first, and back with Shift+Tab', () => {
    screen.show();
    const last = screen.focusables().at(-1);
    last.focus();
    env.fireWindow('keydown', { key: 'Tab' });
    expect(env.document.activeElement).toBe(screen.focusables()[0]);

    env.fireWindow('keydown', { key: 'Tab', shiftKey: true });
    expect(env.document.activeElement).toBe(screen.focusables().at(-1));
  });

  it('pulls the focus back inside when it starts outside the dialog', () => {
    screen.show();
    env.setActive(env.byId('body')); // as if the focus had escaped behind the dialog
    env.fireWindow('keydown', { key: 'Tab' });
    expect(screen.focusables()).toContain(env.document.activeElement);
  });

  it('takes Tab off the browser only while the dialog is up', () => {
    screen.show();
    const inside = env.fireWindow('keydown', { key: 'Tab' });
    expect(inside.defaultPrevented).toBe(true);
  });

  it('moves the focus into the restart question, on the answer that keeps the night', () => {
    screen.show();
    screen.askRestart();
    expect(env.byId('pause-confirm').classList.contains('hidden')).toBe(false);
    expect(env.document.activeElement).toBe(env.byId('pause-restart-no'));
  });

  it('gives the focus back to where it was on close (A-18)', () => {
    const before = env.byId('canvas');
    before.focus();
    screen.show();
    expect(env.document.activeElement).toBe(env.byId('pause-resume'));
    screen.hide();
    expect(env.document.activeElement).toBe(before);
  });

  it('Esc still closes the dialog', () => {
    screen.show();
    expect(screen.visible).toBe(true);
    env.fireWindow('keydown', { key: 'Escape' });
    expect(screen.visible).toBe(false);
    expect(env.byId('pause').classList.contains('hidden')).toBe(true);
  });

  it('Esc still opens the dialog when nothing else is on screen', () => {
    for (const id of ['overlay', 'caught', 'ending']) env.byId(id).classList.add('hidden');
    env.fireWindow('keydown', { key: 'Escape' });
    expect(screen.visible).toBe(true);
  });

  it('does not open over the ending screen', () => {
    env.byId('ending').classList.remove('hidden');
    env.fireWindow('keydown', { key: 'Escape' });
    expect(screen.visible).toBe(false);
  });
});

/* -------------------------------------------------- A-09 / A-10 the ends */

describe('A-09: the title screen is startable from the keyboard', () => {
  it('the overlay is a focusable button in the markup', () => {
    const tag = /<div[^>]*id="overlay"[^>]*>/.exec(html);
    expect(tag).toBeTruthy();
    expect(tag[0]).toContain('role="button"');
    expect(tag[0]).toContain('tabindex="0"');
  });

  it('says in the hint that Enter starts the night', () => {
    expect(STRINGS['title.hint']).toMatch(/Enter/);
  });

  it('the markup no longer hardcodes the hint', () => {
    expect(html).not.toMatch(/>Click to look around</);
  });

  it('Game starts the night from Enter and from Space, and focuses the overlay', () => {
    expect(gameSrc).toContain('startNight()');
    expect(gameSrc).toMatch(/event\.key === 'Enter'/);
    expect(gameSrc).toMatch(/event\.code === 'Space'/);
    expect(gameSrc).toMatch(/this\.overlay\.addEventListener\('keydown'/);
    expect(gameSrc).toMatch(/this\.overlay\.focus\(\)/);
    expect(gameSrc).toMatch(/this\.overlay\.addEventListener\('click', \(\) => this\.startNight\(\)\)/);
  });

  it('starting the night is the same work for a click and for a key', () => {
    const body = /startNight\(\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(body).toBeTruthy();
    expect(body[1]).toContain("classList.add('hidden')");
    expect(body[1]).toContain('requestLock');
    expect(body[1]).toContain('unlock()');
    expect(body[1]).toContain("play('ambient_bed')");
    expect(body[1]).toContain("play('hum')");
  });
});

describe('A-10: the ending screen hands the keyboard the restart button', () => {
  it('Hud.showEnding moves the focus to the restart button', () => {
    const body = /showEnding\(kind[\s\S]*?\n  \}/.exec(hudSrc);
    expect(body).toBeTruthy();
    expect(body[0]).toContain('this.restartEl.focus()');
  });

  it('the ending is a labelled dialog in the markup', () => {
    const tag = /<div[^>]*id="ending"[^>]*>/.exec(html);
    expect(tag[0]).toContain('role="dialog"');
    expect(tag[0]).toContain('aria-labelledby="ending-title"');
  });

  it('the pause dialog declares itself a modal dialog', () => {
    expect(html).toMatch(/id="pause"[^>]*role="dialog"[^>]*aria-modal="true"/);
  });

  it('PauseScreen keeps the trap and the restore, not only the dead Tab key', () => {
    expect(pauseSrc).toContain('trapTab(event)');
    expect(pauseSrc).toContain('this.previousFocus');
    expect(pauseSrc).toContain('this.focusOn(this.confirmNoEl');
  });
});
