import { TouchControls } from '../ui/TouchControls.js';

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
 * One input state, fed by two devices.
 *
 * The keyboard and the mouse write to it directly; the touch layer
 * (src/ui/TouchControls.js) writes through `this.touch`, and every reader -
 * down(), moveAxis, sprinting, crouching, consumeMouse() - merges both. Nothing
 * outside this class has to know which device the player is using.
 */
export class Input {
  /**
   * @param {Window} [target] the window the key and mouse listeners go on
   * @param {{touch?: object|null}} [options] touch: a TouchControls instance to
   *        merge in. Left undefined, one is built on a touch device and none on
   *        a desktop; pass null to force the keyboard-only path.
   */
  constructor(target = window, options = {}) {
    this.keys = new Set();
    this.yawDelta = 0;
    this.pitchDelta = 0;
    this.locked = false;
    this.target = target;

    /** True on a phone or tablet. No pointer lock is asked for when it is. */
    this.isTouch = detectTouch(target);

    this.onKeyDown = (e) => {
      // Tab: the email log during play, the browser's focus traversal inside a
      // dialog. Swallowing it while the pause screen is open left every one of
      // the nine options and the Restart button unreachable (audit A-08).
      if (e.code === 'Tab') {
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
   * The look deltas since the last call: the mouse's and the touch drag's,
   * added together in the same units and the same sign.
   * @returns {{yawDelta: number, pitchDelta: number}}
   */
  consumeMouse() {
    const look = this.touch && typeof this.touch.consumeLook === 'function'
      ? this.touch.consumeLook()
      : { yawDelta: 0, pitchDelta: 0 };
    const out = {
      yawDelta: this.yawDelta + look.yawDelta,
      pitchDelta: this.pitchDelta + look.pitchDelta,
    };
    this.yawDelta = 0;
    this.pitchDelta = 0;
    return out;
  }

  /** True while the key is down, from the keyboard or from the touch layer. */
  down(code) {
    if (this.keys.has(code)) return true;
    return Boolean(this.touch && this.touch.down(code));
  }

  /**
   * The movement axis, -1..1 on both: W/S and A/D plus the stick, clamped so a
   * key and a finger on the same axis cannot add up past full deflection.
   */
  get moveAxis() {
    const keyForward = (this.down('KeyW') ? 1 : 0) - (this.down('KeyS') ? 1 : 0);
    const keyStrafe = (this.down('KeyD') ? 1 : 0) - (this.down('KeyA') ? 1 : 0);
    const stick = this.touch ? this.touch.moveAxis : { forward: 0, strafe: 0 };
    return {
      forward: clamp(keyForward + stick.forward, -1, 1),
      strafe: clamp(keyStrafe + stick.strafe, -1, 1),
    };
  }

  get sprinting() {
    if (this.down('ShiftLeft') || this.down('ShiftRight')) return true;
    return Boolean(this.touch && this.touch.sprinting);
  }

  get crouching() {
    // The touch crouch button latches KeyC, so down() already covers it.
    return this.down('KeyC') || this.down('ControlLeft');
  }

  /** Drop every key and every finger. Called when the game pauses. */
  releaseAll() {
    this.keys.clear();
    this.yawDelta = 0;
    this.pitchDelta = 0;
    if (this.touch && typeof this.touch.reset === 'function') this.touch.reset();
    return this;
  }
}
