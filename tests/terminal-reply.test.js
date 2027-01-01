import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../src/config.js';
import { createTaskSystem, TASK_STATE, TASK_ORDER } from '../src/systems/TaskSystem.js';
import { Game } from '../src/core/Game.js';
import { Clock } from '../src/systems/Clock.js';
import { NoiseField } from '../src/player/NoiseField.js';

const TERMINAL = CONFIG.task.terminalId;
const FAR = { x: 21, z: 27 }; // the terminal on floor 1, far from floor 5's pad
const DT = 0.1;

/** Walk to the task object, work it, then file it at the terminal. */
function fileNextTask(sys, config = CONFIG) {
  const task = sys.task;
  // ANNOUNCED -> AVAILABLE: stand at the object.
  sys.update(DT, { playerPos: task.origin, holding: false, targetId: null });
  // Hold on the object until the job is done.
  let done = false;
  for (let t = 0; t < 400 && !done; t++) {
    const r = sys.update(DT, { playerPos: task.origin, holding: true, targetId: task.object });
    done = r.event === 'complete';
  }
  if (!done) throw new Error(`task ${task.id} never completed`);
  // Hold at the terminal until it is filed.
  let filed = false;
  for (let t = 0; t < 400 && !filed; t++) {
    const r = sys.update(DT, { playerPos: FAR, holding: true, targetId: TERMINAL });
    filed = r.event === 'filed';
  }
  if (!filed) throw new Error(`task ${task.id} never filed`);
  // Let go of the terminal: the next email arrives.
  sys.update(DT, { playerPos: FAR, holding: false, targetId: null });
  return sys;
}

/** A task system with the first `n` jobs filed, standing on the next one. */
function atJob(n, config = CONFIG, options = {}) {
  const sys = createTaskSystem(config, options);
  for (let i = 0; i < n; i++) fileNextTask(sys, config);
  return sys;
}

/** Hold E at the terminal for `seconds`, collecting the events it reports. */
function holdTerminal(sys, seconds, dt = DT) {
  const events = [];
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    const r = sys.update(dt, { playerPos: FAR, holding: true, targetId: TERMINAL });
    if (r.event) events.push(r.event);
  }
  return events;
}

