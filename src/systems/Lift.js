import { CONFIG } from '../config.js';

/** The lift's four states, in order. */
export const LIFT_STATE = {
  IDLE: 'idle',
  CALLED: 'called', // the car is travelling
  ARRIVED: 'arrived', // the ding has just rung
  DOORS_OPEN: 'doors open',
};

/**
 * The keycard check, shared by the lift and the doors: a level opens a floor
 * when it is at least that floor's required level.
 * @param {number} level the keycard level in hand (1..5)
 * @param {number} floor the floor whose door or lift is being tried
 * @param {object} [config]
 * @returns {boolean}
 */
export function canOpenFloor(level, floor, config = CONFIG) {
  const required = config.keycard.requiredLevel[floor];
  return typeof required === 'number' && level >= required;
}

/**
 * The lift. A pure state machine: it reads the clock, never the scene.
 * idle -> called (travelling, 4 s per floor of difference) -> arrived (the
 * ding, a 10 m noise event) -> doors open. A press while travelling is
 * ignored: the car cannot be cancelled. On floor 4 the first press at a stop
 * fails half the time — a 2 m click — and the second press always works.
 */
export class Lift {
  /**
   * @param {object} [config] the CONFIG object (or a test double of it)
   * @param {{random?: () => number}} [options] the coin for the floor 4 button
   */
  constructor(config = CONFIG, options = {}) {
    this.config = config;
    const cfg = config.lift;
    this.floor = config.building.firstFloor; // the car waits on the ground floor
    this.targetFloor = this.floor;
    this.state = LIFT_STATE.IDLE;
    this.remaining = 0;
    this.doorTimer = 0;
    this.attempts = 0; // presses at the current stop
    this.x = 0;
    this.z = 0;
    this.random = options.random ?? Math.random;
  }

  /** Where the lift is in world metres, so its noises land on the right cell. */
  setPosition(x, z) {
    this.x = x;
    this.z = z;
  }

  /** True when the doors are open and the car is on this floor. */
  isOpenAt(floor) {
    return this.state === LIFT_STATE.DOORS_OPEN && this.floor === floor;
  }

  /**
   * The floor a press at `from` rides to: the next floor up that the keycard
   * opens, wrapping past the top. With no keycard level it is the old rule,
   * one step up and around.
   *
   * v1.1 fix: the lift only ever went UP. A player on floor 2 with keycard 1
   * pressed it, the car tried floor 3, the keycard refused, and the player was
   * stuck on floor 2 with the job on floor 1 - the "holding E does nothing"
   * report. Now the press skips the locked floors and wraps to floor 1.
   */
  nextFloor(from, keycardLevel = null) {
    const { firstFloor, lastFloor } = this.config.building;
    const step = this.config.lift.rideStep;
    if (keycardLevel === null) {
      const to = from + step;
      return to > lastFloor ? firstFloor : to;
    }
    const span = lastFloor - firstFloor + 1;
    for (let i = 1; i <= span; i++) {
      let to = from + i * step;
      while (to > lastFloor) to -= span;
      if (to === from) continue;
      if (canOpenFloor(keycardLevel, to, this.config)) return to;
    }
    return from;
  }

  /**
   * Press the call button while standing on `fromFloor`.
   * @param {number} fromFloor the floor the player is standing on
   * @param {number} keycardLevel the level in hand
   * @returns {{accepted: boolean, reason?: string, refused?: boolean,
   *            destination?: number, noise: object|null, light?: object}}
   */
  press(fromFloor, keycardLevel) {
    const cfg = this.config.lift;

    if (this.state === LIFT_STATE.CALLED || this.state === LIFT_STATE.ARRIVED) {
      return { accepted: false, reason: 'travelling', noise: null };
    }

    // The keycard has to open the floor the button is on.
    if (!canOpenFloor(keycardLevel, fromFloor, this.config)) return this.refuse();

    // Doors already open on your floor: this press rides to the next floor.
    const ride = this.isOpenAt(fromFloor);
    const destination = ride ? this.nextFloor(fromFloor, keycardLevel) : fromFloor;
    if (ride && (destination === fromFloor || !canOpenFloor(keycardLevel, destination, this.config))) {
      return this.refuse();
    }

    // A floor whose button is failing: the first press at this stop may only click.
    const chance = cfg.failChance[fromFloor] ?? 0;
    if (chance > 0) {
      const first = this.attempts === 0;
      this.attempts += 1;
      if (first && this.random() < chance) return this.click();
    }

    this.targetFloor = destination;
    this.state = LIFT_STATE.CALLED;
    this.remaining = Math.abs(this.floor - destination) * cfg.secondsPerFloor;
    this.doorTimer = 0;
    this.attempts = 0;
    return { accepted: true, destination, noise: null };
  }

  /** A refused press: the red light and the 2 m low tone. It does not move. */
  refuse() {
    const cfg = this.config.keycard;
    return {
      accepted: false,
      refused: true,
      reason: 'keycard',
      noise: { radius: cfg.refusedNoiseRadius, x: this.x, z: this.z, kind: 'low', toneHz: cfg.refusedToneHz },
      light: { color: cfg.refusedColor, seconds: cfg.refusedFlashSeconds },
    };
  }

  /** A press that only clicks: the floor 4 button, first try. */
  click() {
    const cfg = this.config.lift;
    return {
      accepted: false,
      refused: false,
      reason: 'click',
      noise: { radius: cfg.clickNoiseRadius, x: this.x, z: this.z, kind: 'click' },
      light: { color: cfg.clickColor, seconds: cfg.clickSeconds },
    };
  }

  /**
   * Advance the car one fixed step.
   * @param {number} dt seconds
   * @returns {{event: string|null, noise: object|null}} 'arrived' carries the ding
   */
  update(dt) {
    const cfg = this.config.lift;

    if (this.state === LIFT_STATE.CALLED) {
      this.remaining -= dt;
      if (this.remaining > 0) return { event: null, noise: null };
      this.remaining = 0;
      this.floor = this.targetFloor;
      this.state = LIFT_STATE.ARRIVED;
      this.doorTimer = 0;
      this.attempts = 0;
      return {
        event: 'arrived',
        noise: { radius: cfg.arriveNoiseRadius, x: this.x, z: this.z, kind: 'ding' },
      };
    }

    if (this.state === LIFT_STATE.ARRIVED) {
      this.doorTimer += dt;
      if (this.doorTimer >= cfg.doorSeconds) {
        this.state = LIFT_STATE.DOORS_OPEN;
        return { event: 'doors open', noise: null };
      }
    }

    return { event: null, noise: null };
  }
}
