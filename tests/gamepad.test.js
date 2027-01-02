/**
 * Q3: gamepad support. The pad reader (src/core/Gamepad.js), its merge into
 * src/core/Input.js beside the keyboard and the touch layer, the pause screen's
 * gamepad rows, and the rule that a dialog on screen turns the pad off.
 *
 * Every test feeds a fake standard-mapping pad through the injected provider -
 * there is no navigator.getGamepads in node, and there must not need to be one.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  Gamepad,
  GAMEPAD_BUTTONS,
  GAMEPAD_AXES,
  GAMEPAD_ACTIONS,
  gamepadConnected,
  readGamepads,
  browserGamepads,
  isUsablePad,
} from '../src/core/Gamepad.js';
import { Input, DIALOG_IDS } from '../src/core/Input.js';
import { STRINGS, GAMEPAD_CONTROL_KEYS, CONTROL_KEYS } from '../src/ui/strings.js';
import { CONFIG } from '../src/config.js';
import { bindings as gameBindings, createBindings } from '../src/ui/Bindings.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(root('../index.html'), 'utf8');
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const inputSrc = readFileSync(root('../src/core/Input.js'), 'utf8');

/* ------------------------------------------------------------- the fake pad */

/**
 * A fake standard-mapping pad: 4 axes and 17 buttons, in the shape
 * navigator.getGamepads() hands over - each button an object with pressed and
 * value, each axis a number.
 */
function makePad({ id = 'Fake Pad (STANDARD GAMEPAD Vendor: 045e Product: 02ea)' } = {}) {
  const pad = {
    id,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  };
  const api = {
    pad,
    axis(index, value) {
      pad.axes[index] = value;
      return api;
    },
    press(index) {
      pad.buttons[index] = { pressed: true, value: 1 };
      return api;
    },
    release(index) {
      pad.buttons[index] = { pressed: false, value: 0 };
      return api;
    },
    /** The provider to hand to Gamepad/Input: this pad, or nothing plugged in. */
    provider() {
      return [pad];
    },
  };
  return api;
}

/** A provider with no pad at all, as a desktop with nothing plugged in. */
const noPads = () => [null, null, null, null];

/* ------------------------------------------------------------------ the DOM */

