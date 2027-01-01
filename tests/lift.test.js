import { describe, it, expect } from 'vitest';
import { CONFIG } from '../src/config.js';
import { Lift, LIFT_STATE, canOpenFloor } from '../src/systems/Lift.js';

const DT = 0.1; // a coarse step keeps the exact travel times easy to assert

/** Advance the car, collecting every event it reported. */
function advance(lift, seconds, dt = DT) {
  const events = [];
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    const step = lift.update(dt);
    if (step.event) events.push(step);
  }
  return events;
}

/** A lift waiting on floor 1 with the coin of the floor 4 button fixed. */
function makeLift(random = () => 0.99) {
  return new Lift(CONFIG, { random });
}

describe('Lift — travel', () => {
  it('starts idle on the ground floor', () => {
    const lift = makeLift();
    expect(lift.state).toBe(LIFT_STATE.IDLE);
    expect(lift.floor).toBe(1);
  });

  it('takes 4 s per floor of difference and dings 10 m on arrival', () => {
    const lift = makeLift();
    const press = lift.press(2, 1);
    expect(press.accepted).toBe(true);
    expect(press.noise).toBeNull(); // the call button itself is silent
    expect(lift.state).toBe(LIFT_STATE.CALLED);

    expect(advance(lift, 3.9)).toEqual([]); // 1 floor = 4 s, not a tick less
    expect(lift.state).toBe(LIFT_STATE.CALLED);

    const events = advance(lift, 0.2);
    expect(events.length).toBe(1);
    expect(events[0].event).toBe('arrived');
    expect(events[0].noise.radius).toBe(10);
    expect(events[0].noise.radius).toBe(CONFIG.lift.arriveNoiseRadius);
    expect(lift.floor).toBe(2);
    expect(lift.state).toBe(LIFT_STATE.ARRIVED);
  });

  it('takes 8 s for a two-floor difference', () => {
    const lift = makeLift();
    expect(lift.press(3, 2).accepted).toBe(true); // the car is on 1, called to 3

    expect(advance(lift, 7.9)).toEqual([]);
    expect(lift.floor).toBe(1);

    const events = advance(lift, 0.2);
    expect(events.length).toBe(1);
    expect(lift.floor).toBe(3);
  });

  it('cannot be cancelled once called', () => {
    const lift = makeLift();
    lift.press(2, 1);
    advance(lift, 1);

    const again = lift.press(2, 1);
    expect(again.accepted).toBe(false);
    expect(again.reason).toBe('travelling');
    expect(again.noise).toBeNull();

    advance(lift, 2.9);
    expect(lift.state).toBe(LIFT_STATE.CALLED); // still the original trip
    advance(lift, 0.2);
    expect(lift.floor).toBe(2);
  });

  it('opens the doors a moment after the ding', () => {
    const lift = makeLift();
    lift.press(2, 1);
    advance(lift, 4.1);
    expect(lift.state).toBe(LIFT_STATE.ARRIVED);

    const events = advance(lift, CONFIG.lift.doorSeconds + 0.1);
    expect(events.map((e) => e.event)).toEqual(['doors open']);
    expect(lift.state).toBe(LIFT_STATE.DOORS_OPEN);
    expect(lift.isOpenAt(2)).toBe(true);
  });

  it('rides to the next floor when the doors are already open', () => {
    const lift = makeLift();
    lift.floor = 2;
    lift.state = LIFT_STATE.DOORS_OPEN;

    const press = lift.press(2, 2);
    expect(press.accepted).toBe(true);
    expect(press.destination).toBe(3);
    expect(lift.state).toBe(LIFT_STATE.CALLED);

    advance(lift, 4.1);
    expect(lift.floor).toBe(3);
  });

  it('wraps from the top floor back to reception', () => {
    const lift = makeLift();
    lift.floor = 5;
    lift.state = LIFT_STATE.DOORS_OPEN;
    expect(lift.press(5, 4).destination).toBe(1);
  });
});

