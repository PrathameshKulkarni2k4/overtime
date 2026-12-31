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

export class Input {
  constructor(target = window) {
    this.keys = new Set();
    this.yawDelta = 0;
    this.pitchDelta = 0;
    this.locked = false;
    this.target = target;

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
  }

  requestLock(canvas) {
    if (canvas.requestPointerLock) canvas.requestPointerLock();
  }

  consumeMouse() {
    const out = { yawDelta: this.yawDelta, pitchDelta: this.pitchDelta };
    this.yawDelta = 0;
    this.pitchDelta = 0;
    return out;
  }

  down(code) {
    return this.keys.has(code);
  }

  get moveAxis() {
    const forward = (this.down('KeyW') ? 1 : 0) - (this.down('KeyS') ? 1 : 0);
    const strafe = (this.down('KeyD') ? 1 : 0) - (this.down('KeyA') ? 1 : 0);
    return { forward, strafe };
  }

  get sprinting() {
    return this.down('ShiftLeft') || this.down('ShiftRight');
  }

  get crouching() {
    return this.down('KeyC') || this.down('ControlLeft');
  }
}
