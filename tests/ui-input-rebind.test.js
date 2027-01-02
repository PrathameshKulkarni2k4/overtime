/**
 * Q2: Input reads the bound codes, not the config literals, so a rebind made in
 * the controls panel takes effect on the next frame. The touch layer keeps
 * latching the codes it always did, and Game.js still asks Input.down('Tab')
 * for the email log - both are answered through the binding table.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CONFIG } from '../src/config.js';
import { Input } from '../src/core/Input.js';
import { bindings as gameBindings, createBindings } from '../src/ui/Bindings.js';

const CONFIG_KEYS = {
  interact: CONFIG.interact.key,
  hiding: CONFIG.hiding.key,
  torch: CONFIG.torch.key,
};

let savedDocument;

beforeEach(() => {
  savedDocument = globalThis.document;
  globalThis.document = {
    getElementById: () => null,
    addEventListener: () => {},
    pointerLockElement: null,
    body: null,
  };
});

afterEach(() => {
  globalThis.document = savedDocument;
  CONFIG.interact.key = CONFIG_KEYS.interact;
  CONFIG.hiding.key = CONFIG_KEYS.hiding;
  CONFIG.torch.key = CONFIG_KEYS.torch;
  for (const action of ['forward', 'back', 'left', 'right', 'sprint', 'crouch', 'interact', 'torch', 'email', 'pause']) {
    gameBindings.reset();
  }
});

/** A window with no touch, so the keyboard path is the only one. */
function makeWindow() {
  const handlers = {};
  return {
    handlers,
    addEventListener(type, fn) { (handlers[type] ??= []).push(fn); },
  };
}

