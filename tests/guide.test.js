/**
 * The directional guide: the angle maths, the goal selection at every task
 * state and floor, and the marker that shows it (src/systems/Guide.js and
 * src/vfx/GuideMarker.js).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import {
  GUIDE_GOAL,
  wrapAngle,
  bearingOf,
  guideAim,
  guideMarkerPlacement,
  currentGoal,
  guideVisible,
  createGuide,
} from '../src/systems/Guide.js';
import { TASK_STATE, createTaskSystem } from '../src/systems/TaskSystem.js';
import { FLOORS } from '../src/world/World.js';
import { buildGuideMarker } from '../src/vfx/GuideMarker.js';

const GAME_SRC = readFileSync(new URL('../src/core/Game.js', import.meta.url), 'utf8');
const MARKER_SRC = readFileSync(new URL('../src/vfx/GuideMarker.js', import.meta.url), 'utf8');

const HALF_PI = Math.PI / 2;

/** A player standing at the origin, facing north (yaw 0: forward is -z). */
const at = (x, z, yaw = 0) => ({ x, z, yaw });

/* ------------------------------------------------------- the angle maths */

describe('guideAim — which way to turn', () => {
  it('straight ahead is no turn at all', () => {
    expect(guideAim(at(0, 0), { x: 0, z: -5 }).turn).toBeCloseTo(0, 9);
  });

  it('a goal to the right is a positive turn (negative means left)', () => {
    expect(guideAim(at(0, 0), { x: 5, z: 0 }).turn).toBeCloseTo(HALF_PI, 9);
  });

  it('a goal to the left is a negative turn', () => {
    expect(guideAim(at(0, 0), { x: -5, z: 0 }).turn).toBeCloseTo(-HALF_PI, 9);
  });

  it('a goal directly behind is half a turn', () => {
    const { turn } = guideAim(at(0, 0), { x: 0, z: 5 });
    expect(Math.abs(turn)).toBeCloseTo(Math.PI, 9);
    expect(turn).toBeCloseTo(Math.PI, 9);
  });

  it('follows the yaw: the same goal is ahead when the player turns to it', () => {
    // Facing east (yaw -pi/2, forward = (+1, 0)) the goal to the east is ahead.
    expect(guideAim(at(0, 0, -HALF_PI), { x: 5, z: 0 }).turn).toBeCloseTo(0, 9);
    // ...and the goal to the north is then on the left.
    expect(guideAim(at(0, 0, -HALF_PI), { x: 0, z: -5 }).turn).toBeCloseTo(-HALF_PI, 9);
  });

  it('is a quarter turn for a diagonal goal', () => {
    expect(guideAim(at(0, 0), { x: 5, z: -5 }).turn).toBeCloseTo(Math.PI / 4, 9);
    expect(guideAim(at(0, 0), { x: -5, z: -5 }).turn).toBeCloseTo(-Math.PI / 4, 9);
  });

  it('wraps the short way round, never past half a turn', () => {
    // The goal is a few degrees to the left across the -pi/+pi seam.
    const { turn } = guideAim(at(0, 0, 3), { x: 0.141 * 5, z: 0.990 * 5 });
    expect(Math.abs(turn)).toBeLessThan(0.5);
    expect(turn).toBeLessThan(0); // ...and to the left
    expect(Math.abs(wrapAngle(3 - bearingOf(0.141 * 5, 0.990 * 5)))).toBeLessThan(0.5);
  });

  it('gives no turn when the player is standing on the goal', () => {
    const aim = guideAim(at(3, 4), { x: 3, z: 4 });
    expect(aim.turn).toBe(0);
    expect(aim.distance).toBe(0);
  });
});

