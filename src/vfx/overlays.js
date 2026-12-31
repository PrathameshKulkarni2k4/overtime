/**
 * The two screen effects: the caught cut and the respawn fade.
 *
 * Both are a single value 0..1 that the UI worker's DOM overlay reads — this
 * module draws nothing for them. The value lives on `effects.overlay`, is
 * updated by `effects.update(dt, state)`, and is 0 while the effects layer is
 * disabled.
 */

/** The caught cut's three phases, in order. */
const PHASE = { IDLE: 'idle', IN: 'in', HOLD: 'hold', OUT: 'out' };

export class Overlays {
  /**
   * @param {object} cfg the resolved vfx table
   */
  constructor(cfg) {
    this.cfg = cfg;
    this.caughtCut = 0;
    this.respawnFade = 0;
    this.caught = { phase: PHASE.IDLE, t: 0 };
    this.respawn = 0;
  }

  /** The Manager has the player: fade to black, hold, then come back. */
  triggerCaught() {
    this.caught.phase = PHASE.IN;
    this.caught.t = 0;
  }

  /** The player wakes at the lift: fade back in. */
  triggerRespawn() {
    this.respawn = this.cfg.respawnFade.seconds;
  }

  /**
   * @param {number} dt seconds
   */
  update(dt) {
    const caught = this.cfg.caughtCut;
    const c = this.caught;

    if (c.phase === PHASE.IN) {
      c.t += dt;
      this.caughtCut = Math.min(1, caught.inSeconds > 0 ? c.t / caught.inSeconds : 1) * caught.strength;
      if (c.t >= caught.inSeconds) {
        c.phase = PHASE.HOLD;
        c.t = 0;
        this.caughtCut = caught.strength;
      }
    } else if (c.phase === PHASE.HOLD) {
      c.t += dt;
      this.caughtCut = caught.strength;
      if (c.t >= caught.holdSeconds) {
        c.phase = PHASE.OUT;
        c.t = 0;
      }
    } else if (c.phase === PHASE.OUT) {
      c.t += dt;
      const left = caught.outSeconds > 0 ? 1 - c.t / caught.outSeconds : 0;
      this.caughtCut = Math.max(0, left) * caught.strength;
      if (c.t >= caught.outSeconds) {
        c.phase = PHASE.IDLE;
        c.t = 0;
        this.caughtCut = 0;
      }
    } else {
      this.caughtCut = 0;
    }

    const fade = this.cfg.respawnFade;
    if (this.respawn > 0) {
      this.respawn = Math.max(0, this.respawn - dt);
      const left = fade.seconds > 0 ? this.respawn / fade.seconds : 0;
      this.respawnFade = left * fade.strength;
    } else {
      this.respawnFade = 0;
    }
  }

  /** Both values back to 0 — the disabled state, and dispose. */
  reset() {
    this.caughtCut = 0;
    this.respawnFade = 0;
    this.caught.phase = PHASE.IDLE;
    this.caught.t = 0;
    this.respawn = 0;
  }
}
