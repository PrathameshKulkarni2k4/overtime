import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { createTaskSystem } from '../src/systems/TaskSystem.js';
import { Interact } from '../src/player/Interact.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { Clock } from '../src/systems/Clock.js';

const DT = 1 / 60;
const PRINTER = CONFIG.props.printer;
const NEAR = { x: PRINTER.x + 1, z: PRINTER.z };
const FAR = { x: 1, z: 1 };

function step(task, seconds, ctx) {
  for (let t = 0; t < seconds; t += DT) task.update(DT, ctx);
}

function stepUntilEvent(task, ctx, maxSeconds = 10) {
  for (let t = 0; t < maxSeconds; t += DT) {
    const { event } = task.update(DT, ctx);
    if (event) return event;
  }
  return null;
}

function makeInteract(noise) {
  const item = {
    id: CONFIG.task.printer.id,
    x: PRINTER.x,
    z: PRINTER.z,
    holdSeconds: CONFIG.task.printer.holdSeconds,
    noiseRadius: CONFIG.task.printer.noiseRadius,
    warmupSeconds: CONFIG.task.printer.warmupSeconds,
    dropSeconds: CONFIG.task.printer.dropSeconds,
    pickupNoise: CONFIG.task.printer.pickupNoise,
  };
  return new Interact(new THREE.Scene(), [item], noise);
}

describe('TaskSystem', () => {
  it('walks announced -> available -> in progress -> complete -> filed', () => {
    const task = createTaskSystem(CONFIG);
    expect(task.state).toBe('announced');

    step(task, 0.2, { playerPos: FAR, holding: false, targetId: null });
    expect(task.state).toBe('announced');

    task.update(DT, { playerPos: NEAR, holding: false, targetId: null });
    expect(task.state).toBe('available');

    step(task, 0.2, { playerPos: NEAR, holding: true, targetId: 'printer' });
    expect(task.state).toBe('in progress');

    step(task, CONFIG.task.printer.holdSeconds, { playerPos: NEAR, holding: true, targetId: 'printer' });
    expect(task.state).toBe('complete');

    step(task, CONFIG.task.fileHoldSeconds + 0.2, { playerPos: NEAR, holding: true, targetId: 'terminal' });
    expect(task.state).toBe('filed');
  });

  it('cancels a hold released during the warm-up', () => {
    const task = createTaskSystem(CONFIG);
    task.update(DT, { playerPos: NEAR, holding: false, targetId: null });
    step(task, 0.3, { playerPos: NEAR, holding: true, targetId: 'printer' });
    expect(task.state).toBe('in progress');
    expect(task.committed).toBe(false);

    task.update(DT, { playerPos: NEAR, holding: false, targetId: null });
    expect(task.state).toBe('available');
  });

  it('cannot cancel a hold after the warm-up', () => {
    const task = createTaskSystem(CONFIG);
    task.update(DT, { playerPos: NEAR, holding: false, targetId: null });
    step(task, 0.6, { playerPos: NEAR, holding: true, targetId: 'printer' });
    expect(task.committed).toBe(true);

    task.update(DT, { playerPos: NEAR, holding: false, targetId: null });
    expect(task.state).toBe('in progress');

    step(task, CONFIG.task.printer.holdSeconds, { playerPos: FAR, holding: false, targetId: null });
    expect(task.state).toBe('complete');
  });

  it('filing advances the clock 40 minutes and the keycard level by 1', () => {
    const task = createTaskSystem(CONFIG);
    const clock = new Clock(CONFIG.clock);
    task.update(DT, { playerPos: NEAR, holding: false, targetId: null });
    step(task, CONFIG.task.printer.holdSeconds + 0.2, { playerPos: NEAR, holding: true, targetId: 'printer' });
    expect(task.state).toBe('complete');

    const before = clock.minutes;
    const event = stepUntilEvent(task, { playerPos: NEAR, holding: true, targetId: 'terminal' });
    expect(event).toBe('filed');
    clock.advance(task.clockJump);
    expect(clock.minutes - before).toBeCloseTo(40, 6);
    expect(task.keycardLevel).toBe(1);
  });
});

