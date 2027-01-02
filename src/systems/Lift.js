import { CONFIG } from '../config.js';
import { FLOORS } from '../world/World.js';

/** The lift's five states, in order. */
export const LIFT_STATE = {
  IDLE: 'idle',
  CALLED: 'called', // the car is travelling
  ARRIVED: 'arrived', // the ding has just rung
  DOORS_OPEN: 'doors open',
  // Q16: the doors have held their moment and shut again. The car is still
  // parked on this floor, so a press still rides - it is only the doors that
  // are closed, and the state machine says so rather than pretending.
  DOORS_SHUT: 'doors shut',
};

/**
 * How long the doors hold open on arrival before they shut (Q16).
 * @param {object} [config]
 * @returns {number} seconds; 0 turns the hold off and the doors stay open
 */
export function doorHoldSeconds(config = CONFIG) {
  const hold = Number(config && config.lift && config.lift.doorHoldSeconds);
  return Number.isFinite(hold) && hold > 0 ? hold : 0;
}

/**
 * Where the shaft stands on a floor, in world metres: that floor's lift cell.
 * Twist 2 (twists.md 3): the shaft is one room, so a ding at it is heard on
 * every floor at that floor's own lift cell.
 * @param {number} floor 1..5
 * @param {object} [config]
 * @param {object} [floors] the building's floor table: night 1's FLOORS by
 *        default, or the night-2 table Game hands in (Q16). The shaft is on
 *        each building's own lift cells, so the second night's ding lands
 *        where the second night's lift is.
 * @returns {{x: number, z: number}|null}
 */
