import { CONFIG } from '../config.js';
import { STRINGS } from '../ui/strings.js';
import { FLOOR_2_META } from '../world/layouts/floor2.js';
import { FLOOR_3_META } from '../world/layouts/floor3.js';
import { FLOOR_4_META } from '../world/layouts/floor4.js';
import { FLOOR_5_META } from '../world/layouts/floor5.js';

/** The five task states, in order. */
export const TASK_STATE = {
  ANNOUNCED: 'announced',
  AVAILABLE: 'available',
  IN_PROGRESS: 'in progress',
  COMPLETE: 'complete',
  FILED: 'filed',
};

/** The five tasks, in the order their emails arrive. One per floor. */
export const TASK_ORDER = ['printer', 'file', 'stamp', 'server', 'signature'];

/**
 * Module defaults for the five tasks; `config.task.<id>` overrides any key of
 * its own task, so the printer still comes from src/config.js unchanged.
 * M1's config.js only describes the printer: see the M2 report for the keys
 * to promote into it.
 */
const TASK_DEFAULTS = {
  printer: { floor: 2, object: 'printer', holdSeconds: 4, noiseRadius: 14, warmupSeconds: 0.5, dropSeconds: 4.6, pickupNoise: 2, reward: 'report page 1', keycard: 1, breakable: false, beepSeconds: 0 },
  file: { floor: 2, object: 'file', holdSeconds: 3, noiseRadius: 5, warmupSeconds: 0.5, reward: 'keycard 2', keycard: 2, breakable: false, beepSeconds: 0 },
  stamp: { floor: 3, object: 'stamp', holdSeconds: 2, noiseRadius: 6, warmupSeconds: 0.5, reward: 'keycard 3', keycard: 3, breakable: false, beepSeconds: 0 },
  server: { floor: 4, object: 'server', holdSeconds: 10, noiseRadius: 9, warmupSeconds: 0, reward: 'keycard 4', keycard: 4, breakable: true, beepSeconds: 2 },
  signature: { floor: 5, object: 'signature', holdSeconds: 3, noiseRadius: 5, warmupSeconds: 0.5, reward: 'the exit', keycard: 0, breakable: false, beepSeconds: 0 },
};

/** A floor meta's task cell in world metres ((cx + 0.5) * cell, as World.center). */
const cellCentre = (meta) => ({ x: (meta.task.cx + 0.5) * CONFIG.cell, z: (meta.task.cz + 0.5) * CONFIG.cell });

/**
 * Where each task's object stands, in world metres: the task cell of the floor
 * layout that carries it, so the origin the task system announces and checks is
 * the cell the object is built on. The printer is floor 1's (Props,
 * CONFIG.props.printer); `config.props.<object>` still wins for any task.
 */
const ORIGIN_DEFAULTS = {
  printer: { x: CONFIG.props.printer.x, z: CONFIG.props.printer.z },
  file: cellCentre(FLOOR_2_META), stamp: cellCentre(FLOOR_3_META),
  server: cellCentre(FLOOR_4_META), signature: cellCentre(FLOOR_5_META),
};

/** Objective lines for tasks 2-5: STRINGS has no key for them yet. */
const OBJECTIVE_DEFAULTS = {
  file: 'Find your file in the HR archive',
  stamp: 'Stamp the expense sheet at the finance desk',
  server: 'Copy the report to the server',
  signature: 'Get the final signature from the corner office',
};

function resolveTask(config, id, night = 0) {
  const override = (config.task && config.task[id]) || {};
  const merged = { id, ...TASK_DEFAULTS[id], ...override };
  // The second night (twists.md 5): field 5 is already signed, so the
  // signature hold is 1 s instead of 3.
  if (id === 'signature' && night >= 1 && typeof config.task.signatureHoldNight2 === 'number') {
    merged.holdSeconds = config.task.signatureHoldNight2;
  }
  const origin = (config.props && config.props[merged.object]) || ORIGIN_DEFAULTS[merged.object];
  return { ...merged, origin: { x: origin.x, z: origin.z } };
}

function objectiveFor(config, id) {
  const custom = config.task && config.task.objectives && config.task.objectives[id];
  if (custom) return custom;
  return STRINGS[`objective.${id}`] || OBJECTIVE_DEFAULTS[id];
}

/**
 * Build the task state machine for the five M2 tasks. Pure: no three.js, no
 * DOM, no clock — the caller applies the events it returns.
 * @param {object} [config] the CONFIG object (or a test double of it)
 * @param {{night?: number}} [options] night: the remembered night count
 */