describe('twist 3 — the reply to the blank sender', () => {
  it('is offered only while index === 4 && state === ANNOUNCED', () => {
    const sys = atJob(4);
    expect(sys.index).toBe(4);
    expect(sys.state).toBe(TASK_STATE.ANNOUNCED);
    expect(sys.canReply).toBe(true);

    // Before the fifth email arrives it is not offered.
    const early = atJob(3);
    expect(early.index).toBe(3);
    expect(early.state).toBe(TASK_STATE.ANNOUNCED);
    expect(early.canReply).toBe(false);

    // Once the job on floor 5 is under way it is gone.
    const working = atJob(4);
    working.update(DT, { playerPos: working.task.origin, holding: false, targetId: null });
    expect(working.state).toBe(TASK_STATE.AVAILABLE);
    expect(working.canReply).toBe(false);

    // And with the job done but not yet filed it is not a reply that is wanted.
    const done = atJob(4);
    done.update(DT, { playerPos: done.task.origin, holding: false, targetId: null });
    for (let t = 0; t < 400 && done.state !== TASK_STATE.COMPLETE; t++) {
      done.update(DT, { playerPos: done.task.origin, holding: true, targetId: done.task.object });
    }
    expect(done.state).toBe(TASK_STATE.COMPLETE);
    expect(done.canReply).toBe(false);
  });

  it('a 1.5 s hold on the terminal emits replied once', () => {
    const sys = atJob(4);
    expect(CONFIG.task.replyHoldSeconds).toBe(1.5);
    // 1.4 s is not enough, and it is not remembered if you let go.
    expect(holdTerminal(sys, 1.4)).toEqual([]);
    expect(sys.canReply).toBe(true);
    expect(sys.replied).toBe(false);
    // Letting go starts the hold again.
    sys.update(DT, { playerPos: FAR, holding: false, targetId: null });
    expect(holdTerminal(sys, 1.0)).toEqual([]);
    // Hold through it and it fires.
    const events = holdTerminal(sys, 1.5);
    expect(events).toEqual(['replied']);
    expect(sys.replied).toBe(true);
    expect(sys.canReply).toBe(false);
    // It never fires twice.
    expect(holdTerminal(sys, 3)).toEqual([]);
  });

  it('does not fire while the player holds the terminal but is not in the fifth email', () => {
    const sys = atJob(2);
    expect(holdTerminal(sys, 5)).toEqual([]);
    expect(sys.replied).toBe(false);
  });

  it('costs exactly 20 game minutes and makes one 18 m noise at the terminal', () => {
    expect(CONFIG.clock.replyPenalty).toBe(20);
    expect(CONFIG.task.replyNoiseRadius).toBe(18);

    const game = Object.create(Game.prototype);
    game.flags = { seenNotice: false, readRecord: false, replied: false };
    game.clock = new Clock();
    game.noise = new NoiseField(CONFIG.noise.decayPerSecond, 1);
    game.email = null;
    game.events = { emit() {} };

    const before = game.clock.minutes;
    const cost = Game.prototype.sendReply.call(game);
    expect(game.clock.minutes - before).toBe(20);
    expect(cost.minutes).toBe(20);
    expect(game.flags.replied).toBe(true);
    // One loud event, at the terminal, 18 m.
    expect(game.noise.levelOn(1)).toBe(18);
    expect(game.noise.originOn(1)).toEqual({ x: CONFIG.props.terminal.x, z: CONFIG.props.terminal.z });
    // A second call cannot charge twice.
    const again = Game.prototype.sendReply.call(game);
    expect(again.alreadyReplied).toBe(true);
    expect(game.clock.minutes - before).toBe(20);
  });

  it('a night with no reply never sets the flag and still reaches five filed', () => {
    const sys = createTaskSystem(CONFIG);
    let filed = 0;
    for (let i = 0; i < 5; i++) {
      const task = sys.task;
      sys.update(DT, { playerPos: task.origin, holding: false, targetId: null });
      for (let t = 0; t < 400 && sys.state !== TASK_STATE.COMPLETE; t++) {
        sys.update(DT, { playerPos: task.origin, holding: true, targetId: task.object });
      }
      for (let t = 0; t < 400 && sys.state !== TASK_STATE.FILED; t++) {
        const r = sys.update(DT, { playerPos: FAR, holding: true, targetId: TERMINAL });
        if (r.event === 'filed') filed += 1;
      }
      sys.update(DT, { playerPos: FAR, holding: false, targetId: null });
    }
    expect(filed).toBe(5);
    expect(sys.index).toBe(4);
    expect(sys.state).toBe(TASK_STATE.FILED);
    expect(sys.replied).toBe(false);
    expect(sys.canReply).toBe(false);
  });

  it('a night with the reply still files all five afterwards', () => {
    const sys = atJob(4);
    expect(holdTerminal(sys, 1.5)).toEqual(['replied']);
    expect(sys.replied).toBe(true);
    // The fifth field is still signed, filed, and the night completes.
    const task = sys.task;
    sys.update(DT, { playerPos: task.origin, holding: false, targetId: null });
    for (let t = 0; t < 400 && sys.state !== TASK_STATE.COMPLETE; t++) {
      sys.update(DT, { playerPos: task.origin, holding: true, targetId: task.object });
    }
    expect(sys.state).toBe(TASK_STATE.COMPLETE);
    let filed = false;
    for (let t = 0; t < 400 && !filed; t++) {
      const r = sys.update(DT, { playerPos: FAR, holding: true, targetId: TERMINAL });
      filed = r.event === 'filed';
    }
    expect(filed).toBe(true);
    expect(sys.index).toBe(4);
    expect(TASK_ORDER.length).toBe(5);
  });

  it('the prompt and the flag are wired in one place each', () => {
    const gameSrc = readFileSync(new URL('../src/core/Game.js', import.meta.url).pathname, 'utf8');
    expect(gameSrc).toContain("if (result.event === 'replied') this.sendReply()");
    expect(gameSrc).toContain("if (this.tasks.canReply) return STRINGS['hud.terminal.reply'] ?? ''");
    expect(gameSrc).toContain("if (this.tasks.replied) return STRINGS['hud.terminal.replied'] ?? ''");
    expect(gameSrc).toContain('this.clock.advance(CONFIG.clock.replyPenalty)');
    expect(gameSrc).toContain('this.noise.emit(CONFIG.task.replyNoiseRadius, at.x, at.z)');
    // The prompt is only read at the terminal.
    expect(gameSrc).toContain('if (target.id === CONFIG.task.terminalId)');
  });
});
