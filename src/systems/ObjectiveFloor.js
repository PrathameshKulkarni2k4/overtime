import { OBJECTIVE_FLOORS } from '../ui/strings.js';
import { TASK_ORDER, TASK_STATE } from './TaskSystem.js';

/**
 * Twist 1 (docs/story/twists.md 3): the Manager walks the floor the record is
 * at, not the floor the player is at. The objective line is his address, and
 * OBJECTIVE_FLOORS in src/ui/strings.js already maps every state to a floor.
 * Pure: no three.js, no DOM, no clock.
 */

/** The floor an objective key is worked on, or floor 1 when it names none. */
export function floorOfTask(taskId) {
  const floor = OBJECTIVE_FLOORS[taskId];
  return typeof floor === 'number' ? floor : OBJECTIVE_FLOORS.printer;
}

/**
 * His floor, from the task system's position.
 *  - ANNOUNCED, AVAILABLE, IN_PROGRESS: the job's own floor.
 *  - COMPLETE (the job is done, the record is waiting to be filed): the job's
 *    floor still - he is looking at what you did, so the ride down to floor 1
 *    and the filing itself are quiet.
 *  - FILED: the next job's floor, because the moment you file he is already
 *    there. After the fifth field there is no next job, and the record's own
 *    floor is floor 1.
 * @param {number} index the task system's index (0..4)
 * @param {string} state the task system's state
 * @returns {number} 1..5
 */
export function objectiveFloor(index = 0, state = TASK_STATE.ANNOUNCED) {
  const at = Math.max(0, Math.min(TASK_ORDER.length - 1, Math.round(Number(index) || 0)));
  if (state === TASK_STATE.FILED) {
    const next = TASK_ORDER[at + 1];
    return next ? floorOfTask(next) : floorOfTask('filed');
  }
  return floorOfTask(TASK_ORDER[at]);
}
