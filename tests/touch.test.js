/**
 * M6: the touch build. The stick, the look drag and the buttons in
 * src/ui/TouchControls.js, the merge into src/core/Input.js, the markup and
 * styles that keep the layer off a desktop screen, and the two places Game and
 * the pause screen have to know which device they are on.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TouchControls, TOUCH_ELEMENT_IDS } from '../src/ui/TouchControls.js';
import { Input, detectTouch } from '../src/core/Input.js';
import { STRINGS, CONTROL_KEYS, TOUCH_CONTROL_KEYS } from '../src/ui/strings.js';
import { CONFIG } from '../src/config.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(root('../index.html'), 'utf8');
const css = readFileSync(root('../src/styles.css'), 'utf8');
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const inputSrc = readFileSync(root('../src/core/Input.js'), 'utf8');

/* ---------------------------------------------------------------- the fake DOM */

/** A touch pointer event as the browser fires it. */
function touchEvent(pointerId, clientX, clientY, extra = {}) {
  return {
    pointerId,
    pointerType: 'touch',
    button: 0,
    clientX,
    clientY,
    defaultPrevented: false,
    stopped: false,
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this.stopped = true; },
    ...extra,
  };
}

function makeEnv() {
  const els = new Map();
  let body = null;

  class El {
    constructor(id) {
      this.id = id;
      this._text = '';
      this.className = '';
      this.style = {};
      this.dataset = {};
      this.attrs = {};
      this.captured = [];
      this.children = [];
      this.handlers = {};
      const classes = new Set();
      this.classList = {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c, on) => {
          if (on === undefined) {
            if (classes.has(c)) classes.delete(c);
            else classes.add(c);
          } else if (on) classes.add(c);
          else classes.delete(c);
          return classes.has(c);
        },
      };
    }
    // Setting textContent clears the children, as the DOM does: the pause
    // screen rebuilds its control map by emptying the list first.
    get textContent() { return this._text; }
    set textContent(value) { this._text = String(value); this.children = []; }
    addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
    appendChild(child) { this.children.push(child); return child; }
    querySelectorAll() { return this.children; }
    fire(type, event = {}) {
      for (const fn of this.handlers[type] ?? []) fn(event);
      return event;
    }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    getAttribute(name) { return this.attrs[name]; }
    setPointerCapture(id) { this.captured.push(id); }
  }

  // The classes index.html ships the elements with (the layer starts hidden).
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
  body = byId('body');

  const document = {
    getElementById: byId,
    querySelector: (sel) => byId(`selector:${sel}`),
    createElement: (tag) => new El(tag),
    documentElement: new El('html'),
    body,
    addEventListener: () => {},
  };
  return { byId, document };
}

/** A window that answers the coarse-pointer test, like a phone. */
function phoneWindow() {
  const handlers = {};
  return {
    matchMedia: (query) => ({ matches: query === '(pointer: coarse)', media: query }),
    addEventListener: (type, fn) => { (handlers[type] ??= []).push(fn); },
    fire: (type, event) => {
      for (const fn of handlers[type] ?? []) fn(event);
    },
  };
}

/** A desktop window: a fine pointer and no touch screen. */
function desktopWindow() {
  const handlers = {};
  return {
    matchMedia: () => ({ matches: false }),
    addEventListener: (type, fn) => { (handlers[type] ??= []).push(fn); },
    fire: (type, event) => {
      for (const fn of handlers[type] ?? []) fn(event);
    },
  };
}

let env;
let savedDocument;
let savedWindow;

beforeEach(() => {
  savedDocument = globalThis.document;
  savedWindow = globalThis.window;
  env = makeEnv();
  globalThis.document = env.document;
  globalThis.window = phoneWindow();
});

afterEach(() => {
  vi.useRealTimers();
  globalThis.document = savedDocument;
  globalThis.window = savedWindow;
});

/** A touch layer wired to the fake markup. */
function makeTouch(options = {}) {
  return new TouchControls({ document: env.document, enabled: true, ...options });
}

/* ------------------------------------------------------------ isTouch and lock */

