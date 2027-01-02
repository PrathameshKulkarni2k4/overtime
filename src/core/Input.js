import { TouchControls } from '../ui/TouchControls.js';
import { bindings as defaultBindings, ALSO_CODES, BINDING_SPEC } from '../ui/Bindings.js';
import { Gamepad, GAMEPAD_BUTTONS, GAMEPAD_ACTIONS } from './Gamepad.js';

/**
 * The overlays that own the keyboard while they are on screen. Tab is the
 * game's email-log key only while none of them is up: inside a dialog the
 * browser's own focus traversal has to run, or the pause screen cannot be
 * reached with the keyboard at all (audit A-08).
 */
export const DIALOG_IDS = ['pause', 'ending', 'caught', 'overlay'];

/**
 * True while one of the dialog overlays is on screen (the title, the pause
 * screen, the ending or the caught sheet).
 * @param {Document} [doc]
 * @returns {boolean}
 */
export function dialogOpen(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || typeof doc.getElementById !== 'function') return false;
  for (const id of DIALOG_IDS) {
    const el = doc.getElementById(id);
    if (!el) continue;
    const hidden = el.classList && typeof el.classList.contains === 'function'
      ? el.classList.contains('hidden')
      : false;
    if (!hidden) return true;
  }
  return false;
}

/**
 * True on a phone or a tablet: the main pointer is a finger, or the screen
 * reports that it takes touches at all. A touchscreen laptop with a mouse and a
 * trackpad answers false on the first test and has no ontouchstart on the
 * second only when it has no touch screen, so a hybrid keeps the mouse path.
 * @param {Window} [win]
 * @returns {boolean}
 */
export function detectTouch(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return false;
  if (typeof win.matchMedia === 'function') {
    try {
      if (win.matchMedia('(pointer: coarse)').matches) return true;
    } catch {
      // a window whose matchMedia throws is not a reason to lose the keyboard
    }
  }
  return 'ontouchstart' in win;
}

/** Clamp a number to a range. */
function clamp(value, lo, hi) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(hi, Math.max(lo, n));
}

/**
 * One input state, fed by three devices.
 *
 * The keyboard and the mouse write to it directly; the touch layer
 * (src/ui/TouchControls.js) writes through `this.touch` and the gamepad
 * (src/core/Gamepad.js) through `this.pad`, and every reader - down(),
 * moveAxis, sprinting, crouching, consumeMouse() - merges all three. Nothing
 * outside this class has to know which device the player is using.
 *
 * The keyboard reads the codes in the binding table (src/ui/Bindings.js), never
 * a literal: moveAxis, sprinting and crouching ask the table which code runs
 * them, so a rebind made in the pause screen takes effect on the next frame.
 * The touch layer is untouched - it still latches the codes it always did, and
 * down() answers for those too (see aliasesFor() in Bindings.js).
 */
export class Input {
  /**
   * @param {Window} [target] the window the key and mouse listeners go on
   * @param {{touch?: object|null, bindings?: object}} [options] touch: a
   *        TouchControls instance to merge in. Left undefined, one is built on a
   *        touch device and none on a desktop; pass null to force the
   *        keyboard-only path. bindings: the key-binding store; the game's own
   *        by default.
   */
  constructor(target = window, options = {}) {
    this.keys = new Set();
    this.yawDelta = 0;
    this.pitchDelta = 0;
    this.locked = false;
    this.target = target;
    /** The binding table this input reads its key codes from. */
    this.bindings = options.bindings || defaultBindings;

    /** True on a phone or tablet. No pointer lock is asked for when it is. */
    this.isTouch = detectTouch(target);

    this.onKeyDown = (e) => {
      // The email log's key: held during play, the browser's focus traversal
      // inside a dialog. Swallowing it while the pause screen is open left
      // every one of the nine options and the Restart button unreachable
      // (audit A-08). Which key that is comes from the binding table - Tab
      // until the player binds another.
      if (e.code === this.bindings.get('email')) {
        if (dialogOpen()) return;
        e.preventDefault();
      }
      if (e.repeat) return;
      this.keys.add(e.code);
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onMouseMove = (e) => {
      if (!this.locked) return;
      // Raw deltas: Player.applyMouse negates them into the camera's yaw and
      // pitch, so negating here too would invert the mouse on both axes.
      this.yawDelta += e.movementX;
      this.pitchDelta += e.movementY;
    };
    this.onLockChange = () => {
      this.locked = document.pointerLockElement !== null;
      if (!this.locked) this.keys.clear();
    };

    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onLockChange);

    /**
     * The touch layer: the stick, the look drag and the buttons. Built only on
     * a touch device, so a desktop night is exactly the keyboard and the mouse.
     */
    this.touch = options.touch !== undefined
      ? options.touch
      : (this.isTouch ? this.createTouch() : null);

    /**
     * The gamepad (Q3): one standard-mapping pad, polled once a frame by
     * poll(). Passed in by the tests, built here in the game; with no
     * navigator.getGamepads it simply never reports a pad and every reader
     * below answers exactly as it did without one.
     */
    this.pad = options.pad !== undefined ? options.pad : new Gamepad();
    /** True while the Start button was down on the previous poll: the edge is
     *  what asks for the pause, the way one press of Esc does. */
    this.startHeld = false;

    /** Set by Game: the pause button on the touch layer asks the same question
     *  the Esc key does. */
    this.onPause = null;
    if (this.touch) {
      this.touch.setEnabled(this.isTouch);
      this.touch.onPause = () => {
        if (typeof this.onPause === 'function') this.onPause();
      };
    }
  }

