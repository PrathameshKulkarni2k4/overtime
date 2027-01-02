/**
 * src/systems/Guide.js — the directional guide: which way the objective is.
 *
 * Pure logic: no three.js scene, no DOM, no clock. It is handed the player's
 * position and yaw and the goal's position, and answers the three questions the
 * marker (src/vfx/GuideMarker.js) and the HUD need:
 *
 *   turn      the signed angle to turn, in radians. Negative = turn LEFT.
 *   distance  the straight-line distance to the goal, in metres.
 *   floor     whether the goal is on this floor, or on another floor — in which
 *             case the thing to walk to is the lift.
 *
 * Angle convention (the same one Player.js moves by): at yaw `y` the player
 * faces (-sin y, -cos y), so yaw 0 is north (-z), +90 deg is west (-x) and
 * turning left INCREASES yaw. The turn is therefore (yaw - bearing), wrapped to
 * (-pi, pi]: a goal to the right gives a positive turn, to the left a negative
 * one.
 *
 * The numbers are CONFIG.guide (src/config.js); nothing here hardcodes one.
 */
import { CONFIG } from '../config.js';
import { FLOORS } from '../world/World.js';
import { TASK_STATE } from './TaskSystem.js';

/** What the guide is pointing at: the task object, the terminal, or the lift. */
export const GUIDE_GOAL = {
  TASK: 'task',
  TERMINAL: 'terminal',
  LIFT: 'lift',
};

const TWO_PI = Math.PI * 2;

/**
 * Fold an angle into (-pi, pi]: +pi stays +pi, -pi becomes +pi.
 * @param {number} angle radians
 * @returns {number}
 */
export function wrapAngle(angle) {
  if (!Number.isFinite(angle)) return 0;
  let a = angle % TWO_PI;
  if (a > Math.PI) a -= TWO_PI;
  if (a <= -Math.PI) a += TWO_PI;
  return a;
}

/**
 * The yaw that faces from one point to another, in the engine's convention.
 * @param {number} dx metres east (+x)
 * @param {number} dz metres south (+z)
 * @returns {number} radians
 */
export function bearingOf(dx, dz) {
  return Math.atan2(-dx, -dz);
}

/**
 * How far to turn, and how far to walk.
 * @param {{x:number,z:number,yaw:number}} player
 * @param {{x:number,z:number}} goal world metres
 * @returns {{turn:number, distance:number}} turn in radians, negative = left
 */
export function guideAim(player, goal) {
  const dx = goal.x - player.x;
  const dz = goal.z - player.z;
  const distance = Math.hypot(dx, dz);
  const yaw = Number.isFinite(player.yaw) ? player.yaw : 0;
  // Standing on the goal: there is no bearing to give, so no turn to make.
  const turn = distance < 1e-6 ? 0 : wrapAngle(yaw - bearingOf(dx, dz));
  return { turn, distance };
}

/**
 * Where the marker floats: `cfg.distance` metres ahead of the player along
 * their facing, at `cfg.height` (chest height), with its nose on the goal.
 * @param {{x:number,z:number,yaw:number}} player
 * @param {{x:number,z:number}} goal
 * @param {object} [cfg] the CONFIG.guide block
 * @returns {{x:number, y:number, z:number, yaw:number}}
 */
export function guideMarkerPlacement(player, goal, cfg = CONFIG.guide) {
  const yaw = Number.isFinite(player.yaw) ? player.yaw : 0;
  const { turn } = guideAim(player, goal);
  return {
    x: player.x - Math.sin(yaw) * cfg.distance,
    y: cfg.height,
    z: player.z - Math.cos(yaw) * cfg.distance,
    // The marker turns as the player turns, and its nose stays on the goal.
    yaw: wrapAngle(yaw - turn),
  };
}

