/**
 * R1 — the shaft ding on the second night (docs/plan-queue.md, Queue 2).
 *
 * The row: `Lift.shaftPosition` still reads night 1's FLOORS, so on the Annexe
 * the shaft ding carries night-1 coordinates. Give `Lift` the night's floors.
 * Acceptance: a press on night 2 dings the Annexe's own lift cell.
 *
 * What is checked here:
 *   1. the bug: a Lift built the way Game builds it at boot sits on night 1's
 *      floor table, so on the Annexe its floor-1 ding lands on the office's
 *      lift cell (23, 15) instead of the Annexe's (7, 5)
 *   2. the fix: Game hands the Lift the night's own floors when it builds it,
 *      and loadFloor() re-points the table when the night changes
 *   3. the acceptance: a night-2 press dings the Annexe's own lift cell, both
 *      on the arrival (Q16's departure ding) and on the shaft noise
 *   4. the default: with no table handed in, a Lift is night 1's building, so
 *      every existing caller and test is unchanged
 *   5. the pins: shaftPosition(9) is null, the shaft noise is 10 m, the
 *      dingEveryFloor switch, and `emitShaftNoise(result.shaft)` literally in
 *      pressLift
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { CONFIG } from '../src/config.js';
import { Lift, LIFT_STATE, shaftPosition } from '../src/systems/Lift.js';
import { FLOORS, FLOORS_NIGHT_2 } from '../src/world/World.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const liftSrc = readFileSync(root('../src/systems/Lift.js'), 'utf8');

const DT = 0.1;

/** The night-1 lift cell on a floor, in world metres. */
const officeCell = (floor) => shaftPosition(floor, CONFIG, FLOORS);
/** The Annexe's lift cell on a floor, in world metres. */
const annexeCell = (floor) => shaftPosition(floor, CONFIG, FLOORS_NIGHT_2);

function makeLift(options = {}) {
  return new Lift(CONFIG, { random: () => 0.99, ...options });
}

/** Advance the car, collecting every step it reported. */
function advance(lift, seconds, dt = DT) {
  const steps = [];
  for (let t = 0; t < seconds - 1e-9; t += dt) steps.push(lift.update(dt));
  return steps.filter((s) => s.event || s.noise);
}

describe('R1 — the two buildings disagree about where the lift is', () => {
  it('the Annexe\'s floor 1 and floor 2 lift cells are not the office\'s', () => {
    // The rest of this file leans on these two floors differing: if they ever
    // matched, the tests below could not tell night 1 from night 2.
    expect(annexeCell(1)).not.toEqual(officeCell(1));
    expect(annexeCell(2)).not.toEqual(officeCell(2));
    expect(annexeCell(1)).toEqual({ x: 7, z: 5 });
    expect(officeCell(1)).toEqual({ x: 23, z: 15 });
  });
});

describe('R1 — the bug: a Lift with no floors handed in reads night 1', () => {
  it('dings the office\'s lift cell on the Annexe (the bug the row describes)', () => {
    // This is how Game built the car before R1: the night's floors are not
    // handed in, so the shaft sits on night 1's lift cells on every floor.
    const lift = makeLift({ startFloor: 1 });
    expect(lift.floorTable).toBe(FLOORS);
    const floorOne = lift.shaftNoise().find((e) => e.floor === 1);
    expect({ x: floorOne.x, z: floorOne.z }).toEqual(officeCell(1));
    // ...and the Annexe's own cell is somewhere else entirely.
    expect({ x: floorOne.x, z: floorOne.z }).not.toEqual(annexeCell(1));
  });

  it('is the same ding the arrival carries: the office\'s cell, not the Annexe\'s', () => {
    const lift = makeLift({ startFloor: 1 });
    lift.press(2, 1); // the call dings at the shaft; the car travels 2 -> 1
    const arrived = advance(lift, 8.2).find((s) => s.event === 'arrived');
    expect({ x: arrived.noise.x, z: arrived.noise.z }).toEqual(officeCell(1));
    expect({ x: arrived.noise.x, z: arrived.noise.z }).not.toEqual(annexeCell(1));
  });
});

