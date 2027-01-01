/**
 * The touch layer: a floating stick on the left half of the screen, a look drag
 * on the right half, and the five action buttons.
 *
 * It owns no game state. It produces the same three things the keyboard and the
 * mouse produce, so src/core/Input.js merges them without a special case:
 *
 *   down(code)   a key the player is holding or has latched. Interact is KeyE
 *                held, crouch is KeyC latched (a toggle), torch is KeyF tapped
 *                once (Game reads it with pressed()), email is Tab latched.
 *   moveAxis     the stick as {forward, strafe} in -1..1: up is forward and
 *                right is strafe right, the same axes as W/S and A/D.
 *   look         yaw/pitch deltas with the mouse's sign convention: raw
 *                movementX/movementY, which Player.applyMouse negates once.
 *
 * Multi-touch: the stick finger and the look finger are tracked by pointerId,
 * so a stick and a look drag run at the same time and neither steals the other.
 *
 * Every element is looked up by id in index.html and every word on screen comes
 * from the string table; nothing here writes a sentence.
 */
import { CONFIG } from '../config.js';
import { STRINGS } from './strings.js';

/**
 * The ids the layer binds, in the order index.html declares them. Each button
 * is an icon over a word: the id ending in -label is the span the word goes in,
 * so the icon in the markup is never overwritten by a text write.
 */
export const TOUCH_ELEMENT_IDS = [
  'touch',
  'touch-move',
  'touch-look',
  'touch-stick',
  'touch-knob',
  'touch-run',
  'touch-pause',
  'touch-pause-label',
  'touch-email',
  'touch-email-label',
  'touch-torch',
  'touch-torch-label',
  'touch-crouch',
  'touch-crouch-label',
  'touch-interact',
  'touch-interact-label',
  'touch-rotate',
];

/** The key code each button drives, and the code its pressed look follows. */
const BUTTON_CODES = {
  interact: 'KeyE',
  crouch: 'KeyC',
  torch: 'KeyF',
  email: 'Tab',
};