/** A touch layer that latches codes, as TouchControls does. */
function makeTouch(latched = []) {
  const held = new Set(latched);
  return {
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
}

/** An Input over a throwaway binding store, with a keydown helper. */
function makeInput({ touch = null, apply = null, storage = null } = {}) {
  const bindings = createBindings({ storage, apply });
  const input = new Input(makeWindow(), { touch, bindings });
  const down = (code) => input.onKeyDown({ code, key: code, repeat: false, preventDefault() {} });
  const up = (code) => input.onKeyUp({ code, key: code });
  return { input, bindings, down, up };
}

/* ------------------------------------------------------------- the defaults */

describe('with nothing rebound the keyboard is the one that shipped', () => {
  it('moves on W A S D', () => {
    const { input, down, up } = makeInput();
    expect(input.moveAxis).toEqual({ forward: 0, strafe: 0 });
    down('KeyW');
    expect(input.moveAxis).toEqual({ forward: 1, strafe: 0 });
    up('KeyW');
    down('KeyS');
    expect(input.moveAxis).toEqual({ forward: -1, strafe: 0 });
    up('KeyS');
    down('KeyD');
    expect(input.moveAxis).toEqual({ forward: 0, strafe: 1 });
    up('KeyD');
    down('KeyA');
    expect(input.moveAxis).toEqual({ forward: 0, strafe: -1 });
  });

  it('runs on either shift and crouches on C or left Ctrl', () => {
    const { input, down, up } = makeInput();
    down('ShiftLeft');
    expect(input.sprinting).toBe(true);
    up('ShiftLeft');
    down('ShiftRight');
    expect(input.sprinting).toBe(true);
    up('ShiftRight');
    expect(input.sprinting).toBe(false);

    down('KeyC');
    expect(input.crouching).toBe(true);
    up('KeyC');
    down('ControlLeft');
    expect(input.crouching).toBe(true);
  });

  it('swallows Tab during play, as the email log', () => {
    const { input, down } = makeInput();
    const event = { code: 'Tab', key: 'Tab', repeat: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    input.onKeyDown(event);
    expect(event.defaultPrevented).toBe(true);
    expect(input.down('Tab')).toBe(true);
  });
});

/* --------------------------------------------------------------- the rebind */

describe('a rebind reaches the keyboard at once, on the same Input', () => {
  it('moves on the bound key and not on the old one', () => {
    const { input, bindings, down, up } = makeInput();
    bindings.set('forward', 'ArrowUp');
    down('KeyW');
    expect(input.moveAxis.forward).toBe(0);
    up('KeyW');
    down('ArrowUp');
    expect(input.moveAxis.forward).toBe(1);
  });

  it('binds each of the four movement keys on its own', () => {
    const { input, bindings, down, up } = makeInput();
    bindings.set('back', 'KeyK');
    bindings.set('left', 'KeyH');
    bindings.set('right', 'KeyL');
    down('KeyK');
    expect(input.moveAxis).toEqual({ forward: -1, strafe: 0 });
    up('KeyK');
    down('KeyH');
    expect(input.moveAxis).toEqual({ forward: 0, strafe: -1 });
    up('KeyH');
    down('KeyL');
    expect(input.moveAxis).toEqual({ forward: 0, strafe: 1 });
    up('KeyL');
    // the keys they were on do nothing now
    down('KeyS');
    down('KeyA');
    down('KeyD');
    expect(input.moveAxis).toEqual({ forward: 0, strafe: 0 });
  });

  it('sprints on the bound key, and neither shift runs any more', () => {
    const { input, bindings, down, up } = makeInput();
    bindings.set('sprint', 'KeyR');
    down('ShiftLeft');
    expect(input.sprinting).toBe(false);
    up('ShiftLeft');
    down('ShiftRight');
    expect(input.sprinting).toBe(false);
    up('ShiftRight');
    down('KeyR');
    expect(input.sprinting).toBe(true);
  });

  it('crouches on the bound key, and C and left Ctrl stop crouching', () => {
    const { input, bindings, down, up } = makeInput();
    bindings.set('crouch', 'KeyX');
    down('KeyC');
    expect(input.crouching).toBe(false);
    up('KeyC');
    down('ControlLeft');
    expect(input.crouching).toBe(false);
    up('ControlLeft');
    down('KeyX');
    expect(input.crouching).toBe(true);
  });

  it('swaps: binding forward to D leaves strafe right on W', () => {
    const { input, bindings, down, up } = makeInput();
    bindings.set('forward', 'KeyD');
    down('KeyD');
    expect(input.moveAxis.forward).toBe(1);
    up('KeyD');
    down('KeyW');
    expect(input.moveAxis.strafe).toBe(1);
  });

  it('goes back to the defaults on reset', () => {
    const { input, bindings, down, up } = makeInput();
    bindings.set('forward', 'ArrowUp');
    bindings.reset();
    down('ArrowUp');
    expect(input.moveAxis.forward).toBe(0);
    up('ArrowUp');
    down('KeyW');
    expect(input.moveAxis.forward).toBe(1);
  });
});

/* ---------------------------------------------------------------- the email */

describe('the email log: Game.js still asks for Tab, and the binding answers', () => {
  it('the bound key opens the log and is swallowed during play', () => {
    const { input, bindings } = makeInput();
    bindings.set('email', 'KeyT');
    const bound = { code: 'KeyT', key: 't', repeat: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    input.onKeyDown(bound);
    expect(bound.defaultPrevented).toBe(true);
    // Game.js reads Input.down('Tab') and has not been touched: it is answered
    // with the key the email log is on now.
    expect(input.down('Tab')).toBe(true);
    expect(input.down('KeyT')).toBe(true);
  });

  it('Tab itself is no longer swallowed once the log has moved off it', () => {
    const { input, bindings } = makeInput();
    bindings.set('email', 'KeyT');
    const tab = { code: 'Tab', key: 'Tab', repeat: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    input.onKeyDown(tab);
    expect(tab.defaultPrevented).toBe(false);
    expect(input.down('Tab')).toBe(false);
  });

  it('inside a dialog the bound key is left to the browser, as Tab was (A-08)', () => {
    const { input, bindings } = makeInput();
    bindings.set('email', 'KeyT');
    globalThis.document.getElementById = (id) => (id === 'pause' ? { classList: { contains: () => false } } : null);
    const bound = { code: 'KeyT', key: 't', repeat: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    input.onKeyDown(bound);
    expect(bound.defaultPrevented).toBe(false);
    expect(input.down('KeyT')).toBe(false);
  });
});

/* ------------------------------------------------- the CONFIG write-through */

describe('interact and torch reach Game through CONFIG, with no line of Game.js changed', () => {
  it('writes the bound key into CONFIG, which Game reads live every frame', () => {
    const { input, bindings, down, up } = makeInput({ apply: (map) => {
      CONFIG.interact.key = map.get('interact');
      CONFIG.hiding.key = map.get('interact');
      CONFIG.torch.key = map.get('torch');
    } });
    bindings.set('interact', 'KeyG');
    bindings.set('torch', 'KeyH');
    expect(CONFIG.interact.key).toBe('KeyG');
    expect(CONFIG.hiding.key).toBe('KeyG');
    expect(CONFIG.torch.key).toBe('KeyH');
    // what Game.pressed(CONFIG.torch.key) would see
    down('KeyH');
    expect(input.down(CONFIG.torch.key)).toBe(true);
    // and what Game.pressed(CONFIG.hiding.key) would see
    down('KeyG');
    expect(input.down(CONFIG.hiding.key)).toBe(true);
    // the keys they were on are dead on the keyboard
    up('KeyH');
    up('KeyG');
    down('KeyF');
    down('KeyE');
    expect(input.down(CONFIG.torch.key)).toBe(false);
    expect(input.down(CONFIG.hiding.key)).toBe(false);
  });

  it('leaves the torch swap key alone: it is not one of the ten actions', () => {
    const { bindings } = makeInput({ apply: (map) => { CONFIG.torch.key = map.get('torch'); } });
    bindings.set('torch', 'KeyH');
    expect(CONFIG.torch.swapKey).toBe('KeyR');
  });
});

/* ------------------------------------------------------------ the touch layer */

describe('the touch layer is unaffected', () => {
  it('a latched interact still counts after interact is rebound', () => {
    const touch = makeTouch();
    const { input, bindings } = makeInput({ touch });
    bindings.set('interact', 'KeyG');
    expect(input.down(CONFIG.interact.key)).toBe(false);
    touch.press('KeyE'); // the interact button latches the code it always did
    expect(input.down(bindings.get('interact'))).toBe(true);
  });

  it('a latched crouch still crouches after crouch is rebound', () => {
    const touch = makeTouch(['KeyC']);
    const { input, bindings } = makeInput({ touch });
    bindings.set('crouch', 'KeyX');
    expect(input.crouching).toBe(true);
    touch.release('KeyC');
    expect(input.crouching).toBe(false);
  });

  it('a latched Tab still opens the email log after the log is rebound', () => {
    const touch = makeTouch(['Tab']);
    const { input, bindings } = makeInput({ touch });
    bindings.set('email', 'KeyT');
    expect(input.down('Tab')).toBe(true);
  });

  it('the stick still adds to the bound keys and clamps at full deflection', () => {
    const touch = makeTouch();
    touch.moveAxis = { forward: 1, strafe: 0 };
    const { input, bindings, down } = makeInput({ touch });
    bindings.set('forward', 'ArrowUp');
    down('ArrowUp');
    expect(input.moveAxis).toEqual({ forward: 1, strafe: 0 });
  });

  it('the touch pause button still asks the same question the pause key does', () => {
    const touch = makeTouch();
    const { input } = makeInput({ touch });
    let asked = 0;
    input.onPause = () => { asked += 1; };
    touch.onPause();
    expect(asked).toBe(1);
  });

  it('releaseAll drops the keyboard and the fingers together', () => {
    const touch = makeTouch(['KeyE']);
    const { input, down } = makeInput({ touch });
    down('KeyW');
    input.releaseAll();
    expect(input.moveAxis).toEqual({ forward: 0, strafe: 0 });
    expect(input.down('KeyE')).toBe(false);
  });
});

/* ------------------------------------------------------------- the singleton */

describe('the Input the game builds reads the game\'s own binding store', () => {
  it('takes the singleton when no store is handed in', () => {
    const input = new Input(makeWindow(), { touch: null });
    expect(input.bindings).toBe(gameBindings);
    gameBindings.set('forward', 'ArrowUp');
    input.onKeyDown({ code: 'ArrowUp', key: 'ArrowUp', repeat: false, preventDefault() {} });
    expect(input.moveAxis.forward).toBe(1);
  });
});
