import { CONFIG } from '../config.js';
import { STRINGS, objectiveKey } from '../ui/strings.js';
import { FLOOR_2_META } from '../world/layouts/floor2.js';
import { FLOOR_3_META } from '../world/layouts/floor3.js';
import { FLOOR_4_META } from '../world/layouts/floor4.js';
import { FLOOR_5_META } from '../world/layouts/floor5.js';
import { TRIAGE_META } from '../world/layouts/night2/floor1.js';
import { WARD_META } from '../world/layouts/night2/floor2.js';
import { THEATRE_META } from '../world/layouts/night2/floor3.js';
import { PHARMACY_META } from '../world/layouts/night2/floor4.js';
import { RECORDS_META } from '../world/layouts/night2/floor5.js';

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
 * Q9: the second night's five tasks, in the Annexe's own order. They use the
 * same five interaction types as night 1 in a new order: the triage desk is a
 * short hold (the stamp's type), the drug trolley a quiet 3 s pull (the file's),
 * the theatre table the long breakable one that beeps (the server's), the
 * dispensary counter the loud 4 s hold that drops a label (the printer's), and
 * the records shelf the last hold that opens the exit (the signature's).
 */
export const TASK_ORDER_NIGHT_2 = ['triage', 'trolley', 'theatre', 'dispensary', 'records'];

/** The task order of each night: 1 is the office, 2 is the Annexe. */
export const TASK_ORDERS = { 1: TASK_ORDER, 2: TASK_ORDER_NIGHT_2 };

/**
 * The task order of a night, or night 1's for anything that is not night 2.
 * @param {number} [night] the night the player picked at the title
 * @returns {string[]} five task ids, in the order their emails arrive
 */
export function taskOrderFor(night = 1) {
  return Number(night) === 2 ? TASK_ORDER_NIGHT_2 : TASK_ORDER;
}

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
 * Q9: night 2's five floors, by the task each one carries. The floor number and
 * the task cell both come from the layout's own meta, so the chain follows the
 * maps Q8 built rather than a second table that could drift from them.
 */
const NIGHT_2_METAS = {
  triage: TRIAGE_META,
  trolley: WARD_META,
  theatre: THEATRE_META,
  dispensary: PHARMACY_META,
  records: RECORDS_META,
};

/**
 * The five night-2 tasks' own numbers: the same five interaction types as night
 * 1, in a new order. The floor is not here - it is read off the floor's meta.
 */
const NIGHT_2_TASK_BODIES = {
  // The stamp's type: a short hold, 2 s, quiet.
  triage: { object: 'triage', holdSeconds: 2, noiseRadius: 6, warmupSeconds: 0.5, dropSeconds: 2, pickupNoise: 0, reward: 'the waiting list', keycard: 1, breakable: false, beepSeconds: 0 },
  // The file's type: 3 s, 5 m.
  trolley: { object: 'trolley', holdSeconds: 3, noiseRadius: 5, warmupSeconds: 0.5, dropSeconds: 3, pickupNoise: 0, reward: 'keycard 2', keycard: 2, breakable: false, beepSeconds: 0 },
  // The server's type: 10 s, breakable, beeps every 2 s.
  theatre: { object: 'theatre', holdSeconds: 10, noiseRadius: 9, warmupSeconds: 0, dropSeconds: 10, pickupNoise: 0, reward: 'keycard 3', keycard: 3, breakable: true, beepSeconds: 2 },
  // The printer's type: 4 s, 14 m, a label dropped and picked up.
  dispensary: { object: 'dispensary', holdSeconds: 4, noiseRadius: 14, warmupSeconds: 0.5, dropSeconds: 4.6, pickupNoise: 2, reward: 'keycard 4', keycard: 4, breakable: false, beepSeconds: 0 },
  // The signature's type: the last hold, which opens the exit.
  records: { object: 'records', holdSeconds: 3, noiseRadius: 5, warmupSeconds: 0.5, dropSeconds: 3, pickupNoise: 0, reward: 'the exit', keycard: 0, breakable: false, beepSeconds: 0 },
};

/** Night 2's task defaults, each with the floor its layout's meta names. */
const TASK_DEFAULTS_NIGHT_2 = Object.fromEntries(
  Object.entries(NIGHT_2_TASK_BODIES).map(([id, body]) => [id, { ...body, floor: NIGHT_2_METAS[id].floor }]),
);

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
  // Q9: the Annexe's five task cells, read off its five floor metas.
  ...Object.fromEntries(Object.entries(NIGHT_2_METAS).map(([id, meta]) => [id, cellCentre(meta)])),
};

/** Objective lines for tasks 2-5: STRINGS has no key for them yet. */
const OBJECTIVE_DEFAULTS = {
  file: 'Find your file in the HR archive',
  stamp: 'Stamp the expense sheet at the finance desk',
  server: 'Copy the report to the server',
  signature: 'Get the final signature from the corner office',
};

/**
 * One task's numbers, for a night: the night-1 table or the Annexe's own, then
 * `config.task.<id>`, then the origin its object stands at.
 * @param {object} config the CONFIG object
 * @param {string} id the task id
 * @param {number} [night] the remembered night count (twists.md 5)
 * @param {number} [nightId] the night picked at the title: 1 the office, 2 the Annexe
 */
function resolveTask(config, id, night = 0, nightId = 1) {
  const defaults = nightId === 2 ? TASK_DEFAULTS_NIGHT_2 : TASK_DEFAULTS;
  const override = (config.task && config.task[id]) || {};
  const merged = { id, ...defaults[id], ...override };
  // The second night (twists.md 5): field 5 is already signed, so the
  // signature hold is 1 s instead of 3. It is night 1's own fifth task; the
  // Annexe's chain has no signature in it.
  if (id === 'signature' && night >= 1 && typeof config.task.signatureHoldNight2 === 'number') {
    merged.holdSeconds = config.task.signatureHoldNight2;
  }
  const origin = (config.props && config.props[merged.object]) || ORIGIN_DEFAULTS[merged.object];
  // The email panel builds its keys from the one it is handed (EmailPanel.js,
  // another worker's file): night 2's mail is under the night-2 prefix.
  const emailKey = nightId === 2 ? `night2.${id}` : id;
  return { ...merged, origin: { x: origin.x, z: origin.z }, emailKey };
}

function objectiveFor(config, id, nightId = 1) {
  const custom = config.task && config.task.objectives && config.task.objectives[id];
  if (custom) return custom;
  const key = objectiveKey(id, nightId);
  return STRINGS[key] || OBJECTIVE_DEFAULTS[id] || id;
}

/**
 * Build the task state machine for the five tasks of a night. Pure: no three.js,
 * no DOM, no clock - the caller applies the events it returns.
 * @param {object} [config] the CONFIG object (or a test double of it)
 * @param {{night?: number, nightId?: number}} [options] night: the remembered
 *        night count; nightId: the night picked at the title (1 the office,
 *        2 the Annexe) - with no nightId this is night 1, unchanged
 */
export function createTaskSystem(config = CONFIG, options = {}) {
  const night = Number(options.night) || 0;
  const nightId = Number(options.nightId) === 2 ? 2 : 1;
  const tasks = taskOrderFor(nightId).map((id) => resolveTask(config, id, night, nightId));
  const { terminalId, announceRadius, fileHoldSeconds } = config.task;
  // Twist 3 (twists.md 3): the reply to the blank sender, offered at the
  // terminal once the fifth email is the one on the table. It is night 1's
  // story beat: the Annexe's fifth email has a sender, so night 2's number is 0.
  const replyHoldSeconds = Number(
    nightId === 2 ? config.task.replyNight2HoldSeconds : config.task.replyHoldSeconds,
  ) || 0;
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
   * Q19: pick the chain up where a save left it. The save carries the task the
   * player was on and how many are filed; the state the task was in is not
   * saved (a half-finished hold is not worth a byte), so the task comes back
   * announced - the player walks back to it and works it again. A filed count
   * of one more than the task's own index means that task is filed, and the
   * chain waits on the last one the way it always does.
   * @param {{taskId?: string, filed?: number, replied?: boolean}} [snapshot]
   * @returns {{index: number, state: string, filed: number}}
   */
  function restore(snapshot = {}) {
    const total = tasks.length;
    const wanted = typeof snapshot.taskId === 'string' ? snapshot.taskId : '';
    const found = tasks.findIndex((t) => t.id === wanted);
    const count = Number.isFinite(Number(snapshot.filed)) ? Math.round(Number(snapshot.filed)) : 0;
    filed = Math.min(total, Math.max(0, count));
    index = found >= 0 ? found : Math.min(Math.max(0, filed), total - 1);
    // A count one past this task's index means this task is filed already;
    // anything else leaves it to be worked again.
    state = filed > index ? TASK_STATE.FILED : TASK_STATE.ANNOUNCED;
    replied = snapshot.replied === true;
    replyHold = 0;
    reset();
    return { index, state, filed };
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
    restore,
    get state() { return state; },
    /** The task the player is on, with its numbers. */
    get task() { return current(); },
    get taskId() { return current().id; },
    get index() { return index; },
    /** Q19: how many tasks are filed behind the player. */
    get filedCount() { return filed; },
    get totalTasks() { return tasks.length; },
    get tasks() { return tasks; },
    /** The HUD objective line for the current state. */
    get objectiveText() {
      if (state === TASK_STATE.FILED) {
        return index < tasks.length - 1
          ? objectiveFor(config, tasks[index + 1].id, nightId)
          : STRINGS['objective.done'];
      }
      if (state === TASK_STATE.COMPLETE) return STRINGS['objective.filed'];
      return objectiveFor(config, current().id, nightId);
    },
    /** Q9: the email panel's key for the current task ('night2.triage' on night 2). */
    get emailKey() { return current().emailKey; },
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