describe('R1 — the fix: Game hands the Lift the night\'s own floors', () => {
  it('hands the Lift the night\'s floor table at boot, right after it is built', () => {
    // The car is built on the remembered floor and the night's table is set on
    // the next line, before anything can press the button. The construction
    // line itself is pinned by tests/second-night.test.js, so the table goes on
    // the line after it rather than in the constructor's options.
    const from = gameSrc.indexOf('this.lift = new Lift(CONFIG,');
    const to = gameSrc.indexOf('this.liftLight = buildLiftLight(CONFIG)');
    expect(from).toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);
    const bootBlock = gameSrc.slice(from, to);
    expect(bootBlock).toContain('this.lift = new Lift(CONFIG, { startFloor: this.remember.floor });');
    expect(bootBlock).toContain('this.lift.setFloorTable(this.floors());');
    expect(bootBlock.indexOf('setFloorTable')).toBeGreaterThan(bootBlock.indexOf('new Lift('));
  });

  it('builds it once, on the night the player picked', () => {
    // The boot block reads this.night through floors(), and this.night is read
    // from storage before the car is built.
    const boot = gameSrc.indexOf('this.night = readNight(this.storage);');
    const build = gameSrc.indexOf('this.lift = new Lift(CONFIG,');
    expect(boot).toBeGreaterThan(-1);
    expect(build).toBeGreaterThan(boot);
  });

  it('re-points the table when the night changes: loadFloor hands it this.floors()', () => {
    // setNight() calls loadFloor(), so a night picked at the title re-points
    // the shaft before the player can press a button.
    expect(gameSrc).toContain('this.lift.setFloorTable(this.floors());');
    const setNight = gameSrc.slice(gameSrc.indexOf('  setNight(night) {'));
    expect(setNight).toContain('this.loadFloor(CONFIG.building.firstFloor');
    const loadFloor = gameSrc.slice(gameSrc.indexOf('  loadFloor(floorNumber,'));
    expect(loadFloor).toContain('this.lift.setFloorTable(this.floors());');
  });
});

describe('R1 — the acceptance: a night-2 press dings the Annexe\'s own lift cell', () => {
  it('lands the departure ding on the Annexe\'s floor-1 lift cell', () => {
    const lift = makeLift({ startFloor: 1, floors: FLOORS_NIGHT_2 });
    lift.press(2, 1);
    const arrived = advance(lift, 8.2).find((s) => s.event === 'arrived');
    expect(arrived).toBeTruthy();
    expect({ x: arrived.noise.x, z: arrived.noise.z }).toEqual(annexeCell(1));
    expect(arrived.noise.kind).toBe('ding');
    expect(arrived.noise.radius).toBe(CONFIG.lift.arriveNoiseRadius);
  });

  it('walks the Annexe\'s cells on all five floors, one 10 m event each', () => {
    const events = makeLift({ floors: FLOORS_NIGHT_2 }).shaftNoise();
    expect(events.map((e) => e.floor)).toEqual([1, 2, 3, 4, 5]);
    for (const event of events) {
      const at = annexeCell(event.floor);
      expect({ x: event.x, z: event.z }).toEqual(at);
      expect(event.radius).toBe(10);
      expect(event.kind).toBe('ding');
    }
    // and it is not night 1's shaft: floors 1, 2 and 4 differ between the two
    const differing = events.filter((e) => {
      const office = officeCell(e.floor);
      return office.x !== e.x || office.z !== e.z;
    });
    expect(differing.map((e) => e.floor)).toEqual([1, 2, 4]);
  });

  it('the call press itself carries the Annexe\'s shaft noise', () => {
    const lift = makeLift({ floors: FLOORS_NIGHT_2 });
    const result = lift.press(2, 1);
    expect(result.accepted).toBe(true);
    const floorOne = result.shaft.find((e) => e.floor === 1);
    expect({ x: floorOne.x, z: floorOne.z }).toEqual(annexeCell(1));
  });

  it('the Q16 departure ding reads the night\'s own table too', () => {
    const lift = makeLift({ floors: FLOORS_NIGHT_2 });
    lift.press(3, 2);
    const arrived = advance(lift, 8.2).find((s) => s.event === 'arrived');
    const from = lift.departureShaft();
    expect(lift.departureFloor).toBe(1);
    expect(from).toEqual(annexeCell(1));
    expect({ x: arrived.noise.x, z: arrived.noise.z }).toEqual(from);
  });

  it('setFloorTable() re-points a running car and returns the table in use', () => {
    const lift = makeLift();
    expect(lift.shaftNoise().find((e) => e.floor === 1)).toMatchObject(officeCell(1));
    expect(lift.setFloorTable(FLOORS_NIGHT_2)).toBe(FLOORS_NIGHT_2);
    expect(lift.shaftNoise().find((e) => e.floor === 1)).toMatchObject(annexeCell(1));
    // junk is ignored, so a bad call cannot blank the shaft
    expect(lift.setFloorTable(null)).toBe(FLOORS_NIGHT_2);
  });
});