describe('M6: which device is this', () => {
  it('a coarse pointer is a touch device', () => {
    expect(detectTouch(phoneWindow())).toBe(true);
  });

  it('a desktop with a mouse is not', () => {
    expect(detectTouch(desktopWindow())).toBe(false);
    expect(detectTouch(null)).toBe(false);
  });

  it('a screen that reports ontouchstart is a touch device even without matchMedia', () => {
    expect(detectTouch({ ontouchstart: null })).toBe(true);
  });

  it('Input exposes isTouch', () => {
    expect(new Input(phoneWindow()).isTouch).toBe(true);
    expect(new Input(desktopWindow()).isTouch).toBe(false);
  });

  it('a window whose matchMedia throws still leaves the keyboard working', () => {
    const win = {
      matchMedia: () => { throw new Error('no matchMedia here'); },
      addEventListener: () => {},
    };
    const input = new Input(win);
    expect(input.isTouch).toBe(false);
    expect(input.down('KeyW')).toBe(false);
  });

  it('never asks for the pointer lock on a touch device', () => {
    const canvas = { requestPointerLock: vi.fn() };
    const input = new Input(phoneWindow());
    expect(input.requestLock(canvas)).toBe(false);
    expect(canvas.requestPointerLock).not.toHaveBeenCalled();
  });

  it('still asks for the pointer lock on a desktop', () => {
    const canvas = { requestPointerLock: vi.fn() };
    const input = new Input(desktopWindow());
    expect(input.requestLock(canvas)).toBe(true);
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(1);
  });

  it('a desktop Input builds no touch layer, and one is built on a phone', () => {
    expect(new Input(desktopWindow()).touch).toBeNull();
    expect(new Input(phoneWindow()).touch).toBeInstanceOf(TouchControls);
  });
});

/* ------------------------------------------------------------------ the stick */