describe('guideAim — the distance', () => {
  it('is the straight line in metres', () => {
    expect(guideAim(at(0, 0), { x: 3, z: 4 }).distance).toBeCloseTo(5, 9);
    expect(guideAim(at(10, 10), { x: 10, z: 13 }).distance).toBeCloseTo(3, 9);
  });

  it('ignores the yaw', () => {
    const goal = { x: 6, z: 8 };
    expect(guideAim(at(1, 1, 0), goal).distance).toBeCloseTo(guideAim(at(1, 1, 2.4), goal).distance, 9);
    expect(guideAim(at(1, 1, 0), goal).distance).toBeCloseTo(Math.hypot(5, 7), 9);
  });
});

describe('guideMarkerPlacement — where the marker floats', () => {
  it('is a few metres ahead of the player at chest height', () => {
    const cfg = CONFIG.guide;
    const p = guideMarkerPlacement(at(4, 6), { x: 4, z: -10 }, cfg);
    expect(p.x).toBeCloseTo(4, 9);                 // facing north: no x drift
    expect(p.z).toBeCloseTo(6 - cfg.distance, 9);
    expect(p.y).toBe(cfg.height);
    expect(cfg.height).toBeLessThan(CONFIG.player.eyeHeight); // chest, not eye
  });

  it('turns with the player: it stays ahead of them', () => {
    const cfg = CONFIG.guide;
    const player = at(4, 6, -HALF_PI);             // facing east
    const p = guideMarkerPlacement(player, { x: 40, z: 6 }, cfg);
    expect(p.x).toBeCloseTo(4 + cfg.distance, 9);
    expect(p.z).toBeCloseTo(6, 9);
  });

  it('points its nose at the goal, wherever the player is facing', () => {
    const cfg = CONFIG.guide;
    const goal = { x: 12, z: -9 };
    for (const yaw of [0, 0.7, -2.1, Math.PI, 3.0]) {
      const player = at(2, 3, yaw);
      const p = guideMarkerPlacement(player, goal, cfg);
      // The marker's heading is the bearing to the goal: aiming from the
      // player with that yaw is a zero turn.
      expect(guideAim({ x: player.x, z: player.z, yaw: p.yaw }, goal).turn).toBeCloseTo(0, 9);
    }
  });
});

/* ------------------------------------------------------- the goal it picks */

/** A stand-in for Game: the fields currentGoal reads. */
function makeGame({ floor = 1, state = TASK_STATE.ANNOUNCED, taskIndex = 0, ...rest } = {}) {
  const real = createTaskSystem(CONFIG).tasks[taskIndex];
  return {
    floorNumber: floor,
    tasks: { state, task: real },
    world: { liftButton: { x: 22.75, z: 14.94 } },
    interact: { items: [{ id: CONFIG.task.terminalId, x: 21, z: 27 }, { id: 'lift', x: 22.75, z: 14.94 }] },
    ...rest,
  };
}

describe('currentGoal — the task object while the task is not complete', () => {
  it('points at the task object while the player is on its floor', () => {
    const game = makeGame({ floor: 2, state: TASK_STATE.AVAILABLE, taskIndex: 0 });
    const goal = currentGoal(game);
    const task = game.tasks.task;
    expect(goal.kind).toBe(GUIDE_GOAL.TASK);
    expect(goal.id).toBe('printer');
    expect(goal.floor).toBe(2);
    expect(goal.x).toBe(task.origin.x);
    expect(goal.z).toBe(task.origin.z);
    expect(goal.onThisFloor).toBe(true);
    expect(goal.objectiveFloor).toBe(2);
  });

  it('points at the task object from announced through in progress', () => {
    for (const state of [TASK_STATE.ANNOUNCED, TASK_STATE.AVAILABLE, TASK_STATE.IN_PROGRESS]) {
      const goal = currentGoal(makeGame({ floor: 2, state }));
      expect(goal.kind, state).toBe(GUIDE_GOAL.TASK);
    }
  });

  it('points at the lift when the task is on another floor', () => {
    const game = makeGame({ floor: 1, state: TASK_STATE.ANNOUNCED });
    const goal = currentGoal(game);
    expect(goal.kind).toBe(GUIDE_GOAL.LIFT);
    expect(goal.id).toBe(CONFIG.lift.buttonId);
    expect(goal.floor).toBe(1);
    expect(goal.x).toBe(22.75);
    expect(goal.z).toBe(14.94);
    expect(goal.objectiveFloor).toBe(2);
    expect(goal.onThisFloor).toBe(true);
  });

  it('picks the task of the floor the player is on (each task in turn)', () => {
    // Tasks 2..5 live on floors 2..5; the lift is the answer on every other floor.
    for (let index = 0; index < 5; index++) {
      const task = createTaskSystem(CONFIG).tasks[index];
      const onIt = currentGoal(makeGame({ floor: task.floor, taskIndex: index }));
      expect(onIt.kind, task.id).toBe(GUIDE_GOAL.TASK);
      expect(onIt.id, task.id).toBe(task.id);
      const elsewhere = currentGoal(makeGame({ floor: 1, taskIndex: index }));
      expect(elsewhere.kind, task.id).toBe(GUIDE_GOAL.LIFT);
    }
  });
});

