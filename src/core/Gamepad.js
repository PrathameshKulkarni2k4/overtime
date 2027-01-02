/**
 * Gamepad support (Q3): one standard-mapping pad, polled once a frame.
 *
 * The pad is a third device beside the keyboard and the touch layer, and it
 * produces the same three things they produce, so src/core/Input.js merges it
 * without a special case:
 *
 *   down(code)   a button standing in for a key. A (button 0) is interact,
 *                B (button 1) is crouch, X (button 2) is torch, Start (button 9)
 *                is pause. The pad's buttons are not bindable - they answer for
 *                whatever code the action is bound to now, the same rule the
 *                touch layer follows (see Input.padDown).
 *   moveAxis     the left stick (axes 0, 1) as {forward, strafe} in -1..1: up
 *                is forward and right is strafe right, the W/S and A/D axes.
 *   look         the right stick (axes 2, 3) as yaw/pitch deltas in the mouse's
 *                units and sign: raw movementX/movementY per frame, which
 *                Player.applyMouse negates once. One frame's worth is folded in
 *                by stepLook() and handed over once by consumeLook(), so a
 *                second reader in the same frame gets nothing.
 *
 * Two things it never does:
 *   - it never throws or writes to the game. No navigator.getGamepads, no pad
 *     plugged in, a provider that throws or returns junk: the state is simply
 *     "not connected" and every reader answers zero, so the desktop and touch
 *     paths are exactly what they were;
 *   - it owns no DOM and no state of its own beyond the snapshot: the gamepads
 *     provider is injected, which is what lets node tests feed it a fake pad.
 *
 * Standard mapping only: a pad that does not report mapping 'standard' (or that
 * reports none at all, like the fake pad in the tests) is read by the same
 * indices, which is what every modern browser normalises to.
 */
import { CONFIG } from '../config.js';

/** The standard-mapping button index for each action the pad drives. */
export const GAMEPAD_BUTTONS = {
  interact: 0, // A / Cross
  crouch: 1, // B / Circle
  torch: 2, // X / Square
  pause: 9, // Start
};

/** The standard-mapping axis index of each stick. */
export const GAMEPAD_AXES = {
  moveX: 0,
  moveY: 1,
  lookX: 2,
  lookY: 3,
};

/**
 * The actions a pad button stands in for in Input.down(code), in the order
 * they are listed. Pause is not one of them: like Esc, it is not a code the
 * game reads, it is the pause screen's own toggle (Input.onPause).
 */
export const GAMEPAD_ACTIONS = ['interact', 'crouch', 'torch'];

/** A finite number from the config, or the fallback. */
function number(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Ask the browser for the pads, and never let the answer break a frame: no
 * navigator, no getGamepads, a provider that throws - all of it reads as "no
 * pad plugged in".
 * @param {Function} provider () => array-like of pads
 * @returns {Array} the pads, possibly empty
 */
export function readGamepads(provider) {
  if (typeof provider !== 'function') return [];
  let list;
  try {
    list = provider();
  } catch {
    return [];
  }
  if (!list || typeof list.length !== 'number') return [];
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    const pad = list[i];
    if (pad) out.push(pad);
  }
  return out;
}

/**
 * The provider a real browser answers with: navigator.getGamepads(). Where
 * there is none (a node test, an old browser) it answers with no pads at all.
 * @returns {Array}
 */
export function browserGamepads() {
  if (typeof navigator === 'undefined' || !navigator) return [];
  if (typeof navigator.getGamepads !== 'function') return [];
  return navigator.getGamepads() || [];
}

/** True when a pad object is a pad the game can read. */
export function isUsablePad(pad) {
  if (!pad || typeof pad !== 'object') return false;
  if (pad.connected === false) return false;
  const buttons = pad.buttons;
  const axes = pad.axes;
  return Boolean((buttons && typeof buttons.length === 'number')
    || (axes && typeof axes.length === 'number'));
}

/**
 * True when a gamepad is plugged in right now. Asked by the pause screen to
 * decide whether to list the pad's controls, so it takes the provider rather
 * than an Input: the card has to be right even while the night is paused.
 * @param {Function} [provider] () => array-like of pads; the browser's by default
 * @returns {boolean}
 */
export function gamepadConnected(provider = browserGamepads) {
  return readGamepads(provider).some(isUsablePad);
}

/** The 0..1 press of one button entry: a {pressed, value} object or a number. */
function buttonValue(entry) {
  if (typeof entry === 'number') return Number.isFinite(entry) ? entry : 0;
  if (!entry || typeof entry !== 'object') return 0;
  if (entry.pressed) return 1;
  const value = Number(entry.value);
  return Number.isFinite(value) ? value : 0;
}