export function createTaskSystem(config = CONFIG, options = {}) {
  const night = Number(options.night) || 0;
  const tasks = TASK_ORDER.map((id) => resolveTask(config, id, night));
  const { terminalId, announceRadius, fileHoldSeconds } = config.task;
  // Twist 3 (twists.md 3): the reply to the blank sender, offered at the
  // terminal once the fifth email is the one on the table.
  const replyHoldSeconds = Number(config.task.replyHoldSeconds) || 0;
  const replyIndex = tasks.length - 1;

  let index = 0; // the task the player is on
  let filed = 0; // how many tasks are behind them
  let state = TASK_STATE.ANNOUNCED;
  let hold = 0;
  let beepTimer = 0;
  let committed = false;
  let fileHold = 0;
  let replyHold = 0;
  let replied = false;

  const current = () => tasks[index];

  function reset() {
    hold = 0; beepTimer = 0; committed = false; fileHold = 0;
  }

  /** True while the terminal offers the reply: four jobs filed, no job waiting. */
  function canReply() {
    return replyHoldSeconds > 0 && !replied && index === replyIndex && state === TASK_STATE.ANNOUNCED;
  }

  /** One fixed step of the hold. Returns 'complete', 'beep' or null. */
  function work(dt, onObject) {
    const task = current();
    if (task.breakable) {
      // A breakable hold is dropped the moment the player lets go.
      if (!onObject) {
        state = TASK_STATE.AVAILABLE;
        reset();
        return null;
      }
      hold += dt;
    } else if (onObject) {
      hold += dt;
      if (hold >= task.warmupSeconds) committed = true;
    } else if (committed) {
      hold += dt; // the job runs to the end once it has warmed up
    } else {
      state = TASK_STATE.AVAILABLE; // released during the warm-up: cancelled
      hold = 0;
      return null;
    }

    let beep = false;
    if (task.beepSeconds > 0 && onObject) {
      beepTimer += dt;
      if (beepTimer >= task.beepSeconds) { beepTimer -= task.beepSeconds; beep = true; }
    }

    if (hold < task.holdSeconds) return beep ? 'beep' : null;
    reset();
    state = TASK_STATE.COMPLETE;
    return 'complete';
  }

  /**
   * Advance the task one fixed step.
   * @param {number} dt seconds
   * @param {{playerPos: {x:number,z:number}, holding: boolean, targetId: string|null}} ctx
   * @returns {{event: string|null}} 'complete', 'beep', 'filed' or 'unlocked'
   */
  function update(dt, { playerPos, holding, targetId }) {
    const task = current();
    const onObject = holding && targetId === task.object;
    const onTerminal = holding && targetId === terminalId;

    switch (state) {
      case TASK_STATE.ANNOUNCED: {
        // Twist 3: while the fifth email is on the table and no job is waiting
        // to be filed, the terminal offers a second action. It has its own
        // hold timer and fires once.
        if (index === replyIndex && !replied && replyHoldSeconds > 0) {
          if (onTerminal) {
            replyHold += dt;
            if (replyHold >= replyHoldSeconds) {
              replyHold = 0;
              replied = true;
              return { event: 'replied' };
            }
          } else if (replyHold !== 0) {
            replyHold = 0;
          }
        }
        const d = Math.hypot(playerPos.x - task.origin.x, playerPos.z - task.origin.z);
        if (d > announceRadius) return { event: null };
        state = TASK_STATE.AVAILABLE;
        return { event: null };
      }
      case TASK_STATE.AVAILABLE:
        if (onObject) { state = TASK_STATE.IN_PROGRESS; reset(); }
        return { event: null };
      case TASK_STATE.IN_PROGRESS:
        return { event: work(dt, onObject) };
      case TASK_STATE.COMPLETE:
        if (!onTerminal) { fileHold = 0; return { event: null }; }
        fileHold += dt;
        if (fileHold < fileHoldSeconds) return { event: null };
        fileHold = 0;
        state = TASK_STATE.FILED;
        filed = index + 1;
        return { event: 'filed' };
      case TASK_STATE.FILED:
        // Still holding the terminal: the filing is not over yet.
        if (onTerminal) return { event: null };
        // The next email arrives: the next task unlocks, in order.
        if (index >= tasks.length - 1) return { event: null };
        index += 1;
        state = TASK_STATE.ANNOUNCED;
        reset();
        return { event: 'unlocked' };
      default:
        return { event: null };
    }
  }

  return {
    update,
    get state() { return state; },
    /** The task the player is on, with its numbers. */
    get task() { return current(); },
    get taskId() { return current().id; },
    get index() { return index; },
    get totalTasks() { return tasks.length; },
    get tasks() { return tasks; },
    /** The HUD objective line for the current state. */
    get objectiveText() {
      if (state === TASK_STATE.FILED) {
        return index < tasks.length - 1
          ? objectiveFor(config, tasks[index + 1].id)
          : STRINGS['objective.done'];
      }
      if (state === TASK_STATE.COMPLETE) return STRINGS['objective.filed'];
      return objectiveFor(config, current().id);
    },
    /** 0..1 through the current task's hold, for the progress ring. */
    get progress() { return Math.min(1, hold / current().holdSeconds); },
    /** True once the job can no longer be cancelled. */
    get committed() { return committed; },
    /** Game minutes filing this task adds to the clock. */
    get clockJump() { return config.clock.taskJump; },
    /** Keycard level earned so far: 0, then +1 for each keycard task filed. */
    get keycardLevel() {
      return tasks.slice(0, filed).reduce((level, t) => level + (t.keycard ? 1 : 0), 0);
    },
    get reward() { return current().reward; },
    /** The noise radius the hold makes, in metres. */
    get noiseRadius() { return current().noiseRadius; },
    get holdSeconds() { return current().holdSeconds; },
    get breakable() { return current().breakable; },
    get beepSeconds() { return current().beepSeconds; },
    /** Twist 3: true while the terminal offers the reply to the blank sender. */
    get canReply() { return canReply(); },
    /** True once the reply has been sent: it is offered once. */
    get replied() { return replied; },
  };
}