/** The terminal on floor 1: its interactable when the floor is loaded, else config. */
function terminalPosition(game, config) {
  const id = config.task.terminalId;
  const items = (game.interact && game.interact.items) || [];
  const item = items.find((i) => i && i.id === id);
  if (item && Number.isFinite(item.x) && Number.isFinite(item.z)) return { x: item.x, z: item.z };
  const at = config.props.terminal;
  return { x: at.x, z: at.z };
}

/** The lift's call button on this floor, in world metres. */
function liftPosition(game, floor, config) {
  const button = game.world && game.world.liftButton;
  if (button && Number.isFinite(button.x) && Number.isFinite(button.z)) {
    return { x: button.x, z: button.z };
  }
  if (game.lift && Number.isFinite(game.lift.x) && Number.isFinite(game.lift.z)) {
    return { x: game.lift.x, z: game.lift.z };
  }
  const cell = (FLOORS[floor] && FLOORS[floor].lift) || { cx: 0, cz: 0 };
  return { x: (cell.cx + 0.5) * config.cell, z: (cell.cz + 0.5) * config.cell };
}

/**
 * What the guide points at right now.
 *
 *   task not complete      the task object (its floor, its origin)
 *   task complete/filed    the terminal on floor 1
 *   objective elsewhere    the lift, which is the only way there
 *
 * @param {object} game the Game instance (or a test double of it)
 * @param {object} [config]
 * @returns {{kind:string, id:string, floor:number, x:number, z:number,
 *            onThisFloor:boolean, objectiveFloor:number}}
 */
export function currentGoal(game, config = CONFIG) {
  const on = game.floorNumber > 0 ? game.floorNumber : config.building.firstFloor;
  const task = game.tasks.task;
  const done = game.tasks.state === TASK_STATE.COMPLETE || game.tasks.state === TASK_STATE.FILED;

  const objective = done
    ? {
      kind: GUIDE_GOAL.TERMINAL,
      id: config.task.terminalId,
      floor: config.building.firstFloor,
      ...terminalPosition(game, config),
    }
    : {
      kind: GUIDE_GOAL.TASK,
      id: task.id,
      floor: task.floor ?? config.building.firstFloor,
      x: task.origin.x,
      z: task.origin.z,
    };

  if (objective.floor === on) {
    return { ...objective, onThisFloor: true, objectiveFloor: objective.floor };
  }
  return {
    kind: GUIDE_GOAL.LIFT,
    id: config.lift.buttonId,
    floor: on,
    ...liftPosition(game, on, config),
    onThisFloor: true,
    objectiveFloor: objective.floor,
  };
}

/**
 * True while the marker should be on screen: the night has started, is not
 * over, the pause screen is down and the caught sheet is not up.
 *
 * R4: the opening camera move (Q18) counts as one of those screens. While
 * `game.opening` is true the arrow stays out of the shot - the player has not
 * been given the job yet, and the move is a camera drop, not a play frame. A
 * skipped move counts as ended: finishOpeningMove clears the flag on the frame
 * it lands, so the guide is back on that same frame.
 *
 * @param {object} game the Game instance (or a test double of it)
 * @returns {boolean}
 */
export function guideVisible(game) {
  if (!game) return false;
  if (!game.started) return false;                       // the title screen
  if (game.opening) return false;                        // R4: the opening move
  if (game.ended) return false;                          // 9:00 am, the ending
  if (game.paused) return false;                         // the pause screen
  if (game.hud && game.hud.paused) return false;         // ...and its dialog
  if (game.caughtTimer > 0) return false;                // the caught sheet
  return true;
}

/**
 * The same rules, bound to one config: what Game.js calls.
 * @param {object} [config]
 */
export function createGuide(config = CONFIG) {
  return {
    goal: (game) => currentGoal(game, config),
    aim: (player, goal) => guideAim(player, goal),
    placement: (player, goal) => guideMarkerPlacement(player, goal, config.guide),
    visible: (game) => guideVisible(game),
  };
}
