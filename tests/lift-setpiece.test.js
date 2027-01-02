/**
 * Q16 — the lift as a set piece (docs/plan-queue.md).
 *
 * The row's "done when": a floor counter that ticks during the ride
 * (1 ... 2 ... 3), the doors holding for a moment before they close, the car's
 * light flickering once per floor, and the shaft ding heard from the floor you
 * left.
 *
 * Acceptance: a ride shows the counter tick and the doors hold; the 4 s per
 * floor is unchanged (it is a rule the tests pin).
 *
 * What is checked here:
 *   1. the counter: the floor the car is passing, read off the ride's own
 *      clock (the 4 s per floor `remaining` counts down) - never a new timer
 *   2. the tick: one floorTick per floor boundary, on the frame the counter
 *      changes, and the same list the car's light flickers on
 *   3. the door hold: open, hold for CONFIG.lift.doorHoldSeconds, shut - with
 *      the ride's own 4 s per floor untouched, and the car still parked so a
 *      press still rides
 *   4. the flicker: deterministic and seeded per floor (src/vfx/liftLight.js)
 *   5. the ding: at the shaft of the floor the car LEFT, not at the ear of the
 *      player, and Game plays it there
 *   6. the readouts: the HUD's 'LIFT 2' and the panel above the door, both
 *      from the lift's state and both empty when no ride is running
 *   7. the strings: the new one is in the table and nowhere hardcoded
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import { CONFIG } from '../src/config.js';
import { Lift, LIFT_STATE, shaftPosition, doorHoldSeconds } from '../src/systems/Lift.js';
import { FLOORS, FLOORS_NIGHT_2, World } from '../src/world/World.js';
import { Game } from '../src/core/Game.js';
import { buildLiftLight, liftLightLevel, liftLightPattern, liftLightConfig } from '../src/vfx/liftLight.js';
import { VFX_DEFAULTS } from '../src/vfx/defaults.js';
import { STRINGS, fill } from '../src/ui/strings.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(root('../index.html'), 'utf8');
const css = readFileSync(root('../src/styles.css'), 'utf8');
const hudSrc = readFileSync(root('../src/ui/Hud.js'), 'utf8');
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');

const DT = 0.1; // the coarse step tests/lift.test.js uses

/** A lift waiting on floor 1, with the floor 4 button's coin fixed. */
function makeLift(options = {}) {
  return new Lift(CONFIG, { random: () => 0.99, ...options });
}

/** Step the car, collecting every step that reported anything. */
function run(lift, seconds, dt = DT) {
  const steps = [];
  for (let t = 0; t < seconds - 1e-9; t += dt) steps.push(lift.update(dt));
  return steps;
}

/** Every floor the counter ticked to over a run. */
function ticks(steps) {
  return steps.filter((s) => s.floorTick).map((s) => s.floorTick);
}

/* ------------------------------------------------------------- 1. the counter */