describe('Lift — the floor 4 button', () => {
  it('fails the first press 50 percent of the time with a 2 m click, then works', () => {
    const lift = makeLift(() => 0); // the coin says fail
    lift.floor = 4;
    lift.state = LIFT_STATE.IDLE;

    const first = lift.press(4, 3);
    expect(first.accepted).toBe(false);
    expect(first.reason).toBe('click');
    expect(first.refused).toBe(false);
    expect(first.noise.radius).toBe(2);
    expect(first.noise.kind).toBe('click');
    expect(lift.state).toBe(LIFT_STATE.IDLE); // it did not move

    const second = lift.press(4, 3);
    expect(second.accepted).toBe(true);
    expect(lift.state).toBe(LIFT_STATE.CALLED);
  });

  it('answers the first press when the coin says so', () => {
    const lift = makeLift(() => 0.99);
    lift.floor = 4;
    lift.state = LIFT_STATE.IDLE;
    expect(lift.press(4, 3).accepted).toBe(true);
  });

  it('uses the chance from the config, and only on floor 4', () => {
    expect(CONFIG.lift.failChance[4]).toBe(0.5);
    expect(CONFIG.lift.failChance[3]).toBeUndefined();

    const lift = makeLift(() => 0); // the worst possible coin
    lift.floor = 3;
    lift.state = LIFT_STATE.IDLE;
    expect(lift.press(3, 2).accepted).toBe(true);
  });
});

describe('Keycard check', () => {
  it('level 1 opens floors 1 and 2, and each floor above needs one more level', () => {
    expect(canOpenFloor(1, 1)).toBe(true);
    expect(canOpenFloor(1, 2)).toBe(true);
    expect(canOpenFloor(1, 3)).toBe(false);
    expect(canOpenFloor(2, 3)).toBe(true);
    expect(canOpenFloor(3, 4)).toBe(true);
    expect(canOpenFloor(4, 5)).toBe(true);
    expect(canOpenFloor(5, 5)).toBe(true);
  });

  it('refuses a floor it has no level for', () => {
    expect(canOpenFloor(1, 6)).toBe(false); // no such floor
  });

  it('a press on floor 2 with keycard 1 rides DOWN to floor 1, not into the locked floor 3', () => {
    // v1.1 fix: the lift only ever went up, so a player on floor 2 with the
    // job on floor 1 pressed the button and nothing happened (the keycard
    // refused floor 3). The press now skips the locked floors and wraps.
    const lift = makeLift();
    lift.floor = 2;
    lift.state = LIFT_STATE.DOORS_OPEN;

    const ride = lift.press(2, 1);
    expect(ride.accepted).toBe(true);
    expect(ride.destination).toBe(1);
    expect(lift.targetFloor).toBe(1);
    expect(lift.state).toBe(LIFT_STATE.CALLED);
  });

  it('a refused press gives a red light, a 2 m low tone, and does not move', () => {
    const lift = makeLift();
    lift.floor = 2;
    lift.state = LIFT_STATE.DOORS_OPEN;

    // A keycard that opens no other floor: the press has nowhere to go.
    const stuck = new Lift(
      { ...CONFIG, keycard: { ...CONFIG.keycard, requiredLevel: { 1: 9, 2: 1, 3: 2, 4: 3, 5: 4 } } },
      { random: () => 0.99 },
    );
    stuck.floor = 2;
    stuck.state = LIFT_STATE.DOORS_OPEN;
    const refused = stuck.press(2, 1);
    expect(refused.accepted).toBe(false);
    expect(refused.refused).toBe(true);
    expect(refused.noise.radius).toBe(CONFIG.keycard.refusedNoiseRadius);
    expect(refused.noise.radius).toBe(2);
    expect(refused.noise.kind).toBe('low');
    expect(refused.light.color).toBe(CONFIG.keycard.refusedColor);

    expect(stuck.state).toBe(LIFT_STATE.DOORS_OPEN);
    expect(stuck.floor).toBe(2);
    expect(advance(stuck, 5)).toEqual([]); // no ding: it never left
  });

  it('a refused call does not move the car either', () => {
    const lift = makeLift();
    const refused = lift.press(3, 1); // standing on floor 3 with level 1
    expect(refused.refused).toBe(true);
    expect(lift.state).toBe(LIFT_STATE.IDLE);
    expect(advance(lift, 5)).toEqual([]);
    expect(lift.floor).toBe(1);
  });

  it('accepts the same press once the level is high enough', () => {
    const lift = makeLift();
    lift.floor = 2;
    lift.state = LIFT_STATE.DOORS_OPEN;
    const press = lift.press(2, 2);
    expect(press.accepted).toBe(true);
    expect(press.destination).toBe(3);
  });
});