/** A finite number from the config, or the fallback. */
function number(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** The pointer id of a pointer event, 0 when the event carries none. */
function pointerId(event) {
  return event && Number.isFinite(event.pointerId) ? event.pointerId : 0;
}

export class TouchControls {
  /**
   * @param {{document?: Document, enabled?: boolean}} [options] enabled: show
   *        the layer now; false (the default) leaves the markup's .hidden on it
   */
  constructor(options = {}) {
    const cfg = (CONFIG && CONFIG.touch) || {};
    /** How far the knob travels before it clamps, in CSS pixels. */
    this.radius = number(cfg.stickRadius, 56);
    /** The fraction of the radius that reads as no movement at all. */
    this.deadZone = number(cfg.deadZone, 0.2);
    /** Raw drag distance over the radius that reads as a run. */
    this.sprintRatio = number(cfg.sprintRatio, 1.35);
    /** Multiplier on the look drag, so a thumb can be tuned to the mouse. */
    this.lookScale = number(cfg.lookScale, 1);
    /** How long a tap keeps its key down, in milliseconds. */
    this.tapMs = number(cfg.tapMs, 120);

    const doc = options.document
      || (typeof document !== 'undefined' ? document : null);
    this.document = doc;

    const byId = (id) => {
      if (!doc || typeof doc.getElementById !== 'function') return null;
      return doc.getElementById(id) || null;
    };
    this.el = byId('touch');
    this.moveEl = byId('touch-move');
    this.lookEl = byId('touch-look');
    this.stickEl = byId('touch-stick');
    this.knobEl = byId('touch-knob');
    this.runEl = byId('touch-run');
    this.interactEl = byId('touch-interact');
    this.crouchEl = byId('touch-crouch');
    this.torchEl = byId('touch-torch');
    this.emailEl = byId('touch-email');
    this.pauseEl = byId('touch-pause');
    // The word under each icon. The icon itself is never written to.
    this.interactLabelEl = byId('touch-interact-label');
    this.crouchLabelEl = byId('touch-crouch-label');
    this.torchLabelEl = byId('touch-torch-label');
    this.emailLabelEl = byId('touch-email-label');
    this.pauseLabelEl = byId('touch-pause-label');
    this.rotateEl = byId('touch-rotate');

    /** True while the layer is on screen. Input sets this from isTouch. */
    this.enabled = false;
    /** pointerId -> 'stick' | 'look'. Two fingers, two roles. */
    this.pointers = new Map();
    /** The pointer driving the stick, or null. */
    this.stickId = null;
    this.stickOrigin = { x: 0, y: 0 };
    /** The stick as an axis, -1..1 on both. */
    this.stick = { forward: 0, strafe: 0 };
    /** True while the stick is pushed past the ring. */
    this.sprinting = false;
    /** The pointer driving the look drag, or null. */
    this.lookId = null;
    this.lookLast = { x: 0, y: 0 };
    /** Look deltas waiting for Input.consumeMouse(), raw sign like the mouse. */
    this.yawDelta = 0;
    this.pitchDelta = 0;
    /** Keys held by a finger (interact, and a tap for tapMs). */
    this.held = new Set();
    /** Keys a button latched on or off (crouch, email). */
    this.latched = new Set();
    this.tapTimers = new Map();

    /** Set by Input: the pause button asks the pause screen to open. */
    this.onPause = null;

    /** code -> button element, for the pressed look and aria-pressed. */
    this.buttonFor = new Map([
      [BUTTON_CODES.interact, this.interactEl],
      [BUTTON_CODES.crouch, this.crouchEl],
      [BUTTON_CODES.torch, this.torchEl],
      [BUTTON_CODES.email, this.emailEl],
    ]);

    this.fillText();
    this.sizeStick();
    this.bind();
    this.setEnabled(options.enabled === true);
  }

  /**
   * Size the stick base from CONFIG.touch.stickRadius, so the ring the knob
   * clamps at and the ring on screen are the same ring. The stylesheet carries
   * the same 112 px default for the first paint.
   */
  sizeStick() {
    if (!this.stickEl || !this.stickEl.style) return;
    this.stickEl.style.width = `${this.radius * 2}px`;
    this.stickEl.style.height = `${this.radius * 2}px`;
    this.stickEl.style.marginLeft = `${-this.radius}px`;
    this.stickEl.style.marginTop = `${-this.radius}px`;
  }

  /** Every word on the layer, from the string table. */
  fillText() {
    const set = (el, text) => {
      if (el) el.textContent = text;
    };
    const label = (el, text) => {
      if (el && typeof el.setAttribute === 'function') el.setAttribute('aria-label', text);
    };
    label(this.el, STRINGS['touch.label']);
    label(this.moveEl, STRINGS['touch.move.label']);
    label(this.lookEl, STRINGS['touch.look.label']);
    // A button is an icon over a word. The icon is decoration (aria-hidden in
    // the markup) and carries no text; the word goes in its own span and is
    // also the button's accessible name, so the two can never drift apart.
    const buttons = [
      ['touch.interact', this.interactEl, this.interactLabelEl],
      ['touch.crouch', this.crouchEl, this.crouchLabelEl],
      ['touch.torch', this.torchEl, this.torchLabelEl],
      ['touch.email', this.emailEl, this.emailLabelEl],
      ['touch.pause', this.pauseEl, this.pauseLabelEl],
    ];
    for (const [key, button, word] of buttons) {
      set(word, STRINGS[key]);
      label(button, STRINGS[key]);
    }
    set(this.runEl, STRINGS['touch.run']);
    set(this.rotateEl, STRINGS['touch.rotate']);
  }

  /** Wire the two drag zones and the five buttons. */
  bind() {
    const on = (el, type, fn) => {
      if (el && typeof el.addEventListener === 'function') el.addEventListener(type, fn);
    };

    // The stick zone (left half): down is the origin, drag is the direction,
    // up is a stop.
    on(this.moveEl, 'pointerdown', (event) => this.startStick(event));
    on(this.moveEl, 'pointermove', (event) => this.moveStick(event));
    on(this.moveEl, 'pointerup', (event) => this.endPointer(event));
    on(this.moveEl, 'pointercancel', (event) => this.endPointer(event));

    // The look zone (right half): a drag, measured as a delta.
    on(this.lookEl, 'pointerdown', (event) => this.startLook(event));
    on(this.lookEl, 'pointermove', (event) => this.moveLook(event));
    on(this.lookEl, 'pointerup', (event) => this.endPointer(event));
    on(this.lookEl, 'pointercancel', (event) => this.endPointer(event));

    // A button owns the finger that lands on it. The look zone covers the same
    // half of the screen and sits underneath, so the press is swallowed before
    // it can reach the zone, and the button captures the pointer so a slide
    // off the glass keeps the gesture here instead of handing it to the drag.
    const buttonDown = (el, act, releaseOn, letGo) => {
      on(el, 'pointerdown', (event) => {
        this.swallow(event);
        this.capture(el, pointerId(event));
        act(event);
      });
      if (!letGo) return;
      for (const type of releaseOn) {
        on(el, type, (event) => {
          this.uncapture(el, event);
          letGo(event);
        });
      }
    };

    // Interact: hold, like E. Sliding off or a cancelled touch lets go too, so
    // the key never sticks down under a finger that has left the button.
    buttonDown(this.interactEl, () => this.press(BUTTON_CODES.interact),
      ['pointerup', 'pointercancel', 'pointerleave'],
      () => this.release(BUTTON_CODES.interact));

    // Crouch: toggle, so a thumb can leave the button and the player stays low.
    buttonDown(this.crouchEl, () => this.toggle(BUTTON_CODES.crouch));

    // Torch: one press. Game reads F with pressed(), which needs one frame.
    buttonDown(this.torchEl, () => this.tap(BUTTON_CODES.torch));

    // Email: toggle. The panel shows while Tab is down (Game), and a phone
    // player cannot hold a button and read a five-line email at the same time.
    buttonDown(this.emailEl, () => this.toggle(BUTTON_CODES.email));

    // Pause: the same call the Esc key makes.
    buttonDown(this.pauseEl, () => {
      if (typeof this.onPause === 'function') this.onPause();
    });
  }

  /** Let a button's pointer go, so the next press on it starts clean. */
  uncapture(el, event) {
    const id = pointerId(event);
    if (el && typeof el.releasePointerCapture === 'function') {
      try {
        el.releasePointerCapture(id);
      } catch {
        // a pointer the browser already let go of needs no release
      }
    }
  }

  /* ------------------------------------------------------------- the stick */

  /**
   * A finger down on the left half: this point is the stick's origin. The base
   * is drawn under the finger, so the pad is wherever the player touched.
   */
  startStick(event) {
    if (!event) return;
    if (this.stickId !== null) return; // one finger owns the stick
    if (typeof event.button === 'number' && event.button > 0) return; // right click
    const id = pointerId(event);
    this.stickId = id;
    this.pointers.set(id, 'stick');
    this.stickOrigin = { x: number(event.clientX, 0), y: number(event.clientY, 0) };
    this.placeStick();
    this.capture(this.moveEl, id);
    this.moveStick(event);
    if (typeof event.preventDefault === 'function') event.preventDefault();
  }

  /** A finger moved: direction from the origin, clamped to the ring. */
  moveStick(event) {
    if (!event || this.stickId === null) return;
    if (pointerId(event) !== this.stickId) return;
    const dx = number(event.clientX, 0) - this.stickOrigin.x;
    const dy = number(event.clientY, 0) - this.stickOrigin.y;
    const distance = Math.hypot(dx, dy);
    const ratio = distance / this.radius;
    if (!Number.isFinite(ratio) || ratio <= this.deadZone) {
      this.stick = { forward: 0, strafe: 0 };
      this.sprinting = false;
      this.setKnob(0, 0);
      return;
    }
    const clamped = Math.min(ratio, 1);
    const ux = dx / distance;
    const uy = dy / distance;
    // Up on the screen is forward, right is strafe right - the W/S and A/D axes.
    this.stick = { forward: -uy * clamped, strafe: ux * clamped };
    this.sprinting = ratio >= this.sprintRatio;
    this.setKnob(ux * this.radius * clamped, uy * this.radius * clamped);
    if (this.stickEl) this.stickEl.classList.toggle('is-sprint', this.sprinting);
  }

  /** Draw the stick base under the finger that started it. */
  placeStick() {
    if (this.stickEl) {
      if (this.stickEl.style) {
        this.stickEl.style.left = `${this.stickOrigin.x}px`;
        this.stickEl.style.top = `${this.stickOrigin.y}px`;
      }
      this.stickEl.classList.remove('hidden');
    }
    this.setKnob(0, 0);
  }

  /** Move the knob inside the base. */
  setKnob(x, y) {
    if (this.knobEl && this.knobEl.style) this.knobEl.style.transform = `translate(${x}px, ${y}px)`;
  }

  /* -------------------------------------------------------------- the look */

  /** A finger down on the right half: start measuring a drag from here. */
  startLook(event) {
    if (!event) return;
    if (this.lookId !== null) return; // one finger owns the look
    if (typeof event.button === 'number' && event.button > 0) return;
    const id = pointerId(event);
    this.lookId = id;
    this.pointers.set(id, 'look');
    this.lookLast = { x: number(event.clientX, 0), y: number(event.clientY, 0) };
    this.capture(this.lookEl, id);
    if (typeof event.preventDefault === 'function') event.preventDefault();
  }

  /** A finger moved: the delta goes into the same counters the mouse fills. */
  moveLook(event) {
    if (!event || this.lookId === null) return;
    if (pointerId(event) !== this.lookId) return;
    const x = number(event.clientX, 0);
    const y = number(event.clientY, 0);
    const dx = x - this.lookLast.x;
    const dy = y - this.lookLast.y;
    this.lookLast = { x, y };
    // Raw deltas, the mouse's sign convention: Player.applyMouse negates them
    // into the camera's yaw and pitch, so negating here would invert the drag.
    this.yawDelta += dx * this.lookScale;
    this.pitchDelta += dy * this.lookScale;
  }

  /* ------------------------------------------------------------ pointer end */

  /** A finger lifted or the browser cancelled it: that role is free again. */
  endPointer(event) {
    const id = pointerId(event);
    const role = this.pointers.get(id);
    if (!role) return;
    this.pointers.delete(id);
    if (role === 'stick') {
      this.stickId = null;
      this.stick = { forward: 0, strafe: 0 };
      this.sprinting = false;
      this.setKnob(0, 0);
      if (this.stickEl) {
        this.stickEl.classList.add('hidden');
        this.stickEl.classList.toggle('is-sprint', false);
      }
    } else if (role === 'look') {
      this.lookId = null;
    }
  }

  /** Keep receiving this pointer's moves when it leaves the zone it started in. */
  capture(el, id) {
    if (el && typeof el.setPointerCapture === 'function') {
      try {
        el.setPointerCapture(id);
      } catch {
        // a pointer the browser will not capture still delivers moves inside
        // the zone; the drag just ends at its edge
      }
    }
  }

  /** Stop the browser turning a button press into a click, scroll or select. */
  swallow(event) {
    if (!event) return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    if (typeof event.stopPropagation === 'function') event.stopPropagation();
  }

  /* ---------------------------------------------------------------- the keys */

  /** Hold a key down until release(). */
  press(code) {
    this.held.add(code);
    this.syncButton(code);
  }

  /** Let a key up. */
  release(code) {
    const timer = this.tapTimers.get(code);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.tapTimers.delete(code);
    }
    this.held.delete(code);
    this.syncButton(code);
  }

  /** Press a key for tapMs, so an edge reader (Game.pressed) sees it go down. */
  tap(code) {
    this.press(code);
    const timer = setTimeout(() => {
      this.tapTimers.delete(code);
      this.release(code);
    }, this.tapMs);
    if (timer && typeof timer.unref === 'function') timer.unref();
    this.tapTimers.set(code, timer);
  }

  /** Latch a key on or off. */
  toggle(code) {
    if (this.latched.has(code)) this.latched.delete(code);
    else this.latched.add(code);
    this.syncButton(code);
  }

  /** Paint the button a key belongs to as pressed or not. */
  syncButton(code) {
    const el = this.buttonFor.get(code);
    if (!el) return;
    const down = this.down(code);
    if (el.classList && typeof el.classList.toggle === 'function') el.classList.toggle('is-down', down);
    if (typeof el.setAttribute === 'function') el.setAttribute('aria-pressed', down ? 'true' : 'false');
  }

  /**
   * True while this layer holds the key - held, latched, or mid-tap.
   * @param {string} code a KeyboardEvent code, e.g. 'KeyE'
   */
  down(code) {
    return this.held.has(code) || this.latched.has(code);
  }

  /** The stick as the same axis the keyboard gives Input.moveAxis. */
  get moveAxis() {
    return { forward: this.stick.forward, strafe: this.stick.strafe };
  }

  /**
   * Hand over the look deltas collected since the last call, in the mouse's
   * units and sign, and start counting again.
   * @returns {{yawDelta: number, pitchDelta: number}}
   */
  consumeLook() {
    const out = { yawDelta: this.yawDelta, pitchDelta: this.pitchDelta };
    this.yawDelta = 0;
    this.pitchDelta = 0;
    return out;
  }

  /** Drop every finger, key and timer. Called when the game pauses. */
  reset() {
    for (const timer of this.tapTimers.values()) clearTimeout(timer);
    this.tapTimers.clear();
    this.pointers.clear();
    this.stickId = null;
    this.lookId = null;
    this.stick = { forward: 0, strafe: 0 };
    this.sprinting = false;
    this.yawDelta = 0;
    this.pitchDelta = 0;
    this.held.clear();
    this.latched.clear();
    this.setKnob(0, 0);
    if (this.stickEl) {
      this.stickEl.classList.add('hidden');
      this.stickEl.classList.toggle('is-sprint', false);
    }
    for (const code of this.buttonFor.keys()) this.syncButton(code);
    return this;
  }

  /**
   * Show the layer on a touch device and hide it everywhere else, and tell the
   * DOM which kind of device it is (body[data-touch]), so the pause screen can
   * list the controls this player actually has.
   * @param {boolean} on
   * @returns {boolean} the state now in force
   */
  setEnabled(on) {
    this.enabled = Boolean(on);
    if (this.el) {
      if (this.enabled) this.el.classList.remove('hidden');
      else this.el.classList.add('hidden');
      if (typeof this.el.setAttribute === 'function') {
        this.el.setAttribute('aria-hidden', this.enabled ? 'false' : 'true');
      }
    }
    const body = this.document ? this.document.body : null;
    if (body && body.dataset) body.dataset.touch = this.enabled ? 'on' : 'off';
    if (!this.enabled) this.reset();
    return this.enabled;
  }
}