describe('Q16: the floor counter', () => {
  it('ticks 1 ... 2 ... 3 as the car passes each floor', () => {
    const lift = makeLift();
    expect(lift.press(3, 2).accepted).toBe(true); // the car is on 1, called to 3
    expect(lift.counterFloor).toBe(1); // it starts on the floor it is leaving

    run(lift, 3.9);
    expect(lift.counterFloor, 'not yet past floor 2').toBe(1);

    run(lift, 0.2); // 4.1 s: one floor of difference gone
    expect(lift.counterFloor).toBe(2);

    run(lift, 3.8); // 7.9 s: still not at 3
    expect(lift.counterFloor).toBe(2);

    run(lift, 0.2); // 8.1 s: arrived
    expect(lift.counterFloor).toBe(3);
    expect(lift.state).toBe(LIFT_STATE.ARRIVED);
    expect(lift.floor).toBe(3);
  });

  it('counts down on a ride that goes down', () => {
    const lift = makeLift();
    lift.floor = 3;
    lift.state = LIFT_STATE.DOORS_OPEN;
    // keycard 2 opens floor 3 and floor 1, not 4: the ride from 3 goes down to 1.
    const press = lift.press(3, 2);
    expect(press.accepted).toBe(true);
    expect(press.destination).toBe(1);
    expect(lift.counterFloor).toBe(3);

    run(lift, 4.1);
    expect(lift.counterFloor).toBe(2);
    run(lift, 3.9);
    expect(lift.counterFloor).toBe(1); // the counter is on 1 before the ding
    run(lift, 0.2);
    expect(lift.floor).toBe(1);
    expect(lift.state).toBe(LIFT_STATE.ARRIVED);
  });

  it('is read off the ride clock, not a timer of its own: the 4 s is the only clock', () => {
    const lift = makeLift();
    lift.press(3, 2);
    expect(lift.remaining).toBe(2 * CONFIG.lift.secondsPerFloor);
    // Move the ride's own clock: the counter follows it, with nothing else ticked.
    lift.remaining = CONFIG.lift.secondsPerFloor; // one floor of the two gone
    expect(lift.counterFloor).toBe(2);
    lift.remaining = 0; // the ride clock has run out: the last floor
    expect(lift.counterFloor).toBe(3);
    lift.remaining = 2 * CONFIG.lift.secondsPerFloor;
    expect(lift.counterFloor).toBe(1);
  });

  it('ticks once per floor boundary, and never twice for the same one', () => {
    const lift = makeLift();
    lift.press(4, 3); // floor 1 to floor 4: three floors, three boundaries
    const steps = run(lift, 12.2);
    expect(ticks(steps)).toEqual([2, 3, 4]);
    expect(lift.floor).toBe(4);
  });

  it('does not tick on a call that travels nowhere (the car is already here)', () => {
    const lift = makeLift();
    lift.press(1, 1); // the car is on 1 and the doors are not open: a call
    const steps = run(lift, 0.5);
    expect(ticks(steps)).toEqual([]); // no floor boundary: it never moved
    expect(lift.counterFloor).toBe(1);
    expect(lift.state).toBe(LIFT_STATE.ARRIVED);
  });

  it('is the floor the car is parked on once the ride is over', () => {
    const lift = makeLift();
    lift.press(2, 1);
    run(lift, 4.2);
    expect(lift.state).toBe(LIFT_STATE.ARRIVED);
    expect(lift.counterFloor).toBe(2);
    expect(lift.counterFloor).toBe(lift.floor);
  });
});

/* ------------------------------------------------------------- 2. the doors */

