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
    // The word goes in the button's own label span, and it is the button's
    // accessible name too; nothing is written over the icon beside it.
    for (const [id, key] of [
      ['touch-interact', 'touch.interact'],
      ['touch-crouch', 'touch.crouch'],
      ['touch-torch', 'touch.torch'],
      ['touch-email', 'touch.email'],
      ['touch-pause', 'touch.pause'],
    ]) {
      expect(env.byId(`${id}-label`).textContent, id).toBe(STRINGS[key]);
      expect(env.byId(id).getAttribute('aria-label'), id).toBe(STRINGS[key]);
      expect(env.byId(id).textContent, `${id} writes no text of its own`).toBe('');
    }
    expect(env.byId('touch-rotate').textContent).toBe(STRINGS['touch.rotate']);
    expect(env.byId('touch').getAttribute('aria-label')).toBe(STRINGS['touch.label']);
    expect(touch).toBeTruthy();
  });

  it('each button captures its own pointer, so a press never becomes a look drag', () => {
    const touch = makeTouch();
    const button = env.byId('touch-interact');
    const down = touchEvent(4, 300, 600);
    button.fire('pointerdown', down);
    expect(button.captured).toContain(4); // the finger belongs to the button
    expect(down.stopped).toBe(true); // the look zone underneath sees nothing
    expect(touch.lookId).toBe(null);
    expect(touch.stickId).toBe(null);
    // and the capture is handed back when the finger lifts
    button.fire('pointerup', touchEvent(4, 300, 600));
    expect(touch.down('KeyE')).toBe(false);
    expect(button.classList.contains('is-down')).toBe(false);
  });

  it('every button holds a press the same way: the pointer is captured on the way down', () => {
    makeTouch();
    for (const id of ['touch-interact', 'touch-crouch', 'touch-torch', 'touch-email', 'touch-pause']) {
      const button = env.byId(id);
      button.fire('pointerdown', touchEvent(9, 300, 600));
      expect(button.captured, id).toContain(9);
      button.fire('pointercancel', touchEvent(9, 300, 600));
    }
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

  /* ---------------------------------------------------------------- the icons */

  /** The whole <button>…</button> block for one button id. */
  function buttonBlock(id) {
    const open = new RegExp(`<button[^>]*id="${id}"[^>]*>`).exec(html);
    expect(open, id).toBeTruthy();
    const end = html.indexOf('</button>', open.index);
    expect(end, `${id} is closed`).toBeGreaterThan(open.index);
    return html.slice(open.index, end);
  }

  it('every button is an inline SVG icon over a word span', () => {
    for (const id of ['touch-interact', 'touch-crouch', 'touch-torch', 'touch-email', 'touch-pause']) {
      const block = buttonBlock(id);
      // an icon: an inline svg in a span that says nothing to a screen reader
      expect(block, id).toMatch(/<span class="touch-ico" aria-hidden="true"><svg[^>]*viewBox="0 0 24 24"/);
      expect(block, id).toContain('</svg></span>');
      // a drawing, not an empty box: at least one shape inside the svg
      const svg = /<svg[^>]*>([\s\S]*?)<\/svg>/.exec(block);
      expect(svg[1].trim().length, `${id} draws something`).toBeGreaterThan(0);
      expect(svg[1], id).toMatch(/<(path|rect|circle|line|polyline|polygon)\b/);
      // and the word underneath, in its own span, filled from the string table
      expect(block, id).toContain(`<span class="touch-label" id="${id}-label"></span>`);
    }
  });

  it('the icons are the five the brief asked for, one each', () => {
    // torch: a torch body with beam rays; crouch: a figure and the floor;
    // email: an envelope; pause: two bars; interact: a hand.
    const shapes = {
      'touch-torch': /<path d="M9 4h6v3l-1\.8 2\.4V20[^"]*" \/>/, // the torch body
      'touch-crouch': /<circle cx="10" cy="5" r="2" \/>/, // the head
      'touch-email': /<rect x="3" y="6\.4" width="18" height="11\.2" rx="1\.6" \/>/, // the envelope
      'touch-pause': /<path d="M9\.4 5v14M14\.6 5v14" \/>/, // the two bars
      'touch-interact': /<path d="M9\.4 12\.4V5\.6a1\.5 1\.5 0 0 1 3 0v5" \/>/, // the hand
    };
    for (const [id, shape] of Object.entries(shapes)) {
      expect(buttonBlock(id), id).toMatch(shape);
    }
    // the torch's beam is three rays above the body, not a second icon
    expect(buttonBlock('touch-torch')).toContain('M12 1.6v1.6M7.4 2.2l1 1.3M16.6 2.2l-1 1.3');
    // the envelope's flap
    expect(buttonBlock('touch-email')).toContain('M3.8 7.6 12 13.2l8.2-5.6');
    // the crouched figure stands on a floor line
    expect(buttonBlock('touch-crouch')).toContain('M4 20.6h16');
  });

  it('the icon is drawn in the button\'s own colour, so it follows the press state', () => {
    const ico = /#touch \.touch-btn \.touch-ico svg \{([^}]*)\}/.exec(css);
    expect(ico, 'a rule for the button icons').toBeTruthy();
    expect(ico[1]).toMatch(/stroke:\s*currentColor/);
    expect(ico[1]).toMatch(/fill:\s*none/);
    // no hardcoded colour inside an icon: it takes the text colour
    for (const id of ['touch-interact', 'touch-crouch', 'touch-torch', 'touch-email', 'touch-pause']) {
      expect(buttonBlock(id), id).not.toMatch(/(fill|stroke)="#/);
    }
    // the pause bars get the one heavier stroke
    expect(html).toContain('<svg class="ico-heavy" viewBox="0 0 24 24" focusable="false">');
    expect(css).toMatch(/#touch \.touch-btn \.touch-ico svg\.ico-heavy \{[^}]*stroke-width: 2\.8/);
  });

  it('the word sits in the button, under the icon, and never over it', () => {
    const btn = /#touch \.touch-btn \{([^}]*)\}/.exec(css);
    expect(btn[1]).toMatch(/flex-direction: column/);
    expect(btn[1]).toMatch(/align-items: center/);
    // the label is a span of its own, so writing the word cannot wipe the icon
    const label = /#touch \.touch-btn \.touch-label \{([^}]*)\}/.exec(css);
    expect(label[1]).toMatch(/white-space: nowrap/);
    // and neither the icon nor the word steals the press from the button
    expect(css).toMatch(/#touch \.touch-btn \.touch-ico \{[^}]*pointer-events: none/);
    expect(label[1]).toMatch(/pointer-events: none/);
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

  /* --------------------------------------------------------------- the layout */

  /**
   * A rule's body, by its exact selector. A grouped rule (`a, b { … }`) is
   * found by any one of its selectors, so a button that shares a rule with its
   * neighbour is still read back on its own.
   */
  function cssRule(selector) {
    // the comments go first: a comment block carries no selector of its own
    const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of bare.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const parts = m[1].split(',').map((part) => part.trim());
      if (parts.includes(selector)) return m[2];
    }
    throw new Error(`no rule in src/styles.css for ${selector}`);
  }

  /** A length in px out of a rule body, or null when it does not state one. */
  function px(body, prop) {
    const m = new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+)px`).exec(body);
    return m ? Number(m[1]) : null;
  }

  /**
   * A button's box, in px measured from the bottom-right corner of its group:
   * right is how far its right edge is from that corner, bottom how far its
   * bottom edge is, w and h its own size. The per-button rules are two ids
   * deep, so they are the ones that win over the shared `#touch .touch-btn`.
   */
  function buttonBox(id) {
    const body = cssRule(`#touch #${id}`);
    const shared = cssRule('#touch .touch-btn');
    const box = {
      right: px(body, 'right') ?? 0,
      bottom: px(body, 'bottom') ?? 0,
      // a button that does not state its own size takes the shared 64 px one
      w: px(body, 'width') ?? px(shared, 'width'),
      h: px(body, 'height') ?? px(shared, 'height'),
    };
    expect(box.w, `${id} states its width`).toBeGreaterThanOrEqual(48);
    expect(box.h, `${id} states its height`).toBeGreaterThanOrEqual(48);
    return box;
  }

  it('the sizes are the ones the arc is drawn to: 96 / 64 / 48', () => {
    // The shared rule carries the 64 px default and the two ids deep rules
    // carry each button's own size - a lone id would lose to `#touch .touch-btn`.
    for (const [id, size] of Object.entries({
      'touch-interact': 96,
      'touch-crouch': 64,
      'touch-torch': 64,
      'touch-email': 48,
      'touch-pause': 48,
    })) {
      const box = buttonBox(id);
      expect(box.w, `${id} width`).toBe(size);
      expect(box.h, `${id} height`).toBe(size);
      // and the floor in min-width/min-height is never below that size, so the
      // size holds if the content ever wants more room
      const body = cssRule(`#touch #${id}`);
      const shared = cssRule('#touch .touch-btn');
      expect(px(body, 'min-width') ?? px(shared, 'min-width'), `${id} min-width`).toBeGreaterThanOrEqual(size);
      expect(px(body, 'min-height') ?? px(shared, 'min-height'), `${id} min-height`).toBeGreaterThanOrEqual(size);
    }
  });

  it('the arc: interact in the corner, crouch to its left, torch above it', () => {
    const interact = buttonBox('touch-interact');
    const crouch = buttonBox('touch-crouch');
    const torch = buttonBox('touch-torch');
    // the primary action is the corner button, under the right thumb
    expect(interact.right).toBe(0);
    expect(interact.bottom).toBe(0);
    // crouch sits beside it, torch above it: the two ends of the arc
    expect(crouch.right).toBeGreaterThan(interact.w);
    expect(crouch.bottom).toBeLessThan(interact.h);
    expect(torch.bottom).toBeGreaterThan(interact.h);
    expect(torch.right).toBeLessThan(interact.w);
  });

  it('no two buttons in the arc are closer than 8 px, and they stay inside the cluster box', () => {
    const ids = ['touch-interact', 'touch-crouch', 'touch-torch'];
    const boxes = Object.fromEntries(ids.map((id) => [id, buttonBox(id)]));
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = boxes[ids[i]];
        const b = boxes[ids[j]];
        // the gap between two boxes, edge to edge, in the plane of the group
        const dx = Math.max(a.right - (b.right + b.w), b.right - (a.right + a.w), 0);
        const dy = Math.max(a.bottom - (b.bottom + b.h), b.bottom - (a.bottom + a.h), 0);
        expect(Math.hypot(dx, dy), `${ids[i]} and ${ids[j]}`).toBeGreaterThanOrEqual(8);
      }
    }
    // the group box the stylesheet declares holds all three
    const group = cssRule('#touch-buttons');
    const w = px(group, 'width');
    const h = px(group, 'height');
    for (const [id, box] of Object.entries(boxes)) {
      expect(box.right + box.w, `${id} fits right to left`).toBeLessThanOrEqual(w);
      expect(box.bottom + box.h, `${id} fits bottom to top`).toBeLessThanOrEqual(h);
    }
    // and the group sits inside the safe-area insets, off the corner by 14 px
    expect(group).toMatch(/right: calc\(14px \+ env\(safe-area-inset-right\)\)/);
    expect(group).toMatch(/bottom: calc\(14px \+ env\(safe-area-inset-bottom\)\)/);
  });

  it('the cluster still fits a 360 x 640 portrait screen', () => {
    const group = cssRule('#touch-buttons');
    const w = px(group, 'width');
    const h = px(group, 'height');
    const inset = 14; // the plain offset the cluster keeps off the corner
    expect(w + 2 * inset, 'fits across a 360 px screen').toBeLessThanOrEqual(360);
    expect(h + 2 * inset, 'fits up a 640 px screen').toBeLessThanOrEqual(640);
    // the utility pair is 48 px each in a column, so it fits the same screen
    // and leaves the middle of it free
    const utility = cssRule('#touch-utility');
    expect(px(utility, 'gap')).toBeGreaterThanOrEqual(8);
    expect(2 * 48 + px(utility, 'gap') + inset, 'the utility column').toBeLessThanOrEqual(640);
    // and the portrait hint is still the one line at the top centre
    expect(css).toMatch(/@media \(orientation: portrait\) \{ #touch-rotate \{ display: block; \} \}/);
  });

  it('the utilities sit in the top corner, out of the thumb path, inside the safe area', () => {
    const utility = cssRule('#touch-utility');
    expect(utility).toMatch(/right: calc\(14px \+ env\(safe-area-inset-right\)\)/);
    expect(utility).toMatch(/top: calc\(54px \+ env\(safe-area-inset-top\)\)/);
    expect(utility).toMatch(/flex-direction: column/);
    // under the build stamp: clear of the HUD's top strip, which ends near 40 px
    const top = Number(/top:\s*calc\((\d+)px/.exec(utility)[1]);
    expect(top, 'clear of the HUD top strip').toBeGreaterThanOrEqual(40);
    // the markup puts pause and email there, and only those two
    const block = /<div id="touch-utility">([\s\S]*?)<\/div>/.exec(html);
    expect(block, '#touch-utility is in the markup').toBeTruthy();
    expect(block[1]).toContain('id="touch-pause"');
    expect(block[1]).toContain('id="touch-email"');
    for (const id of ['touch-interact', 'touch-crouch', 'touch-torch']) {
      expect(block[1], `${id} is not a utility`).not.toContain(`id="${id}"`);
    }
    // and the arc holds the three thumb buttons, none of the utilities
    const arc = /<div id="touch-buttons">([\s\S]*?)<\/div>/.exec(html);
    expect(arc, '#touch-buttons is in the markup').toBeTruthy();
    for (const id of ['touch-interact', 'touch-crouch', 'touch-torch']) {
      expect(arc[1], id).toContain(`id="${id}"`);
    }
    for (const id of ['touch-email', 'touch-pause']) {
      expect(arc[1], `${id} is not in the arc`).not.toContain(`id="${id}"`);
    }
    // the group boxes themselves take no touches, so the gaps are look drag
    expect(cssRule('#touch-buttons')).toMatch(/pointer-events: none/);
    expect(utility).toMatch(/pointer-events: none/);
  });

  it('a press is filled, scaled and still says its word', () => {
    const pressed = cssRule('#touch .touch-btn.is-down');
    // the finger on the glass and the latched state look the same
    expect(cssRule('#touch .touch-btn:active'), 'the same rule for :active').toBe(pressed);
    expect(pressed).toMatch(/background: #e0a33c/);
    expect(pressed).toMatch(/transform: scale\(0\.9\d*\)/);
    expect(pressed).toMatch(/color: #05070a/);
    // the word is never hidden or shrunk away in the pressed state
    expect(pressed).not.toMatch(/display:\s*none/);
    expect(css).not.toMatch(/\.is-down[^{]*\{[^}]*\.touch-label[^}]*display:\s*none/);
    // and the button eases into it rather than snapping
    expect(cssRule('#touch .touch-btn')).toMatch(/transition: transform 90ms ease-out/);
  });

  it('a per-button rule never beats the pressed fill', () => {
    // The pressed state is `#touch .touch-btn.is-down`, one class more specific
    // than the shared rule. A per-button `#touch #touch-interact` background
    // would out-specify it and leave the pressed word dark on a dark plate, so
    // the primary's darker plate is a variable instead of a background of its own.
    for (const id of ['touch-interact', 'touch-crouch', 'touch-torch', 'touch-email', 'touch-pause']) {
      const body = cssRule(`#touch #${id}`);
      expect(body, `${id} states no background of its own`).not.toMatch(/(?:^|[;\s])background:/);
      expect(body, `${id} states no colour of its own`).not.toMatch(/(?:^|[;\s])color:/);
      expect(body, `${id} states no border colour of its own`).not.toMatch(/border-color:/);
    }
    expect(cssRule('#touch .touch-btn')).toMatch(/background: var\(--touch-plate, rgba\(/);
    expect(cssRule('#touch #touch-interact')).toMatch(/--touch-plate: rgba\(3, 6, 10, 0\.74\)/);
    expect(cssRule('#touch .touch-btn.is-down')).toMatch(/background: #e0a33c/);
  });

  it('the button labels hold 4.5:1 over the brightest frame, resting and pressed', () => {
    // the arithmetic the HUD plate is held to, on the buttons' own plate: the
    // plate composites over the brightest pixel of a lit ceiling (#f0eadf)
    const srgb = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const lum = (rgb) => 0.2126 * srgb(rgb[0]) + 0.7152 * srgb(rgb[1]) + 0.0722 * srgb(rgb[2]);
    const ratio = (a, b) => {
      const la = lum(a);
      const lb = lum(b);
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    };
    const hex = (h) => { const s = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)); };
    const over = (alpha, rgb, bg) => rgb.map((c, i) => alpha * c + (1 - alpha) * bg[i]);
    const ceiling = hex('#f0eadf');
    const label = hex('#d8dee9');

    for (const [selector, alpha] of [
      ['#touch .touch-btn', 0.66],
      ['#touch #touch-interact', 0.74],
    ]) {
      const stated = /rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/.exec(cssRule(selector));
      expect(stated, `${selector} states its plate`).toBeTruthy();
      expect(Number(stated[4]), `${selector} plate alpha`).toBeCloseTo(alpha, 2);
      const plate = over(Number(stated[4]), [Number(stated[1]), Number(stated[2]), Number(stated[3])], ceiling);
      expect(ratio(label, plate), `${selector} label on the plate`).toBeGreaterThanOrEqual(4.5);
    }
    // the pressed pair: dark ink on the amber fill
    expect(ratio(hex('#05070a'), hex('#e0a33c')), 'pressed label on amber').toBeGreaterThanOrEqual(4.5);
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