describe('R1 — the default stays night 1, so no caller changes', () => {
  it('a Lift with no floors option is the office', () => {
    const lift = makeLift();
    expect(lift.floorTable).toBe(FLOORS);
    expect(lift.shaftNoise().map((e) => ({ floor: e.floor, x: e.x, z: e.z }))).toEqual(
      [1, 2, 3, 4, 5].map((floor) => ({ floor, ...officeCell(floor) })),
    );
  });

  it('shaftPosition() with no table is night 1, and takes a table as its third argument', () => {
    for (const floor of [1, 2, 3, 4, 5]) {
      expect(shaftPosition(floor, CONFIG)).toEqual(shaftPosition(floor, CONFIG, FLOORS));
      expect(shaftPosition(floor, CONFIG, FLOORS_NIGHT_2)).toEqual(annexeCell(floor));
    }
  });

  it('the default is written in Lift.js as FLOORS, not a copy of night 1\'s numbers', () => {
    expect(liftSrc).toContain('export function shaftPosition(floor, config = CONFIG, floors = FLOORS)');
    expect(liftSrc).toContain('this.floorTable = options.floors ?? FLOORS;');
  });
});

describe('R1 — the pins', () => {
  it('shaftPosition(9) is still null, on either building', () => {
    expect(shaftPosition(9)).toBeNull();
    expect(shaftPosition(9, CONFIG, FLOORS)).toBeNull();
    expect(shaftPosition(9, CONFIG, FLOORS_NIGHT_2)).toBeNull();
    expect(shaftPosition(0, CONFIG, FLOORS_NIGHT_2)).toBeNull();
  });

  it('the shaft noise is still 10 m, on the Annexe as in the office', () => {
    expect(CONFIG.lift.arriveNoiseRadius).toBe(10);
    for (const event of makeLift({ floors: FLOORS_NIGHT_2 }).shaftNoise()) {
      expect(event.radius).toBe(10);
    }
  });

  it('dingEveryFloor off still means no shaft noise, on either building', () => {
    const quiet = { ...CONFIG, lift: { ...CONFIG.lift, dingEveryFloor: false } };
    expect(new Lift(quiet, { floors: FLOORS_NIGHT_2 }).shaftNoise()).toEqual([]);
    expect(new Lift(quiet).shaftNoise()).toEqual([]);
  });

  it('pressLift still emits result.shaft literally, and the manager wait follows it', () => {
    expect(gameSrc).toContain('if (result.accepted) this.emitShaftNoise(result.shaft);');
    const press = gameSrc.slice(gameSrc.indexOf('  pressLift() {'));
    const shaftAt = press.indexOf('this.emitShaftNoise(result.shaft);');
    const waitAt = press.indexOf('this.managerWaitAtLift();');
    expect(shaftAt).toBeGreaterThan(-1);
    expect(waitAt).toBeGreaterThan(shaftAt);
  });

  it('the arrival ding is still heard from the floor the car left (Q16)', () => {
    const lift = makeLift({ startFloor: 1, floors: FLOORS_NIGHT_2 });
    lift.floor = 2;
    lift.state = LIFT_STATE.DOORS_OPEN;
    const press = lift.press(2, 1); // keycard 1: rides from 2 up to 3
    expect(press.accepted).toBe(true);
    const arrived = advance(lift, 4.2).find((s) => s.event === 'arrived');
    expect(lift.departureFloor).toBe(2);
    expect({ x: arrived.noise.x, z: arrived.noise.z }).toEqual(annexeCell(2));
  });
});
