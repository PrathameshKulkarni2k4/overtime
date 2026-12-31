import { CONFIG } from '../config.js';
import { STRINGS } from '../ui/strings.js';

/** The five task states, in order. */
export const TASK_STATE = {
  ANNOUNCED: 'announced',
  AVAILABLE: 'available',
  IN_PROGRESS: 'in progress',
  COMPLETE: 'complete',
  FILED: 'filed',
};

const OBJECTIVE_KEYS = {
  [TASK_STATE.ANNOUNCED]: 'objective.printer',
  [TASK_STATE.AVAILABLE]: 'objective.printer',
  [TASK_STATE.IN_PROGRESS]: 'objective.printer',
  [TASK_STATE.COMPLETE]: 'objective.filed',
  [TASK_STATE.FILED]: 'objective.done',
};

/**
 * Build the task state machine for the M1 printer task. Pure: no three.js,
 * no DOM, no clock — the caller applies the events it returns.
 * @param {object} [config] the CONFIG object (or a test double of it)
 * @returns {{update: Function, state: string, objectiveText: string}} the task system
 */
export function createTaskSystem(config = CONFIG) {
  const task = config.task.printer;
  const origin = config.props.printer;
  const terminalId = config.task.terminalId;

  let state = TASK_STATE.ANNOUNCED;
  let hold = 0;
  let committed = false;
  let fileHold = 0;

  function beginWork() {
    state = TASK_STATE.IN_PROGRESS;
    hold = 0;
    committed = false;
  }

  function work(dt, onObject) {
    if (onObject) {
      hold += dt;
      if (hold >= task.warmupSeconds) committed = true;
    } else if (committed) {
      hold += dt; // the job runs to the end once it has warmed up
    } else {
      state = TASK_STATE.AVAILABLE; // released during the warm-up: cancelled
      hold = 0;
      return null;
    }
    if (hold < task.holdSeconds) return null;
    hold = 0;
    committed = false;
    state = TASK_STATE.COMPLETE;
    return 'complete';
  }

  /**
   * Advance the task one fixed step.
   * @param {number} dt seconds
   * @param {{playerPos: {x:number,z:number}, holding: boolean, targetId: string|null}} ctx
   * @returns {{event: string|null}} 'complete' or 'filed' on the step they happen
   */
  function update(dt, { playerPos, holding, targetId }) {
    const onObject = holding && targetId === task.object;
    const onTerminal = holding && targetId === terminalId;

    switch (state) {
      case TASK_STATE.ANNOUNCED: {
        const d = Math.hypot(playerPos.x - origin.x, playerPos.z - origin.z);
        if (d > config.task.announceRadius) return { event: null };
        state = TASK_STATE.AVAILABLE;
        return { event: null };
      }
      case TASK_STATE.AVAILABLE:
        if (onObject) beginWork();
        return { event: null };
      case TASK_STATE.IN_PROGRESS:
        return { event: work(dt, onObject) };
      case TASK_STATE.COMPLETE:
        if (!onTerminal) {
          fileHold = 0;
          return { event: null };
        }
        fileHold += dt;
        if (fileHold < config.task.fileHoldSeconds) return { event: null };
        fileHold = 0;
        state = TASK_STATE.FILED;
        return { event: 'filed' };
      default:
        return { event: null };
    }
  }

  return {
    update,
    get state() {
      return state;
    },
    /** The HUD objective line for the current state. */
    get objectiveText() {
      return STRINGS[OBJECTIVE_KEYS[state]];
    },
    /** 0..1 through the printer hold, for the progress ring. */
    get progress() {
      return Math.min(1, hold / task.holdSeconds);
    },
    /** True once the job can no longer be cancelled. */
    get committed() {
      return committed;
    },
    /** Game minutes filing this task adds to the clock. */
    get clockJump() {
      return config.clock.taskJump;
    },
    /** Keycard level this task has earned (0 until it is filed). */
    get keycardLevel() {
      return state === TASK_STATE.FILED ? config.task.keycardGain : 0;
    },
    get reward() {
      return task.reward;
    },
  };
}