function makeEnv() {
  const els = new Map();
  class El {
    constructor(id) {
      this.id = id;
      this._text = '';
      this.className = '';
      this.style = {};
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
    appendChild(child) { this.children.push(child); return child; }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    getAttribute(name) { return this.attrs[name]; }
    addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
    querySelectorAll() { return this.children; }
    closest() { return null; }
    focus() { this.focused = true; }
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
  // The classes index.html ships each element with, so #pause starts hidden and
  // dialogOpen() answers as it does in the page.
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
    pointerLockElement: null,
    exitPointerLock() {},
  };
  const window = {
    addEventListener: (type, fn) => { (winHandlers[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false }),
  };
  return { byId, document, window };
}

let env;
let savedDocument;
let savedWindow;

beforeEach(() => {
  savedDocument = globalThis.document;
  savedWindow = globalThis.window;
  env = makeEnv();
  // The night is under way: the title overlay is down and no dialog is up.
  // (index.html ships the title visible, which is what dialogOpen() sees.)
  for (const id of DIALOG_IDS) env.byId(id).classList.add('hidden');
  globalThis.document = env.document;
  globalThis.window = env.window;
});

afterEach(() => {
  globalThis.document = savedDocument;
  globalThis.window = savedWindow;
  CONFIG.interact.key = 'KeyE';
  CONFIG.torch.key = 'KeyF';
  for (const action of ['forward', 'back', 'left', 'right', 'sprint', 'crouch', 'interact', 'torch', 'email', 'pause']) {
    gameBindings.reset();
  }
});

/** An Input over a throwaway binding store, with a fake pad wired in. */
function makeInput({ pad = null, touch = null, bindings = null } = {}) {
  const store = bindings || createBindings({});
  const input = new Input(env.window, {
    touch,
    bindings: store,
    pad: pad === null ? new Gamepad({ gamepads: noPads }) : pad,
  });
  const keyDown = (code) => input.onKeyDown({ code, key: code, repeat: false, preventDefault() {} });
  const keyUp = (code) => input.onKeyUp({ code, key: code });
  return { input, bindings: store, keyDown, keyUp };
}

/** An Input with a live fake pad, and the pad's own helpers. */
function makePadInput(options = {}) {
  const pad = makePad();
  const gamepad = new Gamepad({ gamepads: pad.provider });
  const made = makeInput({ pad: gamepad, ...options });
  return { ...made, pad, gamepad };
}

/** Show one of the dialog overlays, as the game does when it opens. */
function openDialog(id) {
  env.byId(id).classList.remove('hidden');
  return env.byId(id);
}

/* ------------------------------------------------- the reader on its own */

describe('Q3: the gamepad reader', () => {
  it('reads a standard-mapping pad through the injected provider', () => {
    const pad = makePad();
    const gamepad = new Gamepad({ gamepads: pad.provider });
    expect(gamepad.connected).toBe(false);      // nothing read yet
    gamepad.poll();
    expect(gamepad.connected).toBe(true);
    expect(gamepad.id).toContain('Fake Pad');
  });

  it('has no pad with nothing plugged in, and never throws', () => {
    const gamepad = new Gamepad({ gamepads: noPads });
    gamepad.poll();
    expect(gamepad.connected).toBe(false);
    expect(gamepad.moveAxis).toEqual({ forward: 0, strafe: 0 });
    expect(gamepad.lookAxis).toEqual({ yawDelta: 0, pitchDelta: 0 });
    expect(gamepad.button(0)).toBe(false);
  });

  it('a provider that throws, or returns junk, is read as no pad', () => {
    const throwing = new Gamepad({ gamepads: () => { throw new Error('no gamepads here'); } });
    throwing.poll();
    expect(throwing.connected).toBe(false);
    const junk = new Gamepad({ gamepads: () => 'not a list' });
    junk.poll();
    expect(junk.connected).toBe(false);
    expect(readGamepads(undefined)).toEqual([]);
    expect(isUsablePad(null)).toBe(false);
    expect(isUsablePad({ connected: true })).toBe(false);
  });

  it('browserGamepads answers with no pads where there is no navigator.getGamepads', () => {
    expect(browserGamepads()).toEqual([]);
    expect(gamepadConnected()).toBe(false);
  });

  it('the default dead zone is the config one, and the stick inside it is centred', () => {
    const pad = makePad();
    const gamepad = new Gamepad({ gamepads: pad.provider });
    expect(gamepad.deadZone).toBe(CONFIG.gamepad.deadZone);
    pad.axis(GAMEPAD_AXES.moveX, 0.15);
    gamepad.poll();
    expect(gamepad.moveAxis).toEqual({ forward: 0, strafe: 0 });
  });

  it('past the dead zone the rest of the travel is rescaled to 0..1', () => {
    const pad = makePad();
    const gamepad = new Gamepad({ gamepads: pad.provider });
    // half way between the 0.2 rim and full deflection: 0.6 -> 0.5
    pad.axis(GAMEPAD_AXES.moveX, 0.6);
    gamepad.poll();
    expect(gamepad.moveAxis.strafe).toBeCloseTo(0.5, 6);
    pad.axis(GAMEPAD_AXES.moveX, 1);
    gamepad.poll();
    expect(gamepad.moveAxis.strafe).toBeCloseTo(1, 6);
  });

  it('left stick up is forward and right is strafe right - the W/S and A/D axes', () => {
    const pad = makePad();
    const gamepad = new Gamepad({ gamepads: pad.provider });
    pad.axis(GAMEPAD_AXES.moveY, -1);           // pushed up
    gamepad.poll();
    expect(gamepad.moveAxis.forward).toBeCloseTo(1, 6);
    expect(gamepad.moveAxis.strafe).toBeCloseTo(0, 6);
    pad.axis(GAMEPAD_AXES.moveY, 1);            // pushed down
    gamepad.poll();
    expect(gamepad.moveAxis.forward).toBeCloseTo(-1, 6);
    pad.axis(GAMEPAD_AXES.moveY, 0);
    pad.axis(GAMEPAD_AXES.moveX, 1);
    gamepad.poll();
    expect(gamepad.moveAxis.strafe).toBeCloseTo(1, 6);
  });

  it('the right stick is the look axis, in mouse pixels, with the mouse sign', () => {
    const pad = makePad();
    const gamepad = new Gamepad({ gamepads: pad.provider });
    pad.axis(GAMEPAD_AXES.lookX, 1);
    gamepad.poll();
    expect(gamepad.lookAxis.yawDelta).toBeCloseTo(CONFIG.gamepad.lookSpeed, 6);
    expect(gamepad.lookAxis.pitchDelta).toBeCloseTo(0, 6);
    pad.axis(GAMEPAD_AXES.lookX, 0);
    pad.axis(GAMEPAD_AXES.lookY, -1);
    gamepad.poll();
    expect(gamepad.lookAxis.pitchDelta).toBeCloseTo(-CONFIG.gamepad.lookSpeed, 6);
    // the right stick has the same dead zone as the left
    pad.axis(GAMEPAD_AXES.lookY, 0.1);
    gamepad.poll();
    expect(gamepad.lookAxis).toEqual({ yawDelta: 0, pitchDelta: 0 });
  });

  it('the look is stepped once a frame and consumed once', () => {
    const pad = makePad();
    const gamepad = new Gamepad({ gamepads: pad.provider });
    pad.axis(GAMEPAD_AXES.lookX, 1);
    gamepad.poll();
    gamepad.stepLook();
    gamepad.stepLook();                          // a second step is a second frame
    const look = gamepad.consumeLook();
    expect(look.yawDelta).toBeCloseTo(CONFIG.gamepad.lookSpeed * 2, 6);
    expect(gamepad.consumeLook()).toEqual({ yawDelta: 0, pitchDelta: 0 });
  });

  it('a button is down while its entry says so, in the standard-mapping order', () => {
    const pad = makePad();
    const gamepad = new Gamepad({ gamepads: pad.provider });
    expect(GAMEPAD_BUTTONS).toEqual({ interact: 0, crouch: 1, torch: 2, pause: 9 });
    pad.press(0);
    pad.press(9);
    gamepad.poll();
    expect(gamepad.button(0)).toBe(true);
    expect(gamepad.button(1)).toBe(false);
    expect(gamepad.button(9)).toBe(true);
    // a plain number is a button too, as some engines report it
    pad.pad.buttons[1] = 1;
    gamepad.poll();
    expect(gamepad.button(1)).toBe(true);
  });

  it('a pad that is unplugged between frames reads as no pad', () => {
    const pad = makePad();
    let plugged = true;
    const gamepad = new Gamepad({ gamepads: () => (plugged ? [pad.pad] : []) });
    pad.press(0);
    gamepad.poll();
    expect(gamepad.button(0)).toBe(true);
    plugged = false;
    gamepad.poll();
    expect(gamepad.connected).toBe(false);
    expect(gamepad.button(0)).toBe(false);
    expect(gamepad.moveAxis).toEqual({ forward: 0, strafe: 0 });
  });

  it('gamepadConnected answers for the pause screen, with or without a pad', () => {
    expect(gamepadConnected(noPads)).toBe(false);
    expect(gamepadConnected(makePad().provider)).toBe(true);
  });
});

/* ------------------------------------------------------- merged into Input */

describe('Q3: the pad merged into Input', () => {
  it('the left stick moves the player', () => {
    const { input, pad } = makePadInput();
    pad.axis(GAMEPAD_AXES.moveY, -1);
    expect(input.moveAxis.forward).toBeCloseTo(1, 6);
    pad.axis(GAMEPAD_AXES.moveY, 0);
    pad.axis(GAMEPAD_AXES.moveX, 1);
    expect(input.moveAxis.strafe).toBeCloseTo(1, 6);
    pad.axis(GAMEPAD_AXES.moveX, 0);
    expect(input.moveAxis).toEqual({ forward: 0, strafe: 0 });
  });

  it('the right stick feeds the same look path the mouse does, once a frame', () => {
    const { input, pad } = makePadInput();
    pad.axis(GAMEPAD_AXES.lookX, 1);
    input.poll();
    const first = input.consumeMouse();
    expect(first.yawDelta).toBeCloseTo(CONFIG.gamepad.lookSpeed, 6);
    expect(first.pitchDelta).toBeCloseTo(0, 6);
    // the same frame read twice hands the pad's look over once
    const second = input.consumeMouse();
    expect(second.yawDelta).toBeCloseTo(0, 6);
    // the next frame has its own
    input.poll();
    expect(input.consumeMouse().yawDelta).toBeCloseTo(CONFIG.gamepad.lookSpeed, 6);
  });

  it('A interacts, B crouches, X torches - through the same down() the keys use', () => {
    const { input, pad } = makePadInput();
    expect(input.down(CONFIG.interact.key)).toBe(false);
    pad.press(GAMEPAD_BUTTONS.interact);
    expect(input.down(CONFIG.interact.key)).toBe(true);
    expect(input.down('KeyE')).toBe(true);        // the legacy literal too
    expect(input.down('KeyC')).toBe(false);
    pad.release(GAMEPAD_BUTTONS.interact);

    pad.press(GAMEPAD_BUTTONS.crouch);
    expect(input.crouching).toBe(true);
    expect(input.down('KeyC')).toBe(true);
    pad.release(GAMEPAD_BUTTONS.crouch);
    expect(input.crouching).toBe(false);

    pad.press(GAMEPAD_BUTTONS.torch);
    expect(input.down(CONFIG.torch.key)).toBe(true);
    expect(input.down('KeyF')).toBe(true);
    pad.release(GAMEPAD_BUTTONS.torch);
    expect(input.down(CONFIG.torch.key)).toBe(false);
  });

  it('the pad does not press the keys it has no button for', () => {
    const { input, pad } = makePadInput();
    pad.press(GAMEPAD_BUTTONS.interact);
    pad.press(GAMEPAD_BUTTONS.crouch);
    pad.press(GAMEPAD_BUTTONS.torch);
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'Tab', 'KeyQ', 'Escape']) {
      expect(input.down(code), code).toBe(false);
    }
    expect(input.sprinting).toBe(false);
  });

  it('Start asks for the pause, once per press, on the path the touch button uses', () => {
    const { input, pad } = makePadInput();
    let pauses = 0;
    input.onPause = () => { pauses += 1; };
    pad.press(GAMEPAD_BUTTONS.pause);
    input.poll();
    expect(pauses).toBe(1);
    input.poll();                                 // still held: no second pause
    expect(pauses).toBe(1);
    pad.release(GAMEPAD_BUTTONS.pause);
    input.poll();
    pad.press(GAMEPAD_BUTTONS.pause);
    input.poll();
    expect(pauses).toBe(2);
  });

  it('Start closes the pause screen again, while the night is paused', () => {
    const { input, pad } = makePadInput();
    const screen = { visible: false };
    // Game's own handler: the pause screen toggles, as it does for Esc.
    input.onPause = () => { screen.visible = !screen.visible; };
    pad.press(GAMEPAD_BUTTONS.pause);
    input.poll();
    expect(screen.visible).toBe(true);
    pad.release(GAMEPAD_BUTTONS.pause);
    input.poll();
    pad.press(GAMEPAD_BUTTONS.pause);
    input.poll();                                 // Game.update() still polls while paused
    expect(screen.visible).toBe(false);
  });

  it('the pause screen open turns the pad off: no move, no look, no buttons', () => {
    const { input, pad } = makePadInput();
    pad.axis(GAMEPAD_AXES.moveY, -1);
    pad.axis(GAMEPAD_AXES.lookX, 1);
    pad.press(GAMEPAD_BUTTONS.interact);
    pad.press(GAMEPAD_BUTTONS.crouch);
    expect(input.moveAxis.forward).toBeCloseTo(1, 6);

    openDialog('pause');
    input.poll();
    expect(input.moveAxis).toEqual({ forward: 0, strafe: 0 });
    expect(input.consumeMouse()).toEqual({ yawDelta: 0, pitchDelta: 0 });
    expect(input.down(CONFIG.interact.key)).toBe(false);
    expect(input.down(CONFIG.torch.key)).toBe(false);
    expect(input.crouching).toBe(false);
    // and no look is saved up to jump the view when the dialog closes
    env.byId('pause').classList.add('hidden');
    expect(input.consumeMouse()).toEqual({ yawDelta: 0, pitchDelta: 0 });
    expect(input.moveAxis.forward).toBeCloseTo(1, 6);
  });

  it('every dialog overlay turns the pad off, not only the pause screen', () => {
    for (const id of DIALOG_IDS) {
      const { input, pad } = makePadInput();
      pad.axis(GAMEPAD_AXES.moveX, 1);
      expect(input.moveAxis.strafe).toBeCloseTo(1, 6);
      openDialog(id);
      expect(input.moveAxis.strafe, id).toBe(0);
      env.byId(id).classList.add('hidden');
    }
  });

  it('a rebind moves the pad with the action it is not bound to', () => {
    const store = createBindings({});
    store.set('interact', 'KeyG');
    const { input, pad } = makePadInput({ bindings: store });
    pad.press(GAMEPAD_BUTTONS.interact);
    expect(input.down(store.get('interact'))).toBe(true);   // what Game asks for
    expect(input.down('KeyG')).toBe(true);
    expect(input.down('KeyE')).toBe(true);                  // the legacy literal still answers
    expect(input.down('KeyW')).toBe(false);
  });

  it('no pad, no change: the keyboard is exactly what it was', () => {
    const { input, keyDown, keyUp } = makeInput();
    expect(input.pad.connected).toBe(false);
    expect(input.moveAxis).toEqual({ forward: 0, strafe: 0 });
    expect(input.consumeMouse()).toEqual({ yawDelta: 0, pitchDelta: 0 });
    expect(input.crouching).toBe(false);
    input.poll();                                   // a frame with no pad is a no-op
    keyDown('KeyW');
    expect(input.moveAxis.forward).toBe(1);
    keyDown('KeyC');
    expect(input.crouching).toBe(true);
    keyUp('KeyC');
    keyUp('KeyW');
    expect(input.moveAxis).toEqual({ forward: 0, strafe: 0 });
  });

  it('no pad, no change: the touch layer is exactly what it was', () => {
    const held = new Set();
    const touch = {
      onPause: null,
      enabled: false,
      moveAxis: { forward: 0, strafe: 0 },
      sprinting: false,
      setEnabled(on) { this.enabled = on; },
      down: (code) => held.has(code),
      press: (code) => held.add(code),
      release: (code) => held.delete(code),
      consumeLook: () => ({ yawDelta: 0, pitchDelta: 0 }),
      reset: () => held.clear(),
    };
    const { input } = makeInput({ touch });
    touch.moveAxis = { forward: 1, strafe: 0 };
    expect(input.moveAxis.forward).toBe(1);
    touch.press('KeyE');
    expect(input.down(CONFIG.interact.key)).toBe(true);
    touch.release('KeyE');
    expect(input.down(CONFIG.interact.key)).toBe(false);
  });

  it('the key and the stick add up and clamp at full deflection', () => {
    const { input, pad, keyDown } = makePadInput();
    pad.axis(GAMEPAD_AXES.moveY, -1);
    keyDown('KeyW');
    expect(input.moveAxis.forward).toBe(1);
  });

  it('a pause drops the pad stick with the keys', () => {
    const { input, pad } = makePadInput();
    pad.axis(GAMEPAD_AXES.lookX, 1);
    input.poll();
    input.releaseAll();
    expect(input.consumeMouse()).toEqual({ yawDelta: 0, pitchDelta: 0 });
    expect(input.pad.connected).toBe(false);      // the snapshot went with it
  });

  it('the mouse path still works beside a pad', () => {
    const { input, pad } = makePadInput();
    input.locked = true;
    input.onMouseMove({ movementX: 10, movementY: -4 });
    pad.axis(GAMEPAD_AXES.lookX, 1);
    input.poll();
    const look = input.consumeMouse();
    expect(look.yawDelta).toBeCloseTo(10 + CONFIG.gamepad.lookSpeed, 6);
    expect(look.pitchDelta).toBeCloseTo(-4, 6);
  });
});

