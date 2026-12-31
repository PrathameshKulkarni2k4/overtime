export class Input {
  constructor(target = window) {
    this.keys = new Set();
    this.yawDelta = 0;
    this.pitchDelta = 0;
    this.locked = false;
    this.target = target;

    this.onKeyDown = (e) => {
      if (e.code === 'Tab') e.preventDefault();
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