describe('Interact', () => {
  it('pulses 5 m noise while working and 14 m once the printer is committed', () => {
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const interact = makeInteract(noise);

    for (let t = 0; t < 0.3; t += DT) interact.update(DT, { playerPos: NEAR, holding: true });
    expect(noise.level).toBe(5);
    expect(CONFIG.interact.workNoise).toBe(5);

    for (let t = 0; t < 0.4; t += DT) interact.update(DT, { playerPos: NEAR, holding: true });
    expect(noise.level).toBe(14);
    expect(CONFIG.task.printer.noiseRadius).toBe(14);
  });

  it('cancels before 0.5 s and cannot cancel after it', () => {
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const interact = makeInteract(noise);
    const done = vi.fn();
    interact.onComplete = done;

    for (let t = 0; t < 0.3; t += DT) interact.update(DT, { playerPos: NEAR, holding: true });
    interact.update(DT, { playerPos: NEAR, holding: false });
    expect(interact.working).toBe(false);
    expect(interact.ring.visible).toBe(false);

    for (let t = 0; t < 0.7; t += DT) interact.update(DT, { playerPos: NEAR, holding: true });
    expect(interact.committed).toBe(true);

    // released, and walking away: the job still runs and still makes its noise
    for (let t = 0; t < 1; t += DT) interact.update(DT, { playerPos: FAR, holding: false });
    expect(done).not.toHaveBeenCalled();
    expect(noise.level).toBe(14);

    for (let t = 0; t < 4; t += DT) interact.update(DT, { playerPos: FAR, holding: false });
    expect(done).toHaveBeenCalledTimes(1);
    expect(interact.working).toBe(false);
  });

  it('drops the page at 4.6 s with a 2 m noise event', () => {
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const radii = [];
    const emit = noise.emit.bind(noise);
    noise.emit = (radius, x, z) => {
      radii.push(radius);
      emit(radius, x, z);
    };
    const interact = makeInteract(noise);
    let done = 0;
    interact.onComplete = () => {
      done += 1;
    };

    for (let t = 0; t < 4.5; t += DT) interact.update(DT, { playerPos: NEAR, holding: true });
    expect(done).toBe(0);

    let elapsed = 4.5;
    while (done === 0 && elapsed < 6) {
      interact.update(DT, { playerPos: NEAR, holding: true });
      elapsed += DT;
    }
    expect(done).toBe(1);
    expect(elapsed).toBeGreaterThan(CONFIG.task.printer.holdSeconds);
    expect(elapsed).toBeCloseTo(CONFIG.task.printer.dropSeconds, 1);
    expect(radii[radii.length - 1]).toBe(CONFIG.task.printer.pickupNoise);
    expect(CONFIG.task.printer.pickupNoise).toBe(2);
  });

  it('shows the progress ring only while working', () => {
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const interact = makeInteract(noise);
    expect(interact.ring.visible).toBe(false);
    for (let t = 0; t < 0.3; t += DT) interact.update(DT, { playerPos: NEAR, holding: true });
    expect(interact.ring.visible).toBe(true);
    expect(interact.progress).toBeGreaterThan(0);
    interact.update(DT, { playerPos: NEAR, holding: false });
    expect(interact.ring.visible).toBe(false);
  });
});

describe('Clock.advance', () => {
  it('adds game minutes and clamps at 9:00 am', () => {
    const clock = new Clock(CONFIG.clock);
    const start = clock.minutes;
    clock.advance(CONFIG.clock.caughtPenalty);
    expect(clock.minutes - start).toBeCloseTo(20, 6);
    clock.advance(1e6);
    expect(clock.done).toBe(true);
  });
});