  /**
   * One frame of gamepad, called once per Game.update(): take a fresh snapshot
   * of the pad, fold this frame's right-stick look into the pending delta, and
   * turn a press of Start into the same pause the Esc key asks for (the pause
   * screen still decides whether it may pause - the title, the caught sheet and
   * the ending block it, as they do for Esc).
   *
   * Called even while the night is paused: a press of Start has to close the
   * pause screen again, and Game.update() returns early once it is up.
   */
  poll() {
    if (!this.pad) return;
    this.pad.poll();
    if (this.padBlocked()) {
      // A dialog owns the screen, or there is no pad: nothing is driven, and no
      // look is saved up to jump the view when the dialog closes.
      this.pad.consumeLook();
    } else {
      this.pad.stepLook();
    }
    const start = this.pad.connected && this.pad.button(GAMEPAD_BUTTONS.pause);
    if (start && !this.startHeld && typeof this.onPause === 'function') this.onPause();
    this.startHeld = Boolean(start);
  }

  /**
   * True when the pad may drive the game: a pad is plugged in and no dialog
   * overlay is on screen. The keyboard's own rule (dialogOpen) is the same one.
   * @returns {boolean}
   */
  padBlocked() {
    if (!this.pad || !this.pad.connected) return true;
    return dialogOpen();
  }

  /**
   * True when a gamepad button stands in for this key code.
   *
   * The pad's buttons are not bindable: A is always interact, B crouch, X
   * torch, and each answers for the code its action is bound to now as well as
   * the legacy code another module still names literally (Game reads
   * CONFIG.interact.key, Input reads the bound crouch code) - the same rule
   * touchAliasesFor() follows for the touch layer.
   * @param {string} code a KeyboardEvent code
   * @returns {boolean}
   */
  padDown(code) {
    if (!this.pad) return false;
    this.pad.poll();   // a fresh snapshot, without stepping the look
    if (!this.pad.connected) return false;
    if (dialogOpen()) return false;
    for (const action of GAMEPAD_ACTIONS) {
      if (!this.pad.button(GAMEPAD_BUTTONS[action])) continue;
      const bound = this.bindings.get(action);
      const legacy = BINDING_SPEC[action] && BINDING_SPEC[action].legacy;
      if (code === bound || (legacy && code === legacy)) return true;
    }
    return false;
  }

  /** The left stick as an axis, zeroed when there is no pad or a dialog is up. */
  padAxis() {
    if (!this.pad) return { forward: 0, strafe: 0 };
    this.pad.poll();
    if (!this.pad.connected) return { forward: 0, strafe: 0 };
    if (dialogOpen()) return { forward: 0, strafe: 0 };
    return this.pad.moveAxis;
  }

  /**
   * Build the touch layer. Only called on a touch device, so the keyboard path
   * never constructs the touch markup's state.
   */
  createTouch() {
    return new TouchControls({ enabled: this.isTouch });
  }