export function shaftPosition(floor, config = CONFIG, floors = FLOORS) {
  const entry = floors && floors[floor];
  if (!entry || !entry.lift) return null;
  return {
    x: (entry.lift.cx + 0.5) * config.cell,
    z: (entry.lift.cz + 0.5) * config.cell,
  };
}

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
   * @param {{random?: () => number, startFloor?: number}} [options] the coin
   *        for the floor 4 button, and the floor the car waits on (the second
   *        night starts it where the last one left it: twists.md 5)
   */
  constructor(config = CONFIG, options = {}) {
    this.config = config;
    const cfg = config.lift;
    const remembered = Number(options.startFloor);
    const start = Number.isFinite(remembered) && FLOORS[remembered] ? remembered : config.building.firstFloor;
    this.floor = start; // the car waits on the ground floor, or where it was left
    this.targetFloor = this.floor;
    this.state = LIFT_STATE.IDLE;
    this.remaining = 0;
    this.doorTimer = 0;
    this.attempts = 0; // presses at the current stop
    this.x = 0;
    this.z = 0;
    this.random = options.random ?? Math.random;
    // Q16: the floor the car last left. The arrival ding is heard from that
    // floor's shaft, not from the player's ear.
    this.fromFloor = this.floor;
    // Q16: how many floors of the current ride the car has passed, and so
    // which floor the counter reads. Derived from `remaining`, never a timer.
    this.passedFloors = 0;
    // The building's floor table the shaft noise walks: night 1's by default,
    // and Game hands in the night-2 table when that night is played.
    this.floorTable = options.floors ?? FLOORS;
  }

  /**
   * Q16: which building's floor table the shaft sits in. Game calls this from
   * loadFloor(), so the ding is at the lift cell of the night being played.
   * @param {object} table the floors, keyed by floor number
   * @returns {object} the table now in use
   */
  setFloorTable(table) {
    if (table && typeof table === 'object') this.floorTable = table;
    return this.floorTable;
  }

  /** Q16: the floors this ride covers, and which way it goes. */
  get travelFloors() {
    return Math.abs(this.targetFloor - this.fromFloor);
  }

  /** Q16: +1 up, -1 down, 0 not travelling. */
  get travelDirection() {
    return Math.sign(this.targetFloor - this.fromFloor);
  }

  /**
   * Q16: how many floors of the ride have gone by, read off the time left in
   * the ride - the 4 s per floor the tests pin is the only clock it has.
   * @returns {number} 0 at the press, travelFloors at the arrival
   */
  floorsPassed() {
    const spf = this.config.lift.secondsPerFloor;
    const total = this.travelFloors;
    if (!(spf > 0) || total === 0) return total;
    const elapsed = total * spf - this.remaining;
    // The epsilon keeps a coarse step from reading 3.9999 as the floor before.
    const passed = Math.floor(elapsed / spf + 1e-6);
    return Math.min(total, Math.max(0, passed));
  }

  /**
   * Q16: the floor the counter reads now: the floor the car is passing while
   * it travels, and the floor it is parked on otherwise.
   * @returns {number} 1..5
   */
  get counterFloor() {
    if (this.state !== LIFT_STATE.CALLED) return this.floor;
    return this.fromFloor + this.travelDirection * this.floorsPassed();
  }

  /**
   * Q16: the floor the car left on its last ride - where the shaft ding of
   * the arrival is heard from.
   * @returns {number} 1..5
   */
  get departureFloor() {
    return this.fromFloor;
  }

  /**
   * Q16: the shaft position on the floor the car left, for the arrival ding.
   * @returns {{x:number,z:number}|null}
   */
  departureShaft() {
    return shaftPosition(this.fromFloor, this.config, this.floorTable);
  }

  /** Where the lift is in world metres, so its noises land on the right cell. */
  setPosition(x, z) {
    this.x = x;
    this.z = z;
  }

  /**
   * Twist 2: the ding at the shaft, on every floor at once - one event per
   * floor, at that floor's lift cell. Empty when CONFIG.lift.dingEveryFloor is
   * off. The car is only on one of them, so this is a noise and not a move.
   * @returns {Array<{floor:number, radius:number, x:number, z:number, kind:string}>}
   */
  shaftNoise() {
    if (!this.config.lift.dingEveryFloor) return [];
    const radius = this.config.lift.arriveNoiseRadius;
    const events = [];
    const { firstFloor, lastFloor } = this.config.building;
    for (let floor = firstFloor; floor <= lastFloor; floor++) {
      const at = shaftPosition(floor, this.config, this.floorTable);
      if (!at) continue;
      events.push({ floor, radius, x: at.x, z: at.z, kind: 'ding' });
    }
    return events;
  }

  /** True when the doors are open and the car is on this floor. */
  isOpenAt(floor) {
    return this.state === LIFT_STATE.DOORS_OPEN && this.floor === floor;
  }

  /**
   * Q16: true when the car is parked on this floor, doors open or shut. The
   * doors shut again after their hold, but the car is still here: a press
   * still rides to the next floor.
   * @param {number} floor
   * @returns {boolean}
   */
  isParkedAt(floor) {
    const parked = this.state === LIFT_STATE.DOORS_OPEN || this.state === LIFT_STATE.DOORS_SHUT;
    return parked && this.floor === floor;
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
    // Q16: the same once the doors have shut again - the car is still parked.
    const ride = this.isParkedAt(fromFloor);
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
    this.fromFloor = this.floor; // Q16: the floor the ding will be heard from
    this.passedFloors = 0;
    this.remaining = Math.abs(this.floor - destination) * cfg.secondsPerFloor;
    this.doorTimer = 0;
    this.attempts = 0;
    // The call dings at the shaft too: the shaft is one room (twist 2).
    return { accepted: true, destination, noise: null, shaft: this.shaftNoise() };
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
   * Q16: has the car just passed a floor? The counter is read off the ride
   * clock, so a boundary is the frame the counter changes - and it is the same
   * frame the car's light flickers on.
   * @returns {number|null} the floor passed, or null
   */
  readFloorTick() {
    if (this.state !== LIFT_STATE.CALLED) return null;
    const passed = this.floorsPassed();
    if (passed <= this.passedFloors) return null;
    this.passedFloors = passed;
    return this.counterFloor;
  }

  /**
   * Advance the car one fixed step.
   * @param {number} dt seconds
   * @returns {{event: string|null, noise: object|null, floorTick: number|null}}
   *          'arrived' carries the ding; floorTick is the floor the counter has
   *          just ticked to (Q16), null on a frame the car passed none
   */
  update(dt) {
    const cfg = this.config.lift;
    const hold = doorHoldSeconds(this.config);

    if (this.state === LIFT_STATE.CALLED) {
      this.remaining -= dt;
      const tick = this.readFloorTick();
      if (this.remaining > 0) return { event: null, noise: null, floorTick: tick };
      this.remaining = 0;
      this.floor = this.targetFloor;
      this.state = LIFT_STATE.ARRIVED;
      this.doorTimer = 0;
      this.attempts = 0;
      // Q16: the ding is heard from the floor the car left, at that floor's
      // shaft, and not at the ear of whoever is standing in the car.
      const from = this.departureShaft();
      return {
        event: 'arrived',
        noise: {
          radius: cfg.arriveNoiseRadius,
          x: from ? from.x : this.x,
          z: from ? from.z : this.z,
          kind: 'ding',
        },
        shaft: this.shaftNoise(),
        // Q16: the floor the counter has just ticked to. The arrival is the
        // last boundary of the ride, so it is ticked on the arrival's own
        // frame - and not a second time on the frame after it.
        floorTick: tick,
      };
    }

    if (this.state === LIFT_STATE.ARRIVED) {
      this.doorTimer += dt;
      if (this.doorTimer >= cfg.doorSeconds) {
        this.doorTimer = 0;
        this.state = LIFT_STATE.DOORS_OPEN;
        return { event: 'doors open', noise: null, floorTick: null };
      }
      return { event: null, noise: null, floorTick: null };
    }

    // Q16: the doors hold open for a moment, then shut. The ride itself is
    // untouched: 4 s per floor of difference, and this comes after the ding.
    // The shut is a state change and not an event: nothing in the building
    // hears a door close, and the wiring reads the state.
    if (this.state === LIFT_STATE.DOORS_OPEN) {
      this.doorTimer += dt;
      if (hold > 0 && this.doorTimer >= hold) {
        this.doorTimer = 0;
        this.state = LIFT_STATE.DOORS_SHUT;
        return { event: null, noise: null, floorTick: null };
      }
    }

    return { event: null, noise: null, floorTick: null };
  }
}
