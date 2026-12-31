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

// --- M2: the five tasks, in order -----------------------------------------

const FIVE = [
  { id: 'printer', floor: 2, holdSeconds: 4, noiseRadius: 14, reward: 'report page 1', breakable: false, keycard: 1 },
  { id: 'file', floor: 2, holdSeconds: 3, noiseRadius: 5, reward: 'keycard 2', breakable: false, keycard: 2 },
  { id: 'stamp', floor: 3, holdSeconds: 2, noiseRadius: 6, reward: 'keycard 3', breakable: false, keycard: 3 },
  { id: 'server', floor: 4, holdSeconds: 10, noiseRadius: 9, reward: 'keycard 4', breakable: true, keycard: 4 },
  { id: 'signature', floor: 5, holdSeconds: 3, noiseRadius: 5, reward: 'the exit', breakable: false, keycard: 0 },
];

/** Where the current task's object stands. */
function at(task) {
  const { x, z } = task.task.origin;
  return { x, z };
}

/** Announce, hold to complete, then file at the terminal. */
function fileTask(task) {
  const pos = at(task);
  const objectId = task.task.object;
  task.update(DT, { playerPos: pos, holding: false, targetId: null });
  expect(task.state).toBe('available');

  for (let t = 0; t <= task.task.holdSeconds + 1 && task.state !== 'complete'; t += DT) {
    task.update(DT, { playerPos: pos, holding: true, targetId: objectId });
  }
  expect(task.state).toBe('complete');

  const event = stepUntilEvent(task, { playerPos: pos, holding: true, targetId: CONFIG.task.terminalId });
  expect(event).toBe('filed');
}

/** Release the terminal and let the next email arrive. */
function unlockNext(task) {
  const { event } = task.update(DT, { playerPos: FAR, holding: false, targetId: null });
  expect(event).toBe('unlocked');
  expect(task.state).toBe('announced');
}

function reachTask(task, index) {
  while (task.index < index) {
    fileTask(task);
    unlockNext(task);
  }
}

describe('TaskSystem - five tasks', () => {
  it('unlocks the five tasks in order, one per filed task', () => {
    const task = createTaskSystem(CONFIG);
    expect(task.totalTasks).toBe(5);
    expect(task.taskId).toBe('printer');

    const seen = [];
    for (let i = 0; i < FIVE.length; i++) {
      seen.push(task.taskId);
      fileTask(task);
      if (i < FIVE.length - 1) unlockNext(task);
    }
    expect(seen).toEqual(['printer', 'file', 'stamp', 'server', 'signature']);
    expect(task.index).toBe(4);
    // the last task stays filed: there is no sixth email
    expect(task.state).toBe('filed');
    expect(task.update(DT, { playerPos: FAR, holding: false, targetId: null }).event).toBe(null);
  });

  it('does not let a later task be worked before its turn', () => {
    const task = createTaskSystem(CONFIG);
    const fileOrigin = task.tasks[1].origin;
    step(task, 0.5, { playerPos: fileOrigin, holding: true, targetId: 'file' });
    expect(task.taskId).toBe('printer');
    expect(task.state).toBe('announced');

    // file the printer, unlock the file, and now the file works
    fileTask(task);
    unlockNext(task);
    expect(task.taskId).toBe('file');
    task.update(DT, { playerPos: task.task.origin, holding: false, targetId: null });
    step(task, 0.2, { playerPos: task.task.origin, holding: true, targetId: 'file' });
    expect(task.state).toBe('in progress');
  });

  it('gives each task its own hold, noise, reward and breakable flag', () => {
    const task = createTaskSystem(CONFIG);
    for (let i = 0; i < FIVE.length; i++) {
      const want = FIVE[i];
      expect(task.taskId).toBe(want.id);
      expect(task.task.floor).toBe(want.floor);
      expect(task.task.holdSeconds).toBe(want.holdSeconds);
      expect(task.task.noiseRadius).toBe(want.noiseRadius);
      expect(task.task.reward).toBe(want.reward);
      expect(task.task.breakable).toBe(want.breakable);
      expect(task.task.keycard).toBe(want.keycard);
      // the same numbers through the live getters
      expect(task.holdSeconds).toBe(want.holdSeconds);
      expect(task.noiseRadius).toBe(want.noiseRadius);
      expect(task.reward).toBe(want.reward);
      expect(task.breakable).toBe(want.breakable);
      if (i < FIVE.length - 1) {
        fileTask(task);
        unlockNext(task);
      }
    }
  });

  it('keeps the printer numbers exactly as M1 shipped them', () => {
    const printer = createTaskSystem(CONFIG).tasks[0];
    expect(printer.holdSeconds).toBe(CONFIG.task.printer.holdSeconds);
    expect(printer.noiseRadius).toBe(CONFIG.task.printer.noiseRadius);
    expect(printer.warmupSeconds).toBe(CONFIG.task.printer.warmupSeconds);
    expect(printer.dropSeconds).toBe(CONFIG.task.printer.dropSeconds);
    expect(printer.pickupNoise).toBe(CONFIG.task.printer.pickupNoise);
    expect(printer.reward).toBe(CONFIG.task.printer.reward);
    expect(printer.origin.x).toBe(CONFIG.props.printer.x);
    expect(printer.origin.z).toBe(CONFIG.props.printer.z);
  });

  it('every filing adds 40 game minutes and one keycard level', () => {
    const task = createTaskSystem(CONFIG);
    const clock = new Clock(CONFIG.clock);
    const start = clock.minutes;

    for (let i = 0; i < FIVE.length; i++) {
      fileTask(task);
      clock.advance(task.clockJump);
      expect(task.clockJump).toBe(40);
      expect(clock.minutes - start).toBeCloseTo(40 * (i + 1), 6);
      expect(task.keycardLevel).toBe(Math.min(i + 1, 4));
      if (i < FIVE.length - 1) unlockNext(task);
    }
  });

  it('holds a progress ring per task, scaled by that task hold', () => {
    const task = createTaskSystem(CONFIG);
    fileTask(task);
    unlockNext(task);
    const pos = task.task.origin;
    task.update(DT, { playerPos: pos, holding: false, targetId: null });
    step(task, 1.5, { playerPos: pos, holding: true, targetId: 'file' });
    expect(task.progress).toBeGreaterThan(0.45);
    expect(task.progress).toBeLessThan(0.55);
  });
});