/* -------------------------------------------------- the pause screen's rows */

describe('Q3: the pause screen lists the pad controls while one is plugged in', () => {
  it('every gamepad row has a line in the one string table', () => {
    expect(GAMEPAD_CONTROL_KEYS.length).toBe(6);
    for (const key of GAMEPAD_CONTROL_KEYS) {
      expect(STRINGS[key], key).toBeTruthy();
      expect(STRINGS[key], key).not.toContain('!');
      expect(key.startsWith('controls.gamepad.'), key).toBe(true);
    }
    // the keyboard map is untouched: still the eight rows it shipped with
    expect(CONTROL_KEYS.length).toBe(8);
    expect(GAMEPAD_CONTROL_KEYS.some((k) => CONTROL_KEYS.includes(k))).toBe(false);
  });

  it('the rows are listed with a pad and left off without one', async () => {
    const { PauseScreen } = await import('../src/ui/PauseScreen.js');
    const { settings } = await import('../src/ui/Settings.js');
    settings.reset();
    const pad = makePad();

    const without = new PauseScreen({ settings, gamepads: noPads });
    without.fillControls();
    expect(env.byId('pause-controls').children).toHaveLength(CONTROL_KEYS.length);

    const withPad = new PauseScreen({ settings, gamepads: pad.provider });
    withPad.fillControls();
    const rows = env.byId('pause-controls').children;
    expect(rows).toHaveLength(CONTROL_KEYS.length + GAMEPAD_CONTROL_KEYS.length);
    expect(rows[CONTROL_KEYS.length].textContent).toBe(STRINGS[GAMEPAD_CONTROL_KEYS[0]]);
    expect(rows[rows.length - 1].textContent).toBe(STRINGS[GAMEPAD_CONTROL_KEYS[GAMEPAD_CONTROL_KEYS.length - 1]]);
    // the keyboard rows are the same ones, in the same order
    expect(withPad.controlKeys()).toEqual(CONTROL_KEYS);
  });
});

/* -------------------------------------------------------- the source rules */

describe('Q3: the wiring a reviewer looks for', () => {
  it('Game.update() polls the pad once a frame, before the paused early return', () => {
    const update = gameSrc.slice(gameSrc.indexOf('update(dt) {'));
    const pollAt = update.indexOf('this.input.poll()');
    const pausedAt = update.indexOf('if (this.hud.paused) return;');
    expect(pollAt).toBeGreaterThan(-1);
    expect(pausedAt).toBeGreaterThan(pollAt);
  });

  it('the button indices live in Gamepad.js, not as literals in Input.js', () => {
    expect(inputSrc).toContain("from './Gamepad.js'");
    expect(inputSrc).not.toMatch(/button\(\s*\d+\s*\)/);
  });

  it('no button or axis index is written in the UI', () => {
    const pauseSrc = readFileSync(root('../src/ui/PauseScreen.js'), 'utf8');
    // the card asks the module whether a pad is plugged in; it never reads a
    // button index and never reaches for the browser's pad list itself
    expect(pauseSrc).not.toContain('GAMEPAD_BUTTONS');
    expect(pauseSrc).not.toContain('GAMEPAD_AXES');
    expect(pauseSrc).toContain("from '../core/Gamepad.js'");
  });
});