describe('Q16: the doors hold before they close', () => {
  it('opens, holds for CONFIG.lift.doorHoldSeconds, then shuts', () => {
    const lift = makeLift();
    lift.press(2, 1);
    run(lift, 4.1);
    expect(lift.state).toBe(LIFT_STATE.ARRIVED); // the ding has rung

    // The doors open a doorSeconds after the ding.
    run(lift, CONFIG.lift.doorSeconds + 0.05);
    expect(lift.state).toBe(LIFT_STATE.DOORS_OPEN);
    expect(lift.isOpenAt(2)).toBe(true);

    // ...and hold: still open a moment before the hold runs out.
    run(lift, CONFIG.lift.doorHoldSeconds - 0.2);
    expect(lift.state).toBe(LIFT_STATE.DOORS_OPEN);

    run(lift, 0.4);
    expect(lift.state).toBe(LIFT_STATE.DOORS_SHUT);
    expect(lift.isOpenAt(2)).toBe(false);
  });

  it('names the hold in CONFIG, between the two bounds the row asks for', () => {
    expect(CONFIG.lift.doorHoldSeconds).toBeGreaterThanOrEqual(0.6);
    expect(CONFIG.lift.doorHoldSeconds).toBeLessThanOrEqual(1);
    expect(doorHoldSeconds(CONFIG)).toBe(CONFIG.lift.doorHoldSeconds);
    expect(doorHoldSeconds({ lift: {} })).toBe(0); // no hold: the doors stay open
  });

  it('leaves the car parked, so a press after the shut still rides', () => {
    const lift = makeLift();
    lift.press(2, 1);
    run(lift, 4.1 + CONFIG.lift.doorSeconds + CONFIG.lift.doorHoldSeconds + 0.2);
    expect(lift.state).toBe(LIFT_STATE.DOORS_SHUT);
    expect(lift.isParkedAt(2)).toBe(true);
    expect(lift.isOpenAt(2)).toBe(false);

    const press = lift.press(2, 1);
    expect(press.accepted).toBe(true);
    expect(press.destination).toBe(1); // still a ride, not a call
    expect(lift.state).toBe(LIFT_STATE.CALLED);
  });

  it('does not move the 4 s per floor: the hold comes after the arrival', () => {
    expect(CONFIG.lift.secondsPerFloor).toBe(4);
    const lift = makeLift();
    lift.press(3, 2); // two floors of difference
    expect(lift.remaining).toBe(8);

    // 7.9 s: not arrived, however long the doors will hold afterwards.
    const before = run(lift, 7.9);
    expect(before.filter((s) => s.event === 'arrived')).toEqual([]);
    expect(lift.floor).toBe(1);

    // 8.0 s: arrived, and the arrival is the only event the ride reports.
    const at = run(lift, 0.2);
    expect(at.filter((s) => s.event === 'arrived')).toHaveLength(1);
    expect(lift.floor).toBe(3);
    expect(lift.state).toBe(LIFT_STATE.ARRIVED);
  });

  it('turns the hold off when doorHoldSeconds is 0: the doors stay open', () => {
    const config = { ...CONFIG, lift: { ...CONFIG.lift, doorHoldSeconds: 0 } };
    const lift = new Lift(config, { random: () => 0.99 });
    lift.press(2, 1);
    run(lift, 4.1 + CONFIG.lift.doorSeconds + 0.1);
    expect(lift.state).toBe(LIFT_STATE.DOORS_OPEN);
    run(lift, 5);
    expect(lift.state).toBe(LIFT_STATE.DOORS_OPEN);
  });

  it('tells the doors in the doorway to shut (the wiring reads the state)', () => {
    expect(gameSrc).toContain('this.lift.state === LIFT_STATE.DOORS_SHUT');
    expect(gameSrc).toContain("this.vfx.trigger('liftDoors', { open: false })");
    // and the prompt still offers the ride while the car is parked there
    expect(gameSrc).toContain('this.lift.isParkedAt(this.floorNumber)');
  });
});

/* ----------------------------------------------------------- 3. the flicker */