describe('TaskSystem - the server hold', () => {
  it('is breakable: letting go drops it back to available with no progress', () => {
    const task = createTaskSystem(CONFIG);
    reachTask(task, 3);
    expect(task.taskId).toBe('server');
    expect(task.breakable).toBe(true);

    const pos = task.task.origin;
    task.update(DT, { playerPos: pos, holding: false, targetId: null });
    step(task, 5, { playerPos: pos, holding: true, targetId: 'server' });
    expect(task.state).toBe('in progress');
    expect(task.progress).toBeCloseTo(0.5, 1);

    task.update(DT, { playerPos: pos, holding: false, targetId: null });
    expect(task.state).toBe('available');
    expect(task.progress).toBe(0);

    // and it has to be held for the full 10 s in one go
    step(task, 9.5, { playerPos: pos, holding: true, targetId: 'server' });
    expect(task.state).toBe('in progress');
    step(task, 1, { playerPos: pos, holding: true, targetId: 'server' });
    expect(task.state).toBe('complete');
  });

  it('beeps every 2 s while the copy runs', () => {
    const task = createTaskSystem(CONFIG);
    reachTask(task, 3);
    const pos = task.task.origin;
    task.update(DT, { playerPos: pos, holding: false, targetId: null });

    const beeps = [];
    let elapsed = 0;
    while (task.state !== 'complete' && elapsed < 12) {
      const { event } = task.update(DT, { playerPos: pos, holding: true, targetId: 'server' });
      elapsed += DT;
      if (event === 'beep') beeps.push(elapsed);
    }
    expect(task.state).toBe('complete');
    expect(beeps.length).toBe(4);
    beeps.forEach((t, i) => expect(t).toBeCloseTo(2 * (i + 1), 1));
  });

  it('the printer hold still commits at 0.5 s and cannot be broken', () => {
    const task = createTaskSystem(CONFIG);
    const pos = task.task.origin;
    task.update(DT, { playerPos: pos, holding: false, targetId: null });
    step(task, 0.7, { playerPos: pos, holding: true, targetId: 'printer' });
    expect(task.committed).toBe(true);
    task.update(DT, { playerPos: pos, holding: false, targetId: null });
    expect(task.state).toBe('in progress');
  });
});