describe('currentGoal — the terminal on floor 1 once the task is complete', () => {
  it('points at the terminal from floor 1', () => {
    const game = makeGame({ floor: 1, state: TASK_STATE.COMPLETE });
    const goal = currentGoal(game);
    expect(goal.kind).toBe(GUIDE_GOAL.TERMINAL);
    expect(goal.id).toBe(CONFIG.task.terminalId);
    expect(goal.floor).toBe(1);
    expect(goal.x).toBe(21);
    expect(goal.z).toBe(27);
    expect(goal.onThisFloor).toBe(true);
    expect(goal.objectiveFloor).toBe(1);
  });

  it('still points at the terminal while the task is filed', () => {
    const goal = currentGoal(makeGame({ floor: 1, state: TASK_STATE.FILED }));
    expect(goal.kind).toBe(GUIDE_GOAL.TERMINAL);
  });

  it('points at the lift when the terminal is on another floor', () => {
    const goal = currentGoal(makeGame({ floor: 3, state: TASK_STATE.COMPLETE, taskIndex: 2 }));
    expect(goal.kind).toBe(GUIDE_GOAL.LIFT);
    expect(goal.floor).toBe(3);
    expect(goal.objectiveFloor).toBe(1);
    expect(goal.x).toBe(22.75);
    expect(goal.z).toBe(14.94);
  });

  it('falls back to CONFIG.props.terminal when the terminal is not in the item list', () => {
    const game = makeGame({ floor: 1, state: TASK_STATE.COMPLETE });
    game.interact.items = [];
    const goal = currentGoal(game);
    expect(goal.x).toBe(CONFIG.props.terminal.x);
    expect(goal.z).toBe(CONFIG.props.terminal.z);
  });

  it('falls back to the lift cell when there is no world and no lift position', () => {
    const game = makeGame({ floor: 4 });
    delete game.world;
    const goal = currentGoal(game);
    expect(goal.kind).toBe(GUIDE_GOAL.LIFT);
    const cell = FLOORS[4].lift;
    expect(goal.x).toBeCloseTo((cell.cx + 0.5) * CONFIG.cell, 9);
    expect(goal.z).toBeCloseTo((cell.cz + 0.5) * CONFIG.cell, 9);
  });

  it('uses the Lift object’s own position when the world is not built', () => {
    const game = makeGame({ floor: 1 });
    delete game.world;
    game.lift = { x: 3.5, z: -2.5 };
    const goal = currentGoal(game);
    expect(goal).toMatchObject({ kind: GUIDE_GOAL.LIFT, x: 3.5, z: -2.5 });
  });
});