describe('M6: the floating stick', () => {
  it('touching down on the left half puts the stick under the finger', () => {
    const touch = makeTouch();
    const stick = env.byId('touch-stick');
    expect(stick.classList.contains('hidden')).toBe(true);
    env.byId('touch-move').fire('pointerdown', touchEvent(1, 120, 420));
    expect(stick.classList.contains('hidden')).toBe(false);
    expect(stick.style.left).toBe('120px');
    expect(stick.style.top).toBe('420px');
    // the base is centred on the touch point
    expect(css).toMatch(/#touch-stick \{[^}]*margin: -56px 0 0 -56px/);
  });

  it('the stick is idle until the finger moves', () => {
    const touch = makeTouch();
    env.byId('touch-move').fire('pointerdown', touchEvent(1, 120, 420));
    expect(touch.moveAxis).toEqual({ forward: 0, strafe: 0 });
  });

  it('dragging up walks forward and dragging right strafes right', () => {
    const touch = makeTouch();
    const zone = env.byId('touch-move');
    zone.fire('pointerdown', touchEvent(1, 200, 400));

    zone.fire('pointermove', touchEvent(1, 200, 344)); // 56 px up: the ring
    expect(touch.moveAxis.forward).toBeCloseTo(1, 5);
    expect(touch.moveAxis.strafe).toBeCloseTo(0, 5);

    zone.fire('pointermove', touchEvent(1, 256, 400)); // 56 px right
    expect(touch.moveAxis.strafe).toBeCloseTo(1, 5);
    expect(touch.moveAxis.forward).toBeCloseTo(0, 5);

    zone.fire('pointermove', touchEvent(1, 200, 456)); // down is backwards
    expect(touch.moveAxis.forward).toBeCloseTo(-1, 5);
  });

  it('the axis clamps at the ring and a diagonal is one direction', () => {
    const touch = makeTouch();
    const zone = env.byId('touch-move');
    zone.fire('pointerdown', touchEvent(1, 200, 400));
    zone.fire('pointermove', touchEvent(1, 200, 100)); // 300 px up, way past the ring
    expect(touch.moveAxis.forward).toBeCloseTo(1, 5);
    zone.fire('pointermove', touchEvent(1, 260, 340)); // 60 up, 60 right
    expect(Math.hypot(touch.moveAxis.forward, touch.moveAxis.strafe)).toBeCloseTo(1, 5);
    expect(touch.moveAxis.forward).toBeGreaterThan(0);
    expect(touch.moveAxis.strafe).toBeGreaterThan(0);
  });

  it('a thumb resting on the glass inside the dead zone does not creep', () => {
    const touch = makeTouch();
    const zone = env.byId('touch-move');
    zone.fire('pointerdown', touchEvent(1, 200, 400));
    zone.fire('pointermove', touchEvent(1, 203, 398)); // ~3.6 px, inside the dead zone
    expect(touch.moveAxis).toEqual({ forward: 0, strafe: 0 });
  });

  it('releasing the finger stops the player and hides the stick', () => {
    const touch = makeTouch();
    const zone = env.byId('touch-move');
    zone.fire('pointerdown', touchEvent(1, 200, 400));
    zone.fire('pointermove', touchEvent(1, 200, 344));
    expect(touch.moveAxis.forward).toBeGreaterThan(0);
    zone.fire('pointerup', touchEvent(1, 200, 344));
    expect(touch.moveAxis).toEqual({ forward: 0, strafe: 0 });
    expect(env.byId('touch-stick').classList.contains('hidden')).toBe(true);
  });

  it('a cancelled touch (a call, a system swipe) stops the player too', () => {
    const touch = makeTouch();
    const zone = env.byId('touch-move');
    zone.fire('pointerdown', touchEvent(1, 200, 400));
    zone.fire('pointermove', touchEvent(1, 200, 344));
    zone.fire('pointercancel', touchEvent(1, 200, 344));
    expect(touch.moveAxis).toEqual({ forward: 0, strafe: 0 });
    expect(touch.stickId).toBe(null);
  });

  it('a second finger on the left half does not steal the stick', () => {
    const touch = makeTouch();
    const zone = env.byId('touch-move');
    zone.fire('pointerdown', touchEvent(1, 200, 400));
    zone.fire('pointermove', touchEvent(1, 200, 344));
    zone.fire('pointerdown', touchEvent(2, 60, 100));
    expect(touch.stickId).toBe(1);
    expect(touch.moveAxis.forward).toBeCloseTo(1, 5);
  });

  it('pushing the stick past the ring runs, and the ring says RUN in words', () => {
    const touch = makeTouch();
    const zone = env.byId('touch-move');
    const stick = env.byId('touch-stick');
    const radius = CONFIG.touch.stickRadius;
    zone.fire('pointerdown', touchEvent(1, 200, 400));

    zone.fire('pointermove', touchEvent(1, 200, 400 - radius * 0.7));
    expect(touch.sprinting).toBe(false);
    expect(stick.classList.contains('is-sprint')).toBe(false);

    zone.fire('pointermove', touchEvent(1, 200, 400 - radius * CONFIG.touch.sprintRatio - 4));
    expect(touch.sprinting).toBe(true);
    expect(stick.classList.contains('is-sprint')).toBe(true);
    expect(env.byId('touch-run').textContent).toBe(STRINGS['touch.run']);

    zone.fire('pointerup', touchEvent(1, 200, 200));
    expect(touch.sprinting).toBe(false);
  });
});

/* ------------------------------------------------------------------- the look */

describe('M6: the look drag on the right half', () => {
  it('a drag becomes yaw and pitch deltas with the mouse sign convention', () => {
    const touch = makeTouch();
    const zone = env.byId('touch-look');
    zone.fire('pointerdown', touchEvent(1, 400, 300));
    zone.fire('pointermove', touchEvent(1, 430, 290)); // right 30, up 10
    const look = touch.consumeLook();
    expect(look.yawDelta).toBe(30);
    expect(look.pitchDelta).toBe(-10);
  });

  it('the deltas are the raw movementX/Y sign, not negated here', () => {
    // Player.applyMouse negates them into the camera; negating twice would
    // invert the drag on both axes (the same rule the mouse path follows).
    expect(inputSrc).toContain('this.yawDelta += e.movementX');
    expect(inputSrc).toContain('this.pitchDelta += e.movementY');
    expect(inputSrc).not.toContain('this.yawDelta -= e.movementX');
    const touch = makeTouch();
    const zone = env.byId('touch-look');
    zone.fire('pointerdown', touchEvent(1, 400, 300));
    zone.fire('pointermove', touchEvent(1, 410, 300));
    expect(touch.consumeLook().yawDelta).toBeGreaterThan(0);
  });

  it('consumeLook hands the deltas over once and starts again from zero', () => {
    const touch = makeTouch();
    const zone = env.byId('touch-look');
    zone.fire('pointerdown', touchEvent(1, 400, 300));
    zone.fire('pointermove', touchEvent(1, 405, 300));
    expect(touch.consumeLook().yawDelta).toBe(5);
    expect(touch.consumeLook().yawDelta).toBe(0);
  });

  it('the drag is a delta, not an absolute position: no jump when the finger lands', () => {
    const touch = makeTouch();
    const zone = env.byId('touch-look');
    zone.fire('pointerdown', touchEvent(1, 900, 700));
    expect(touch.consumeLook()).toEqual({ yawDelta: 0, pitchDelta: 0 });
  });

  it('a finger on the right half does not move the player', () => {
    const touch = makeTouch();
    env.byId('touch-look').fire('pointerdown', touchEvent(1, 400, 300));
    env.byId('touch-look').fire('pointermove', touchEvent(1, 460, 200));
    expect(touch.moveAxis).toEqual({ forward: 0, strafe: 0 });
  });

  it('a finger on the left half does not turn the view', () => {
    const touch = makeTouch();
    env.byId('touch-move').fire('pointerdown', touchEvent(1, 100, 300));
    env.byId('touch-move').fire('pointermove', touchEvent(1, 160, 250));
    expect(touch.consumeLook()).toEqual({ yawDelta: 0, pitchDelta: 0 });
  });
});

/* -------------------------------------------------------------- multi-touch */

describe('M6: two fingers at once', () => {
  it('a stick finger and a look finger run at the same time', () => {
    const touch = makeTouch();
    const move = env.byId('touch-move');
    const look = env.byId('touch-look');

    move.fire('pointerdown', touchEvent(1, 150, 400));
    move.fire('pointermove', touchEvent(1, 150, 344)); // walk forward
    look.fire('pointerdown', touchEvent(2, 500, 300));
    look.fire('pointermove', touchEvent(2, 520, 300)); // turn right

    expect(touch.moveAxis.forward).toBeCloseTo(1, 5);
    expect(touch.consumeLook().yawDelta).toBe(20);

    // the look finger lifts: the stick keeps walking
    look.fire('pointerup', touchEvent(2, 520, 300));
    expect(touch.lookId).toBe(null);
    expect(touch.moveAxis.forward).toBeCloseTo(1, 5);
    expect(touch.stickId).toBe(1);

    // and the stick finger lifts on its own
    move.fire('pointerup', touchEvent(1, 150, 344));
    expect(touch.moveAxis).toEqual({ forward: 0, strafe: 0 });
  });

  it('a move from the other finger is ignored while the stick is held', () => {
    const touch = makeTouch();
    const move = env.byId('touch-move');
    move.fire('pointerdown', touchEvent(1, 150, 400));
    move.fire('pointermove', touchEvent(1, 150, 344));
    const held = touch.moveAxis.forward;
    move.fire('pointermove', touchEvent(2, 150, 100)); // a different pointer
    expect(touch.moveAxis.forward).toBe(held);
  });

  it('both zones capture their own pointer, so a drag can leave the zone', () => {
    const touch = makeTouch();
    env.byId('touch-move').fire('pointerdown', touchEvent(7, 150, 400));
    env.byId('touch-look').fire('pointerdown', touchEvent(8, 500, 300));
    expect(env.byId('touch-move').captured).toContain(7);
    expect(env.byId('touch-look').captured).toContain(8);
    expect(touch.pointers.get(7)).toBe('stick');
    expect(touch.pointers.get(8)).toBe('look');
  });

  it('a look finger lifting on the other zone still ends the look', () => {
    const touch = makeTouch();
    env.byId('touch-look').fire('pointerdown', touchEvent(3, 500, 300));
    env.byId('touch-move').fire('pointerup', touchEvent(3, 500, 300));
    expect(touch.lookId).toBe(null);
  });
});

/* ------------------------------------------------------------------ the buttons */

describe('M6: the five buttons', () => {
  it('interact is a hold: E is down while the finger is on it', () => {
    const touch = makeTouch();
    const button = env.byId('touch-interact');
    const down = touchEvent(1, 900, 600);
    button.fire('pointerdown', down);
    expect(down.defaultPrevented).toBe(true); // no click, no scroll, no select
    expect(touch.down('KeyE')).toBe(true);
    expect(button.classList.contains('is-down')).toBe(true);
    button.fire('pointerup', touchEvent(1, 900, 600));
    expect(touch.down('KeyE')).toBe(false);
    expect(button.classList.contains('is-down')).toBe(false);
  });

  it('interact also lets go when the finger slides off or the touch is cancelled', () => {
    const touch = makeTouch();
    const button = env.byId('touch-interact');
    button.fire('pointerdown', touchEvent(1, 900, 600));
    button.fire('pointerleave', touchEvent(1, 1000, 600));
    expect(touch.down('KeyE')).toBe(false);
    button.fire('pointerdown', touchEvent(1, 900, 600));
    button.fire('pointercancel', touchEvent(1, 900, 600));
    expect(touch.down('KeyE')).toBe(false);
  });

  it('crouch is a toggle: one tap on, the next tap off', () => {
    const touch = makeTouch();
    const button = env.byId('touch-crouch');
    button.fire('pointerdown', touchEvent(1, 800, 600));
    expect(touch.down('KeyC')).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    button.fire('pointerup', touchEvent(1, 800, 600));
    expect(touch.down('KeyC')).toBe(true); // still down after the finger lifts
    button.fire('pointerdown', touchEvent(2, 800, 600));
    expect(touch.down('KeyC')).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('the torch is a tap: F goes down, then comes back up on its own', () => {
    vi.useFakeTimers();
    const touch = makeTouch();
    env.byId('touch-torch').fire('pointerdown', touchEvent(1, 700, 600));
    expect(touch.down('KeyF')).toBe(true);
    vi.advanceTimersByTime(CONFIG.touch.tapMs + 1);
    expect(touch.down('KeyF')).toBe(false);
  });

  it('the tap is long enough for Game.pressed() to see the edge', () => {
    // pressed() reads one frame; a tap must still be down on the next frame.
    expect(CONFIG.touch.tapMs).toBeGreaterThan(16);
  });

  it('email toggles Tab, so the panel stays up while the player reads', () => {
    const touch = makeTouch();
    const button = env.byId('touch-email');
    button.fire('pointerdown', touchEvent(1, 700, 700));
    expect(touch.down('Tab')).toBe(true);
    button.fire('pointerup', touchEvent(1, 700, 700));
    expect(touch.down('Tab')).toBe(true);
    button.fire('pointerdown', touchEvent(2, 700, 700));
    expect(touch.down('Tab')).toBe(false);
  });

  it('pause calls the hook the game set', () => {
    const touch = makeTouch();
    const onPause = vi.fn();
    touch.onPause = onPause;
    env.byId('touch-pause').fire('pointerdown', touchEvent(1, 700, 500));
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it('a button press does not reach the drag zones behind it', () => {
    const touch = makeTouch();
    const down = touchEvent(1, 700, 600);
    env.byId('touch-interact').fire('pointerdown', down);
    expect(down.stopped).toBe(true);
    expect(touch.stickId).toBe(null);
    expect(touch.lookId).toBe(null);
  });

  it('every button label comes from the string table', () => {
    const touch = makeTouch();
    expect(env.byId('touch-interact').textContent).toBe(STRINGS['touch.interact']);
    expect(env.byId('touch-crouch').textContent).toBe(STRINGS['touch.crouch']);
    expect(env.byId('touch-torch').textContent).toBe(STRINGS['touch.torch']);
    expect(env.byId('touch-email').textContent).toBe(STRINGS['touch.email']);
    expect(env.byId('touch-pause').textContent).toBe(STRINGS['touch.pause']);
    expect(env.byId('touch-rotate').textContent).toBe(STRINGS['touch.rotate']);
    expect(env.byId('touch').getAttribute('aria-label')).toBe(STRINGS['touch.label']);
    expect(touch).toBeTruthy();
  });

  it('reset() drops every finger, key and latch (the pause screen calls it)', () => {
    vi.useFakeTimers();
    const touch = makeTouch();
    env.byId('touch-move').fire('pointerdown', touchEvent(1, 150, 400));
    env.byId('touch-move').fire('pointermove', touchEvent(1, 150, 344));
    env.byId('touch-crouch').fire('pointerdown', touchEvent(2, 800, 600));
    env.byId('touch-interact').fire('pointerdown', touchEvent(3, 900, 600));
    env.byId('touch-torch').fire('pointerdown', touchEvent(4, 700, 600));
    env.byId('touch-look').fire('pointerdown', touchEvent(5, 500, 300));
    env.byId('touch-look').fire('pointermove', touchEvent(5, 530, 300));

    touch.reset();

    expect(touch.moveAxis).toEqual({ forward: 0, strafe: 0 });
    expect(touch.down('KeyC')).toBe(false);
    expect(touch.down('KeyE')).toBe(false);
    expect(touch.down('KeyF')).toBe(false);
    expect(touch.consumeLook()).toEqual({ yawDelta: 0, pitchDelta: 0 });
    expect(touch.stickId).toBe(null);
    expect(touch.lookId).toBe(null);
    expect(env.byId('touch-stick').classList.contains('hidden')).toBe(true);
    // and the timers are gone: nothing fires later
    vi.advanceTimersByTime(CONFIG.touch.tapMs + 1);
    expect(touch.down('KeyF')).toBe(false);
  });
});

/* --------------------------------------------------------------- the Input merge */

describe('M6: Input merges the touch layer with the keyboard', () => {
  let input;
  let touch;

  beforeEach(() => {
    const win = phoneWindow();
    input = new Input(win);
    touch = input.touch;
    expect(touch).toBeInstanceOf(TouchControls);
  });

  it('the stick is the move axis', () => {
    env.byId('touch-move').fire('pointerdown', touchEvent(1, 150, 400));
    env.byId('touch-move').fire('pointermove', touchEvent(1, 150, 344));
    expect(input.moveAxis.forward).toBeCloseTo(1, 5);
    expect(input.moveAxis.strafe).toBeCloseTo(0, 5);
  });

  it('a key and the stick on the same axis add up to full deflection, not past it', () => {
    input.onKeyDown({ code: 'KeyW', repeat: false, preventDefault() {} });
    env.byId('touch-move').fire('pointerdown', touchEvent(1, 150, 400));
    env.byId('touch-move').fire('pointermove', touchEvent(1, 150, 344));
    expect(input.moveAxis.forward).toBe(1);
  });

  it('the keyboard alone still moves the player with no finger on the screen', () => {
    input.onKeyDown({ code: 'KeyW', repeat: false, preventDefault() {} });
    input.onKeyDown({ code: 'KeyA', repeat: false, preventDefault() {} });
    expect(input.moveAxis).toEqual({ forward: 1, strafe: -1 });
    input.onKeyUp({ code: 'KeyW' });
    input.onKeyUp({ code: 'KeyA' });
    expect(input.moveAxis).toEqual({ forward: 0, strafe: 0 });
  });

  it('down() reads the keyboard and the buttons alike', () => {
    env.byId('touch-interact').fire('pointerdown', touchEvent(1, 900, 600));
    expect(input.down('KeyE')).toBe(true);
    env.byId('touch-interact').fire('pointerup', touchEvent(1, 900, 600));
    expect(input.down('KeyE')).toBe(false);
    input.onKeyDown({ code: 'KeyE', repeat: false, preventDefault() {} });
    expect(input.down('KeyE')).toBe(true);
  });

  it('the torch button is read by the keyboard path: down(KeyF) then up', () => {
    vi.useFakeTimers();
    env.byId('touch-torch').fire('pointerdown', touchEvent(1, 700, 600));
    expect(input.down('KeyF')).toBe(true);
    vi.advanceTimersByTime(CONFIG.touch.tapMs + 1);
    expect(input.down('KeyF')).toBe(false);
  });

  it('crouching follows the crouch button', () => {
    expect(input.crouching).toBe(false);
    env.byId('touch-crouch').fire('pointerdown', touchEvent(1, 800, 600));
    expect(input.crouching).toBe(true);
    env.byId('touch-crouch').fire('pointerdown', touchEvent(2, 800, 600));
    expect(input.crouching).toBe(false);
  });

  it('sprinting follows the stick pushed past the ring', () => {
    const radius = CONFIG.touch.stickRadius;
    env.byId('touch-move').fire('pointerdown', touchEvent(1, 150, 400));
    env.byId('touch-move').fire('pointermove', touchEvent(1, 150, 400 - radius * 0.7));
    expect(input.sprinting).toBe(false);
    env.byId('touch-move').fire('pointermove', touchEvent(1, 150, 400 - radius * 1.5));
    expect(input.sprinting).toBe(true);
  });

  it('the shift key still runs on a device that has both', () => {
    input.onKeyDown({ code: 'ShiftLeft', repeat: false, preventDefault() {} });
    expect(input.sprinting).toBe(true);
  });

  it('consumeMouse() carries the look drag in the mouse units', () => {
    env.byId('touch-look').fire('pointerdown', touchEvent(1, 500, 300));
    env.byId('touch-look').fire('pointermove', touchEvent(1, 520, 310));
    const look = input.consumeMouse();
    expect(look.yawDelta).toBe(20);
    expect(look.pitchDelta).toBe(10);
    expect(input.consumeMouse()).toEqual({ yawDelta: 0, pitchDelta: 0 });
  });

  it('consumeMouse() adds the mouse and the touch drag together', () => {
    input.locked = true;
    input.onMouseMove({ movementX: 5, movementY: -3 });
    env.byId('touch-look').fire('pointerdown', touchEvent(1, 500, 300));
    env.byId('touch-look').fire('pointermove', touchEvent(1, 510, 300));
    const look = input.consumeMouse();
    expect(look.yawDelta).toBe(15);
    expect(look.pitchDelta).toBe(-3);
  });

  it('a desktop Input has no touch layer and reads the keyboard only', () => {
    const desktop = new Input(desktopWindow());
    expect(desktop.touch).toBeNull();
    desktop.onKeyDown({ code: 'KeyW', repeat: false, preventDefault() {} });
    expect(desktop.moveAxis).toEqual({ forward: 1, strafe: 0 });
    expect(desktop.down('KeyE')).toBe(false);
  });

  it('releaseAll() clears the keys and the fingers', () => {
    input.onKeyDown({ code: 'KeyW', repeat: false, preventDefault() {} });
    env.byId('touch-crouch').fire('pointerdown', touchEvent(1, 800, 600));
    env.byId('touch-move').fire('pointerdown', touchEvent(2, 150, 400));
    env.byId('touch-move').fire('pointermove', touchEvent(2, 150, 344));
    input.releaseAll();
    expect(input.moveAxis).toEqual({ forward: 0, strafe: 0 });
    expect(input.crouching).toBe(false);
    expect(input.down('KeyW')).toBe(false);
  });

  it('the pause button reaches the game through the hook Input forwards', () => {
    const onPause = vi.fn();
    input.onPause = onPause;
    env.byId('touch-pause').fire('pointerdown', touchEvent(1, 700, 500));
    expect(onPause).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------------- the layer off a desktop screen */

describe('M6: the touch layer is hidden on a desktop', () => {
  it('the markup ships the layer hidden', () => {
    expect(html).toMatch(/<div id="touch" class="hidden"/);
    expect(html).toMatch(/<div id="touch-stick" class="hidden">/);
  });

  it('the stylesheet hides it with the class and shows nothing else', () => {
    expect(css).toMatch(/#touch\.hidden \{ display: none; \}/);
  });

  it('a layer that is not enabled stays hidden and tells the DOM it is a desktop', () => {
    const touch = new TouchControls({ document: env.document });
    expect(touch.enabled).toBe(false);
    expect(env.byId('touch').classList.contains('hidden')).toBe(true);
    expect(env.byId('touch').getAttribute('aria-hidden')).toBe('true');
    expect(env.byId('body').dataset.touch).toBe('off');
  });

  it('a desktop Input leaves the layer hidden and never builds one', () => {
    const desktop = new Input(desktopWindow());
    expect(desktop.touch).toBeNull();
    expect(env.byId('body').dataset.touch).toBeUndefined();
    expect(env.byId('touch').classList.contains('hidden')).toBe(true);
  });

  it('a phone Input shows it and marks the body', () => {
    new Input(phoneWindow());
    expect(env.byId('touch').classList.contains('hidden')).toBe(false);
    expect(env.byId('touch').getAttribute('aria-hidden')).toBe('false');
    expect(env.byId('body').dataset.touch).toBe('on');
  });

  it('switching the layer off puts every finger and key away', () => {
    const touch = makeTouch();
    env.byId('touch-crouch').fire('pointerdown', touchEvent(1, 800, 600));
    env.byId('touch-move').fire('pointerdown', touchEvent(2, 150, 400));
    env.byId('touch-move').fire('pointermove', touchEvent(2, 150, 344));
    touch.setEnabled(false);
    expect(env.byId('touch').classList.contains('hidden')).toBe(true);
    expect(touch.down('KeyC')).toBe(false);
    expect(touch.moveAxis).toEqual({ forward: 0, strafe: 0 });
    expect(env.byId('body').dataset.touch).toBe('off');
  });
});

/* --------------------------------------------------------------- markup and styles */

describe('M6: the markup the touch layer binds', () => {
  it('every element the layer looks up is in index.html', () => {
    for (const id of TOUCH_ELEMENT_IDS) expect(html, id).toContain(`id="${id}"`);
  });

  it('the five buttons are real buttons in the markup', () => {
    for (const id of ['touch-interact', 'touch-crouch', 'touch-torch', 'touch-email', 'touch-pause']) {
      const tag = new RegExp(`<button[^>]*id="${id}"[^>]*>`).exec(html);
      expect(tag, id).toBeTruthy();
      expect(tag[0]).toContain('type="button"');
    }
  });

  it('no touch label is written into the markup', () => {
    for (const key of ['touch.interact', 'touch.crouch', 'touch.torch', 'touch.email', 'touch.pause', 'touch.rotate']) {
      expect(html, key).not.toContain(`>${STRINGS[key]}<`);
    }
  });

  it('the viewport allows the safe-area insets to be read', () => {
    expect(html).toMatch(/<meta name="viewport"[^>]*viewport-fit=cover/);
  });

  it('the canvas and the page give the drag to the game', () => {
    expect(css).toMatch(/#game \{[^}]*touch-action: none/);
    expect(css).toMatch(/html, body \{[^}]*touch-action: none/);
    expect(css).toMatch(/#touch \.touch-zone \{[^}]*touch-action: none/);
  });

  it('every touch button is at least 48 px on both sides', () => {
    const rule = /#touch \.touch-btn \{([^}]*)\}/.exec(css);
    expect(rule, 'a rule for the touch buttons').toBeTruthy();
    const minW = /min-width:\s*(\d+)px/.exec(rule[1]);
    const minH = /min-height:\s*(\d+)px/.exec(rule[1]);
    expect(Number(minW[1])).toBeGreaterThanOrEqual(48);
    expect(Number(minH[1])).toBeGreaterThanOrEqual(48);
    // and the pause card's own buttons on a small screen
    expect(css).toMatch(/@media[^{]*\{[\s\S]*#pause \.pause-resume[^{]*\{[^}]*min-height: 48px/);
  });

  it('the button cluster and the HUD stay inside the safe-area insets', () => {
    expect(css).toMatch(/#touch-buttons \{[^}]*env\(safe-area-inset-right\)/);
    expect(css).toMatch(/#touch-buttons \{[^}]*env\(safe-area-inset-bottom\)/);
    expect(css).toMatch(/#hud \{[^}]*env\(safe-area-inset-top\)/);
  });

  it('a portrait phone gets the turn-it-sideways hint, and it takes no touches', () => {
    expect(css).toMatch(/@media \(orientation: portrait\) \{ #touch-rotate \{ display: block; \} \}/);
    expect(css).toMatch(/#touch-rotate \{[^}]*pointer-events: none/);
  });

  it('the HUD is scaled down on a small screen and the scale option still applies', () => {
    // the option's own variable is still multiplied, and a second variable
    // carries the phone's step, so 100% is smaller and 140% is still 140%
    expect(css).toContain('var(--hud-scale, 1) * var(--hud-screen-scale, 1)');
    expect(css).toMatch(/@media \(max-width: 820px\)[^{]*\{[\s\S]*#hud \{ --hud-screen-scale: 0\.8;/);
    // the option's own variable is still the one the panel writes
    expect(css).toMatch(/#hud \{[^}]*--hud-plate[^}]*var\(--hud-screen-scale, 1\)/);
  });
});

/* ------------------------------------------------------- the screens that follow */

describe('M6: the pause screen and the title know the device', () => {
  it('a phone reads the touch control map, a desktop the keyboard one', async () => {
    const { PauseScreen } = await import('../src/ui/PauseScreen.js');
    env.byId('body').dataset.touch = 'off';
    const desktop = new PauseScreen();
    expect(desktop.controlKeys()).toEqual(CONTROL_KEYS);

    env.byId('body').dataset.touch = 'on';
    const phone = new PauseScreen();
    expect(phone.controlKeys()).toEqual(TOUCH_CONTROL_KEYS);
    const rows = env.byId('pause-controls').children;
    expect(rows).toHaveLength(TOUCH_CONTROL_KEYS.length);
    expect(rows[0].textContent).toBe(STRINGS[TOUCH_CONTROL_KEYS[0]]);
  });

  it('every touch control line exists in the string table', () => {
    for (const key of TOUCH_CONTROL_KEYS) {
      expect(STRINGS[key], key).toBeTruthy();
      expect(key.startsWith('controls.touch.'), key).toBe(true);
    }
  });

  it('the pause hint says Resume on a phone and Esc on a desktop', async () => {
    const { PauseScreen } = await import('../src/ui/PauseScreen.js');
    env.byId('body').dataset.touch = 'off';
    const desktop = new PauseScreen();
    expect(env.byId('pause-hint').textContent).toBe(STRINGS['pause.hint']);
    const desktopKeys = desktop.controlKeys();

    env.byId('body').dataset.touch = 'on';
    const phone = new PauseScreen();
    expect(env.byId('pause-hint').textContent).toBe(STRINGS['pause.hint.touch']);
    expect(desktopKeys).toEqual(CONTROL_KEYS);
    expect(phone.controlKeys()).toEqual(TOUCH_CONTROL_KEYS);
  });

  it('the control map is rebuilt when the pause screen opens', async () => {
    // Hud is built before Input, so the card is built while the body is still
    // unmarked; opening it again must pick the map the device now has.
    const { PauseScreen } = await import('../src/ui/PauseScreen.js');
    env.byId('body').dataset.touch = 'off';
    const screen = new PauseScreen();
    expect(env.byId('pause-controls').children).toHaveLength(CONTROL_KEYS.length);
    env.byId('body').dataset.touch = 'on';
    screen.show();
    const rows = env.byId('pause-controls').children;
    expect(rows).toHaveLength(TOUCH_CONTROL_KEYS.length);
    expect(rows[0].textContent).toBe(STRINGS[TOUCH_CONTROL_KEYS[0]]);
  });

  it('the title screen says tap on a phone and Enter on a desktop', async () => {
    const { Hud } = await import('../src/ui/Hud.js');
    const hud = new Hud();
    env.byId('body').dataset.touch = 'on';
    hud.applyStaticText();
    expect(env.byId('selector:#overlay p:not(.keys)').textContent).toBe(STRINGS['title.hint.touch']);
    env.byId('body').dataset.touch = 'off';
    hud.applyStaticText();
    expect(env.byId('selector:#overlay p:not(.keys)').textContent).toBe(STRINGS['title.hint']);
    expect(STRINGS['title.hint.touch']).toMatch(/[Tt]ap/);
  });

  it('Game starts the night on a tap and asks for no lock on a touch device', () => {
    // the pointerdown path is on the title overlay, gated by isTouch
    expect(gameSrc).toMatch(/this\.overlay\.addEventListener\('pointerdown', \(\) => \{\s*\n\s*if \(this\.input && this\.input\.isTouch\) this\.startNight\(\);/);
    // the pointer lock request is still there; Input is what declines it
    const body = /startNight\(\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(body[1]).toContain('requestLock');
    expect(inputSrc).toMatch(/requestLock\(canvas\) \{\s*\n\s*if \(this\.isTouch\) return false;/);
  });

  it('Game wires the touch pause button and drops the fingers on a pause', () => {
    expect(gameSrc).toMatch(/this\.input\.onPause = \(\) => \{/);
    expect(gameSrc).toContain('this.hud.pause.canPause()');
    expect(gameSrc).toContain('this.input.releaseAll()');
    expect(gameSrc).toContain('this.email.setVisible(false)');
  });

  it('the email panel still opens from the merged Tab', () => {
    // Game reads the email panel from Input.down('Tab'), which the email
    // button now latches, so the touch button opens the panel with no change
    // to the panel itself.
    expect(gameSrc).toContain("this.email.setVisible(this.input.down('Tab'))");
    const input = new Input(phoneWindow());
    env.byId('touch-email').fire('pointerdown', touchEvent(1, 700, 700));
    expect(input.down('Tab')).toBe(true);
  });
});
