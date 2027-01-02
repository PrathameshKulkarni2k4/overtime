/**
 * The noise the player makes, held as one field per floor: a circle per floor
 * id, the loudest emission standing in it, and how much of it is left.
 *
 * A noise is heard only on the floor it was made on (BUG-04), so a 12 m sprint
 * at floor 1's lift is not heard by the Manager standing at floor 3's lift.
 *
 * The floor id is optional everywhere: a call without one uses the active floor
 * (DEFAULT_FLOOR until setFloor() names one). That keeps the old signatures
 * emit(radius, x, z) and heardAt(x, z) working, and `level` / `origin` read the
 * active floor's field the way they used to read the single shared one.
 */

/** The floor a call means when it does not name one. */
const DEFAULT_FLOOR = 0;

/** A floor id as a map key: no floor named means the default floor. */
function floorKey(floor) {
  return floor === undefined || floor === null ? DEFAULT_FLOOR : floor;
}

export class NoiseField {
  /**
   * @param {number} decayPerSecond CONFIG.noise.decayPerSecond
   * @param {number} [floor] the active floor id (Game: CONFIG.building.firstFloor)
   */
  constructor(decayPerSecond, floor = DEFAULT_FLOOR) {
    this.decayPerSecond = decayPerSecond;
    // The active floor: the one emit(), heardAt(), level and origin mean when
    // they are not given a floor id. Game moves it with setFloor().
    this.floor = floorKey(floor);
    // floor id -> { level, origin }, one per floor that has made a noise.
    this.fields = new Map();
  }

  /**
   * Name the floor the game is on: noise made without a floor id is made on it.
   * @param {number} floor
   * @returns {number} the floor now active
   */
  setFloor(floor) {
    this.floor = floorKey(floor);
    return this.floor;
  }

  /** The field of one floor, made if this is the first noise on it. */
  field(floor) {
    const key = floorKey(floor);
    let field = this.fields.get(key);
    if (!field) {
      field = { level: 0, origin: { x: 0, z: 0 } };
      this.fields.set(key, field);
    }
    return field;
  }

  /** The loudest noise still standing on a floor, in metres. 0 when silent. */
  levelOn(floor) {
    return this.fields.get(floorKey(floor))?.level ?? 0;
  }

  /** Where that noise was made, on a floor. */
  originOn(floor) {
    return this.fields.get(floorKey(floor))?.origin ?? { x: 0, z: 0 };
  }

  /** The active floor's level: the noise bar reads this. */
  get level() {
    return this.levelOn(this.floor);
  }

  /** The active floor's origin: the hiding check and the Manager read this. */
  get origin() {
    return this.originOn(this.floor);
  }

  /**
   * Make a noise. Only the loudest noise on a floor stands: a quieter one made
   * afterwards does not replace it.
   * @param {number} radius how far it carries, in metres
   * @param {number} x
   * @param {number} z
   * @param {number} [floor] the floor it is made on; the active floor by default
   */
  emit(radius, x, z, floor = this.floor) {
    const field = this.field(floor);
    if (radius <= field.level) return;
    field.level = radius;
    field.origin = { x, z };
  }

  /**
   * Let every floor's noise fade. A floor the player has left still goes quiet
   * rather than freezing where they left it.
   * @param {number} dt seconds
   */
  decay(dt) {
    for (const field of this.fields.values()) {
      field.level = Math.max(0, field.level - this.decayPerSecond * dt);
    }
  }

  /**
   * Would a noise of this size, made where it was made, be heard here?
   * S1: `bonus` is a wider hearing radius in metres - the Manager's filing
   * shift adds it to the noise's own radius. 0 (the default) is the plain
   * rule every earlier test pins.
   * @param {number} x
   * @param {number} z
   * @param {number} [floor] the floor the listener stands on
   * @param {number} [bonus] extra hearing radius in metres
   * @returns {boolean}
   */
  heardAt(x, z, floor = this.floor, bonus = 0) {
    const field = this.fields.get(floorKey(floor));
    if (!field || field.level <= 0) return false;
    const dx = x - field.origin.x;
    const dz = z - field.origin.z;
    const extra = Number.isFinite(bonus) ? Math.max(0, bonus) : 0;
    return Math.hypot(dx, dz) <= field.level + extra;
  }

  /**
   * Silence the field (BUG-03): after a catch the player wakes to no noise of
   * their own. With no argument every floor is cleared; with one, that floor.
   * @param {number} [floor] the floor to clear, or none for all of them
   */
  clear(floor = null) {
    if (floor === null || floor === undefined) {
      this.fields.clear();
      return;
    }
    this.fields.delete(floorKey(floor));
  }
}