describe('createGuide — the same rules bound to one config', () => {
  it('answers goal, aim, placement and visibility', () => {
    const guide = createGuide(CONFIG);
    const game = makeGame({ floor: 2, state: TASK_STATE.AVAILABLE });
    const goal = guide.goal(game);
    expect(goal.kind).toBe(GUIDE_GOAL.TASK);
    const aim = guide.aim(at(goal.x, goal.z + 4), goal);
    expect(aim.distance).toBeCloseTo(4, 9);
    const place = guide.placement(at(0, 0), goal);
    expect(place.y).toBe(CONFIG.guide.height);
    expect(guide.visible({ started: true, ended: false, paused: false, caughtTimer: 0 })).toBe(true);
  });
});

/* ------------------------------------------------------------ when it shows */

describe('guideVisible — hidden on the screens that stop the night', () => {
  const playing = () => ({ started: true, ended: false, paused: false, hud: { paused: false }, caughtTimer: 0 });

  it('shows while the night is running', () => {
    expect(guideVisible(playing())).toBe(true);
  });

  it('is hidden on the title screen', () => {
    expect(guideVisible({ ...playing(), started: false })).toBe(false);
  });

  it('is hidden when the game is paused', () => {
    expect(guideVisible({ ...playing(), paused: true })).toBe(false);
    expect(guideVisible({ ...playing(), hud: { paused: true } })).toBe(false);
  });

  it('is hidden when the night is over (the ending is up)', () => {
    expect(guideVisible({ ...playing(), ended: true })).toBe(false);
  });

  it('is hidden while the caught sheet is up', () => {
    expect(guideVisible({ ...playing(), caughtTimer: 2 })).toBe(false);
  });

  it('is hidden during the opening camera move (R4)', () => {
    expect(guideVisible({ ...playing(), opening: true })).toBe(false);
    // ...and back the moment the move lands: the flag is cleared with it.
    expect(guideVisible({ ...playing(), opening: false })).toBe(true);
    expect(guideVisible(playing())).toBe(true);   // a game with no flag: as before
  });

  it('is hidden with no game at all', () => {
    expect(guideVisible(null)).toBe(false);
  });
});

/* ---------------------------------------------------------------- the marker */

describe('GuideMarker — the mesh in the world', () => {
  const make = () => buildGuideMarker(CONFIG.guide);

  it('is a ring with an arrow, hidden until it is shown', () => {
    const marker = make();
    expect(marker.object.name).toBe('guide-marker');
    expect(marker.object.children).toHaveLength(2);
    expect(marker.object.visible).toBe(false);
    expect(marker.visible).toBe(false);
    marker.dispose();
  });

  it('is unlit, additive and casts no shadow: it can never read as a prop', () => {
    const marker = make();
    for (const mesh of marker.object.children) {
      expect(mesh.castShadow).toBe(false);
      expect(mesh.receiveShadow).toBe(false);
      expect(mesh.material.isMeshBasicMaterial).toBe(true);   // no light, no shading
      expect(mesh.material.blending).toBe(THREE.AdditiveBlending);
      expect(mesh.material.depthWrite).toBe(false);
      expect(mesh.material.fog).toBe(false);
      expect(mesh.renderOrder).toBeGreaterThan(1);            // over the vfx layer
    }
    marker.dispose();
  });

  it('fades in when shown and out when hidden', () => {
    const marker = make();
    const placement = { x: 0, y: CONFIG.guide.height, z: -CONFIG.guide.distance, yaw: 0 };
    marker.setVisible(true);
    for (let i = 0; i < 60; i++) marker.update(1 / 60, placement, 0);
    expect(marker.object.visible).toBe(true);
    expect(marker.strength).toBeGreaterThan(0.99);
    expect(marker.object.children[1].material.opacity).toBeGreaterThan(CONFIG.guide.opacity * 0.99);
    expect(marker.object.children[1].material.opacity).toBeLessThanOrEqual(CONFIG.guide.opacity);

    marker.setVisible(false);
    for (let i = 0; i < 120; i++) marker.update(1 / 60, null, 0);
    expect(marker.object.visible).toBe(false);
    expect(marker.strength).toBe(0);
    marker.dispose();
  });

  it('bobs gently around chest height and never leaves it', () => {
    const marker = make();
    const cfg = CONFIG.guide;
    const placement = { x: 1, y: cfg.height, z: -2, yaw: 0.3 };
    marker.setVisible(true);
    const ys = [];
    for (let i = 0; i < 240; i++) {
      marker.update(1 / 60, placement, 0.3);
      ys.push(marker.object.position.y);
    }
    const low = Math.min(...ys);
    const high = Math.max(...ys);
    expect(high - low).toBeGreaterThan(0.001);                 // it does bob
    expect(high - low).toBeLessThanOrEqual(cfg.bobAmplitude * 2 + 1e-9);
    expect(high).toBeLessThanOrEqual(cfg.height + cfg.bobAmplitude + 1e-9);
    expect(low).toBeGreaterThanOrEqual(cfg.height - cfg.bobAmplitude - 1e-9);
    marker.dispose();
  });

  it('turns the arrow to the goal and the ring to the player', () => {
    const marker = make();
    marker.setVisible(true);
    marker.update(1 / 60, { x: 0, y: 1, z: -2, yaw: 1.2 }, 0.4);
    const ring = marker.object.children[0];
    expect(marker.object.rotation.y).toBeCloseTo(1.2, 9);      // the arrow's heading
    expect(marker.object.rotation.y + ring.rotation.y).toBeCloseTo(0.4, 9); // ring faces the player
    marker.dispose();
  });

  it('disposes cleanly and leaves the scene', () => {
    const scene = new THREE.Scene();
    const marker = buildGuideMarker(CONFIG.guide);
    scene.add(marker.object);
    expect(scene.children).toHaveLength(1);
    expect(() => marker.dispose()).not.toThrow();
    expect(scene.children).toHaveLength(0);
  });

  it('has no timer of its own and no collision, noise or interact wiring', () => {
    expect(MARKER_SRC).not.toMatch(/setTimeout|setInterval|requestAnimationFrame/);
    expect(MARKER_SRC).not.toMatch(/Collision|NoiseField|Interact/);
  });
});