describe('Q16: the car light flickers once per floor', () => {
  it('has its numbers in the vfx defaults, and reads them through the config', () => {
    expect(VFX_DEFAULTS.liftLight).toBeTypeOf('object');
    expect(VFX_DEFAULTS.liftLight.seconds).toBeGreaterThan(0);
    const cfg = liftLightConfig(CONFIG);
    expect(cfg.seconds).toBe(VFX_DEFAULTS.liftLight.seconds);
    expect(liftLightConfig({ vfx: { liftLight: { seconds: 0.2 } } }).seconds).toBe(0.2);
  });

  it('is deterministic: the same floor always plays the same flicker', () => {
    for (const floor of [1, 2, 3, 4, 5]) {
      const a = liftLightPattern(floor);
      const b = liftLightPattern(floor);
      expect(a).toEqual(b);
      expect(a.length).toBe(liftLightConfig().steps);
      for (const level of a) {
        expect(level).toBeGreaterThanOrEqual(0);
        expect(level).toBeLessThan(1);
      }
    }
  });

  it('is seeded: a different seed is a different flicker, and floors differ', () => {
    const one = liftLightPattern(1);
    const two = liftLightPattern(2);
    expect(one).not.toEqual(two);
    const other = liftLightPattern(1, { ...liftLightConfig(), seed: 99 });
    expect(other).not.toEqual(one);
  });

  it('dips inside the window and is 1 outside it', () => {
    const cfg = liftLightConfig();
    expect(liftLightLevel(-1, 2, cfg)).toBe(1); // not running
    expect(liftLightLevel(cfg.seconds, 2, cfg)).toBe(1); // run out
    expect(liftLightLevel(cfg.seconds + 5, 2, cfg)).toBe(1);
    const dips = [];
    for (let t = 0; t < cfg.seconds; t += cfg.seconds / 40) dips.push(liftLightLevel(t, 2, cfg));
    expect(dips.length).toBeGreaterThan(0);
    expect(Math.min(...dips)).toBeLessThan(1);
    expect(Math.max(...dips)).toBeLessThanOrEqual(1);
  });

  it('runs from trigger() to the end of its window, then goes back to 1', () => {
    const light = buildLiftLight(CONFIG);
    expect(light.level).toBe(1);
    expect(light.active).toBe(false);

    light.trigger(3);
    expect(light.active).toBe(true);
    expect(light.floor).toBe(3);
    expect(light.level).toBeLessThan(1);

    let lowest = 1;
    for (let t = 0; t < light.seconds; t += 0.05) lowest = Math.min(lowest, light.update(0.05));
    expect(lowest).toBeLessThan(1);
    expect(light.active).toBe(false);
    expect(light.level).toBe(1);
  });

  it('is keyed to passing a floor: one flicker per boundary the counter ticks on', () => {
    const lift = makeLift();
    lift.press(4, 3);
    const boundaries = ticks(run(lift, 12.2));
    expect(boundaries).toEqual([2, 3, 4]);

    const light = buildLiftLight(CONFIG);
    const fired = [];
    for (const floor of boundaries) {
      light.trigger(floor);
      fired.push({ floor, level: light.level });
      // let this one run out before the next boundary
      for (let t = 0; t < light.seconds + 0.05; t += 0.05) light.update(0.05);
      expect(light.level).toBe(1);
    }
    expect(fired.map((f) => f.floor)).toEqual([2, 3, 4]);
    for (const f of fired) expect(f.level).toBeLessThan(1);
  });

  it('is raised from the floor tick the lift reports, and applied to the car light', () => {
    expect(gameSrc).toContain('if (liftStep.floorTick) this.liftFloorTick(liftStep.floorTick)');
    expect(gameSrc).toContain('this.liftLight.trigger(floor)');
    expect(gameSrc).toContain('this.world.setFloorIndicatorLight(level)');
    expect(gameSrc).toContain('this.updateLiftCounter(dt)');
  });
});

/* -------------------------------------------------------------- 4. the ding */

describe('Q16: the shaft ding is heard from the floor you left', () => {
  it('puts the arrival ding at the departure floor\'s shaft, not the car\'s floor', () => {
    const lift = makeLift();
    lift.press(2, 1); // floor 1 to floor 2
    const arrived = run(lift, 4.2).find((s) => s.event === 'arrived');
    expect(arrived).toBeTruthy();

    const from = shaftPosition(1, CONFIG);
    const to = shaftPosition(2, CONFIG);
    expect(from).not.toEqual(to); // the two floors' lift cells really differ
    expect(arrived.noise.x).toBe(from.x);
    expect(arrived.noise.z).toBe(from.z);
    expect(arrived.noise.x).not.toBe(to.x);
    expect(arrived.noise.radius).toBe(CONFIG.lift.arriveNoiseRadius);
    expect(arrived.noise.kind).toBe('ding');
    expect(lift.departureFloor).toBe(1);
    expect(lift.departureShaft()).toEqual(from);
  });

  it('is the same ding the shaft noise carries on that floor', () => {
    const lift = makeLift();
    lift.press(3, 2);
    const arrived = run(lift, 8.2).find((s) => s.event === 'arrived');
    const one = arrived.shaft.find((e) => e.floor === 1);
    expect(arrived.noise.x).toBe(one.x);
    expect(arrived.noise.z).toBe(one.z);
  });

  it('plays it positionally at that point, not at the player\'s ear', () => {
    expect(gameSrc).toContain("this.sound.play('lift_ding', { position: liftStep.noise })");
    expect(gameSrc).not.toContain("this.sound.play('lift_ding', { position: this.world.liftButton })");
  });

  it('reads the shaft off the night\'s own floors, so night 2 lands on its own lift cell', () => {
    const lift = makeLift({ floors: FLOORS_NIGHT_2 });
    lift.press(2, 1);
    const arrived = run(lift, 4.2).find((s) => s.event === 'arrived');
    const night2 = shaftPosition(1, CONFIG, FLOORS_NIGHT_2);
    expect(night2).not.toEqual(shaftPosition(1, CONFIG)); // the Annexe's floor 1 differs
    expect(arrived.noise.x).toBe(night2.x);
    expect(arrived.noise.z).toBe(night2.z);

    // ...and the lift's own shaft noise walks the same table
    expect(lift.shaftNoise().find((e) => e.floor === 1).x).toBe(night2.x);
    // the default is still night 1's building
    expect(shaftPosition(1, CONFIG)).toEqual(shaftPosition(1, CONFIG, FLOORS));
    // Game hands the lift the night being played
    expect(gameSrc).toContain('this.lift.setFloorTable(this.floors())');
  });

  it('says nothing extra: the departure floor is the floor the press was made on', () => {
    const lift = makeLift();
    lift.floor = 4;
    lift.state = LIFT_STATE.DOORS_OPEN;
    const press = lift.press(4, 4); // keycard 4: rides from 4 up to 5
    expect(press.accepted).toBe(true);
    expect(press.destination).toBe(5);
    expect(lift.departureFloor).toBe(4);
    const arrived = run(lift, 4.2).find((s) => s.event === 'arrived');
    const at = shaftPosition(4, CONFIG);
    expect(arrived.noise.x).toBe(at.x);
    expect(arrived.noise.z).toBe(at.z);
  });
});