/** A finite axis value, or 0. */
function axisValue(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * One standard-mapping pad, read on demand.
 *
 * Nothing here polls on its own: poll() takes a snapshot from the provider and
 * the readers answer from that snapshot, so a frame can read the pad a dozen
 * times and the pad is only asked once.
 */
export class Gamepad {
  /**
   * @param {{gamepads?: Function, deadZone?: number, lookSpeed?: number}} [options]
   *        gamepads: () => array-like of pads. Injected by the tests and by
   *        Input; the browser's navigator.getGamepads() by default.
   *        deadZone: the fraction of the stick that reads as nothing.
   *        lookSpeed: mouse pixels per frame at full right-stick deflection.
   */
  constructor(options = {}) {
    const cfg = (CONFIG && CONFIG.gamepad) || {};
    this.provider = typeof options.gamepads === 'function'
      ? options.gamepads
      : browserGamepads;
    /** The fraction of the stick that reads as no input at all. */
    this.deadZone = Math.min(0.95, Math.max(0, number(
      options.deadZone !== undefined ? options.deadZone : cfg.deadZone,
      0.2,
    )));
    /** Mouse pixels per frame at full right-stick deflection. */
    this.lookSpeed = Math.max(0, number(
      options.lookSpeed !== undefined ? options.lookSpeed : cfg.lookSpeed,
      22,
    ));

    /** The snapshot poll() took: the pad's id, its buttons and its axes. */
    this.state = { connected: false, id: null, buttons: [], axes: [] };
    /** Look deltas waiting for Input.consumeMouse(), raw sign like the mouse. */
    this.yawDelta = 0;
    this.pitchDelta = 0;
  }

  /**
   * Take a fresh snapshot from the provider. A pad that is unplugged, absent,
   * disconnected or unreadable leaves the snapshot "not connected" - never an
   * error and never a stale stick.
   * @returns {{connected: boolean, id: string|null, buttons: boolean[], axes: number[]}}
   */
  poll() {
    const pad = readGamepads(this.provider).find(isUsablePad) || null;
    if (!pad) {
      this.state = { connected: false, id: null, buttons: [], axes: [] };
      return this.state;
    }
    const buttons = [];
    if (pad.buttons && typeof pad.buttons.length === 'number') {
      for (let i = 0; i < pad.buttons.length; i += 1) {
        buttons.push(buttonValue(pad.buttons[i]) > 0.5);
      }
    }
    const axes = [];
    if (pad.axes && typeof pad.axes.length === 'number') {
      for (let i = 0; i < pad.axes.length; i += 1) axes.push(axisValue(pad.axes[i]));
    }
    this.state = {
      connected: true,
      id: typeof pad.id === 'string' ? pad.id : null,
      buttons,
      axes,
    };
    return this.state;
  }

  /** True when the last snapshot found a pad. */
  get connected() {
    return this.state.connected;
  }

  /** The id the pad reported, or null. */
  get id() {
    return this.state.id;
  }

  /**
   * True while a button is held, from the last snapshot.
   * @param {number} index the standard-mapping button index
   * @returns {boolean}
   */
  button(index) {
    return Boolean(this.state.buttons[index]);
  }

  /**
   * The radial dead zone: inside it the stick reads as centred, past it the
   * remaining travel is rescaled so full deflection is exactly 1 on the rim.
   * @param {number} x
   * @param {number} y
   * @returns {{x: number, y: number}}
   */
  applyDeadzone(x, y) {
    const dz = this.deadZone;
    const mag = Math.hypot(x, y);
    if (!Number.isFinite(mag) || mag <= dz) return { x: 0, y: 0 };
    const scaled = Math.min(1, (mag - dz) / (1 - dz));
    return { x: (x / mag) * scaled, y: (y / mag) * scaled };
  }

  /**
   * The left stick as the axis the keyboard and the touch stick give Input:
   * up is forward, right is strafe right.
   * @returns {{forward: number, strafe: number}}
   */
  get moveAxis() {
    if (!this.state.connected) return { forward: 0, strafe: 0 };
    const stick = this.applyDeadzone(
      this.state.axes[GAMEPAD_AXES.moveX] || 0,
      this.state.axes[GAMEPAD_AXES.moveY] || 0,
    );
    // -0 is not 0: a stick at rest reads as a plain zero on both axes.
    return { forward: stick.y ? -stick.y : 0, strafe: stick.x };
  }

  /**
   * One frame's worth of right-stick look, in the mouse's units and sign: the
   * same sign as movementX/movementY, which Player.applyMouse negates once.
   * @returns {{yawDelta: number, pitchDelta: number}}
   */
  get lookAxis() {
    if (!this.state.connected) return { yawDelta: 0, pitchDelta: 0 };
    const stick = this.applyDeadzone(
      this.state.axes[GAMEPAD_AXES.lookX] || 0,
      this.state.axes[GAMEPAD_AXES.lookY] || 0,
    );
    return {
      yawDelta: stick.x * this.lookSpeed,
      pitchDelta: stick.y * this.lookSpeed,
    };
  }

  /**
   * Fold this frame's look into the pending delta. Called once a frame by
   * Input.poll(); a frame that is not stepped adds nothing.
   * @returns {{yawDelta: number, pitchDelta: number}} what this frame added
   */
  stepLook() {
    const look = this.lookAxis;
    this.yawDelta += look.yawDelta;
    this.pitchDelta += look.pitchDelta;
    return look;
  }

  /**
   * Hand over the look collected since the last call, and start again: a
   * second reader in the same frame gets nothing.
   * @returns {{yawDelta: number, pitchDelta: number}}
   */
  consumeLook() {
    const out = { yawDelta: this.yawDelta, pitchDelta: this.pitchDelta };
    this.yawDelta = 0;
    this.pitchDelta = 0;
    return out;
  }

  /** Drop the snapshot and every pending look. Called when the game pauses. */
  reset() {
    this.state = { connected: false, id: null, buttons: [], axes: [] };
    this.yawDelta = 0;
    this.pitchDelta = 0;
    return this;
  }
}