/* ------------------------------------------------------------- the wiring */

describe('Game wiring', () => {
  it('creates the marker in the constructor and adds it to the scene', () => {
    expect(GAME_SRC).toContain('this.guideMarker = buildGuideMarker(CONFIG.guide);');
    expect(GAME_SRC).toContain('this.scene.add(this.guideMarker.object);');
  });

  it('hides it on every screen that stops the night', () => {
    expect(GAME_SRC).toContain('const guideOn = CONFIG.guide.enabled && guideVisible(this);');
    expect(GAME_SRC).toContain('this.guideMarker.setVisible(false);\n      this.guideMarker.update(dt, null, 0);');
  });

  it('updates it in update(), and only while the marker should show', () => {
    // R4: this pin used to read `if (guideOn && guideVisible(this)) this.updateGuide(dt);`.
    // `guideOn` is read at the TOP of update(), before the opening camera move
    // (Q18) has been stepped, so on the frame the move lands it is still false -
    // the guide stayed off for one frame too many. The rule is asked again here,
    // after the move has stepped, which is what makes the arrow show on the
    // landing frame itself. `guideOn` is still the gate at the top of the frame
    // (the pin above), so the fade-out still runs on the frames the night stops.
    expect(GAME_SRC).toContain('if (CONFIG.guide.enabled && guideVisible(this)) this.updateGuide(dt);');
    expect(GAME_SRC).not.toContain('if (guideOn && guideVisible(this)) this.updateGuide(dt);');
    expect(GAME_SRC).toContain('this.guideMarker.update(dt, guideMarkerPlacement(player, goal, CONFIG.guide), player.yaw);');
  });

  it('hides it when the night ends', () => {
    expect(GAME_SRC).toContain('this.guideMarker.setVisible(false);   // the night is over');
  });

  it('reads the goal from the guide, not from a hardcoded floor or position', () => {
    expect(GAME_SRC).toContain('const goal = currentGoal(this, CONFIG);');
  });
});