  /**
   * Ask for the pointer lock - never on a touch device. A phone has no mouse to
   * capture, and a lock the player cannot release would take the whole screen.
   * @param {HTMLElement} canvas
   * @returns {boolean} true when the lock was asked for
   */
  requestLock(canvas) {
    if (this.isTouch) return false;
    if (canvas && canvas.requestPointerLock) {
      canvas.requestPointerLock();
      return true;
    }
    return false;
  }

  /**
   * The look deltas since the last call: the mouse's, the touch drag's and the
   * right stick's, added together in the same units and the same sign. The
   * pad's share is handed over once: a second call in the same frame gets none.
   * @returns {{yawDelta: number, pitchDelta: number}}
   */
  consumeMouse() {
    const look = this.touch && typeof this.touch.consumeLook === 'function'
      ? this.touch.consumeLook()
      : { yawDelta: 0, pitchDelta: 0 };
    // A dialog on screen turns the pad off, and its pending look is dropped
    // rather than saved up to jump the view when the dialog closes.
    const pad = this.pad ? this.pad.consumeLook() : { yawDelta: 0, pitchDelta: 0 };
    const blocked = this.padBlocked();
    const out = {
      yawDelta: this.yawDelta + look.yawDelta + (blocked ? 0 : pad.yawDelta),
      pitchDelta: this.pitchDelta + look.pitchDelta + (blocked ? 0 : pad.pitchDelta),
    };
    this.yawDelta = 0;
    this.pitchDelta = 0;
    return out;
  }

  /**
   * True while the key is down, from the keyboard, the touch layer or the pad.
   */
  down(code) {
    // The binding table turns a code into the codes that count for it on the
    // keyboard - the bound code itself, or the code an action is bound to when
    // another module still names the old literal (Input.down('Tab') in
    // Game.js) - and separately into the codes the touch layer may be holding
    // for the same action, since the touch layer is not bindable.
    for (const alias of this.bindings.aliasesFor(code)) {
      if (this.keys.has(alias)) return true;
    }
    if (this.touch) {
      for (const alias of this.bindings.touchAliasesFor(code)) {
        if (this.touch.down(alias)) return true;
      }
    }
    // The pad (Q3) answers for the same actions, by the same rule.
    return this.padDown(code);
  }

  /**
   * The movement axis, -1..1 on both: the bound forward/back and left/right
   * keys plus the stick and the pad's left stick, clamped so a key, a finger
   * and a stick on the same axis cannot add up past full deflection.
   */
  get moveAxis() {
    const forward = this.bindings.get('forward');
    const back = this.bindings.get('back');
    const left = this.bindings.get('left');
    const right = this.bindings.get('right');
    const keyForward = (this.down(forward) ? 1 : 0) - (this.down(back) ? 1 : 0);
    const keyStrafe = (this.down(right) ? 1 : 0) - (this.down(left) ? 1 : 0);
    const stick = this.touch ? this.touch.moveAxis : { forward: 0, strafe: 0 };
    const pad = this.padAxis();
    return {
      forward: clamp(keyForward + stick.forward + pad.forward, -1, 1),
      strafe: clamp(keyStrafe + stick.strafe + pad.strafe, -1, 1),
    };
  }

  get sprinting() {
    if (this.down(this.bindings.get('sprint'))) return true;
    // Both shifts are the same key, and the right one has always run too: it
    // counts while sprint is still on the default code the keyboard shipped
    // with (ALSO_CODES in Bindings.js).
    if (this.bindings.isDefault('sprint') && this.alsoDown('sprint')) return true;
    return Boolean(this.touch && this.touch.sprinting);
  }

  get crouching() {
    // The touch crouch button latches KeyC, so down() already covers it.
    if (this.down(this.bindings.get('crouch'))) return true;
    return this.bindings.isDefault('crouch') && this.alsoDown('crouch');
  }

  /** True while one of the codes the browser reports for the same key is down. */
  alsoDown(action) {
    const extras = ALSO_CODES[action] ?? [];
    return extras.some((code) => this.down(code));
  }

  /** Drop every key, every finger and every pending stick. Called when the game pauses. */
  releaseAll() {
    this.keys.clear();
    this.yawDelta = 0;
    this.pitchDelta = 0;
    if (this.touch && typeof this.touch.reset === 'function') this.touch.reset();
    if (this.pad && typeof this.pad.reset === 'function') this.pad.reset();
    return this;
  }
}