/* ---------------------------------------------------------- 5. the readouts */

describe('Q16: the counter on the screen', () => {
  it('is in the string table, and nowhere hardcoded', () => {
    expect(STRINGS['hud.lift.counter']).toBe('LIFT {floor}');
    expect(fill(STRINGS['hud.lift.counter'], { floor: 2 })).toBe('LIFT 2');
    expect(hudSrc).not.toContain('LIFT {floor}');
    expect(html).not.toContain('LIFT {floor}');
  });

  it('is an element of the HUD strip, hidden while it is empty', () => {
    expect(html).toContain('id="lift-counter"');
    expect(html).toMatch(/id="lift-counter"[^>]*><\/span>/);
    expect(css).toMatch(/#lift-counter:empty \{[^}]*display: none/);
  });

  it('reads the floor the car is passing, and clears when the ride ends', async () => {
    const { Hud } = await import('../src/ui/Hud.js');
    const el = { textContent: '' };
    // The setter is the whole readout: give it the one element it writes to.
    const hud = { liftCounter: 0, liftCounterEl: el };
    const set = Hud.prototype.setLiftCounter.bind(hud);
    expect(el.textContent).toBe('');
    expect(hud.liftCounter).toBe(0);

    expect(set(2)).toBe(2);
    expect(el.textContent).toBe(fill(STRINGS['hud.lift.counter'], { floor: 2 }));
    expect(el.textContent).toBe('LIFT 2');

    expect(set(3)).toBe(3);
    expect(el.textContent).toBe('LIFT 3');

    expect(set(0)).toBe(0);
    expect(el.textContent).toBe(''); // empty, so the CSS keeps it off the screen
    expect(set(null)).toBe(0);
    expect(el.textContent).toBe('');
  });

  it('is driven by the lift\'s state every frame: only a travelling car shows it', () => {
    expect(gameSrc).toContain('this.hud.setLiftCounter(riding ? this.lift.counterFloor : 0)');
    expect(gameSrc).toContain("const riding = this.lift.state === LIFT_STATE.CALLED;");
  });

  it('redraws the panel above the door with the floor the car is passing', () => {
    const world = new World(new THREE.Scene(), FLOORS[3].map, {
      lift: FLOORS[3].lift,
      task: FLOORS[3].task,
      hides: FLOORS[3].hides,
    });
    expect(world.indicatorFloor).toBe(3);
    expect(world.setFloorIndicator(2)).toBe(2);
    expect(world.indicatorFloor).toBe(2);
    expect(world.setFloorIndicator(0)).toBe(2); // 0 is not a floor: nothing changes
    world.dispose();
  });

  it('draws the number onto the display\'s own canvas when there is a DOM', () => {
    const drawn = [];
    const ctx = {
      fillRect() {}, strokeRect() {}, fillText: (text) => drawn.push(text),
      set fillStyle(_v) {}, set strokeStyle(_v) {}, set lineWidth(_v) {},
      set font(_v) {}, set textAlign(_v) {}, set textBaseline(_v) {},
    };
    const canvas = { width: 0, height: 0, getContext: () => ctx };
    const previous = globalThis.document;
    globalThis.document = { createElement: () => canvas };
    try {
      const world = new World(new THREE.Scene(), FLOORS[3].map, {
        lift: FLOORS[3].lift,
        task: FLOORS[3].task,
        hides: FLOORS[3].hides,
      });
      // Q17: the monitor screens and the noticeboard are canvas textures too,
      // and they draw on this same stub context while the floor is built — the
      // indicator's number is the FIRST thing written, and the counter is the
      // only thing written again when the car passes a floor.
      expect(drawn[0]).toBe('3');
      const afterBuild = drawn.length;
      world.setFloorIndicator(2);
      expect(drawn).toHaveLength(afterBuild + 1);
      expect(drawn[drawn.length - 1]).toBe('2');
      world.dispose();
    } finally {
      if (previous === undefined) delete globalThis.document;
      else globalThis.document = previous;
    }
  });

  it('dims the car\'s own light with the flicker and puts it back at 1', () => {
    const world = new World(new THREE.Scene(), FLOORS[3].map, {
      lift: FLOORS[3].lift,
      task: FLOORS[3].task,
      hides: FLOORS[3].hides,
    });
    const material = world.floorIndicator.material;
    const base = material.emissiveIntensity;
    expect(base).toBeGreaterThan(0);

    expect(world.setFloorIndicatorLight(0.5)).toBeCloseTo(base * 0.5, 10);
    expect(material.emissiveIntensity).toBeCloseTo(base * 0.5, 10);
    world.setFloorIndicatorLight(0);
    expect(material.emissiveIntensity).toBe(0);
    world.setFloorIndicatorLight(1);
    expect(material.emissiveIntensity).toBe(base); // exactly what the look pass set
    world.setFloorIndicatorLight(4); // clamped, never brighter than the look pass
    expect(material.emissiveIntensity).toBe(base);
    world.dispose();
  });
});

/* --------------------------------------------- 6. the wiring, read from source */

describe('Q16: the ride in the wiring', () => {
  it('the counter and the flicker are one call, from the lift\'s floor tick', () => {
    expect(gameSrc).toContain('liftFloorTick(floor)');
    expect(gameSrc).toContain('this.world.setFloorIndicator(floor)');
    expect(gameSrc).toContain('buildLiftLight(CONFIG)');
  });

  it('the ride itself is still the lift\'s: 4 s per floor, unchanged', () => {
    expect(CONFIG.lift.secondsPerFloor).toBe(4);
    const lift = makeLift();
    lift.press(5, 4);
    expect(lift.remaining).toBe(4 * CONFIG.lift.secondsPerFloor);
    expect(lift.remaining).toBe(16);
  });

  it('the lift still exports the state machine the rest of the game reads', () => {
    expect(LIFT_STATE.IDLE).toBe('idle');
    expect(LIFT_STATE.CALLED).toBe('called');
    expect(LIFT_STATE.ARRIVED).toBe('arrived');
    expect(LIFT_STATE.DOORS_OPEN).toBe('doors open');
    expect(LIFT_STATE.DOORS_SHUT).toBe('doors shut');
    // Game's own lift prompt still reads the state names it always did.
    expect(Game.prototype.updateLiftPrompt).toBeTypeOf('function');
    expect(gameSrc).toContain("state === 'called' || state === 'arrived'");
  });
});
