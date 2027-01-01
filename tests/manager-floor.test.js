import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Manager } from '../src/entities/Manager.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { FLOORS } from '../src/world/World.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';
import { createRearrangeState } from '../src/world/Rearrange.js';
import {
  cellOfPoint,
  managerBlind,
  rearrangesOnFloor,
  rearrangeStep,
} from '../src/world/RearrangeGuard.js';
import { objectiveFloor } from '../src/systems/ObjectiveFloor.js';
import { TASK_STATE, TASK_ORDER } from '../src/systems/TaskSystem.js';
import { OBJECTIVE_FLOORS } from '../src/ui/strings.js';

const CELL = CONFIG.cell;
const cell = (cx, cz) => ({ cx, cz });

const waypoints = [new THREE.Vector3(5, 0, 19), new THREE.Vector3(41, 0, 19)];

function makeManager() {
  return new Manager(new THREE.Scene(), waypoints.map((w) => w.clone()), FLOOR_1);
}

/** The cells the game needs walkable on a floor, from its own layout meta. */
function sourcesFor(floorNumber, playerCell, managerCell, managerFloor) {
  const entry = FLOORS[floorNumber];
  return {
    lift: entry.lift,
    hides: entry.hides,
    taskObject: entry.task,
    player: playerCell,
    manager: managerCell,
    managerFloor,
    patrol: entry.patrol,
  };
}

describe('twist 1 — his floor is the objective\'s floor', () => {
  it('walks the floor each task is worked on', () => {
    expect(TASK_ORDER).toEqual(['printer', 'file', 'stamp', 'server', 'signature']);
    expect(objectiveFloor(0, TASK_STATE.ANNOUNCED)).toBe(OBJECTIVE_FLOORS.printer);
    expect(objectiveFloor(1, TASK_STATE.IN_PROGRESS)).toBe(2);
    expect(objectiveFloor(2, TASK_STATE.AVAILABLE)).toBe(3);
    expect(objectiveFloor(3, TASK_STATE.ANNOUNCED)).toBe(4);
    expect(objectiveFloor(4, TASK_STATE.ANNOUNCED)).toBe(5);
  });

  it('is already on the next floor the moment a task is filed', () => {
    // The file task (index 1, floor 2) is filed: he is on floor 3, not on the
    // floor 1 the player is riding down to.
    expect(objectiveFloor(1, TASK_STATE.FILED)).toBe(3);
    expect(objectiveFloor(0, TASK_STATE.FILED)).toBe(2);
    expect(objectiveFloor(3, TASK_STATE.FILED)).toBe(5);
    // After the fifth field there is no next job: the record's own floor is 1.
    expect(objectiveFloor(4, TASK_STATE.FILED)).toBe(OBJECTIVE_FLOORS.filed);
    expect(OBJECTIVE_FLOORS.filed).toBe(1);
  });

  it('stays on the job\'s floor while the record is COMPLETE and not yet filed', () => {
    // He is looking at what you did: the ride down to floor 1 and the filing
    // itself are quiet.
    expect(objectiveFloor(1, TASK_STATE.COMPLETE)).toBe(2);
    expect(objectiveFloor(4, TASK_STATE.COMPLETE)).toBe(5);
    expect(objectiveFloor(4, TASK_STATE.COMPLETE)).not.toBe(OBJECTIVE_FLOORS.filed);
  });

  it('is off the player\'s floor in the game: manager.floor from the objective, his update skipped', () => {
    const gameSrc = readFileSync(new URL('../src/core/Game.js', import.meta.url).pathname, 'utf8');
    expect(gameSrc).toContain('objectiveFloor(this.tasks.index, this.tasks.state)');
    expect(gameSrc).toContain('if (managerHere) {');
    expect(gameSrc).toContain("state: managerHere ? this.manager.state : 'absent'");
    expect(CONFIG.manager.followObjective).toBe(true);
  });

  it('the config can put him back on the player\'s floor', () => {
    expect(CONFIG.manager.followObjective).toBe(true);
    // followObjective false reads the player's floor instead of the objective's.
    const wanted = CONFIG.manager.followObjective
      ? objectiveFloor(0, TASK_STATE.FILED)
      : 1;
    expect(wanted).toBe(2);
  });
});

describe('twist 1 — off his floor he cannot chase and cannot catch', () => {
  it('returns no catch when the player is on another floor', () => {
    const manager = makeManager();
    const player = { position: manager.position.clone().add(new THREE.Vector3(0.5, 0, 0)) };
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const caught = manager.update(1 / 60, player, noise, { floor: 3, playerFloor: 1 });
    expect(caught).toBe(false);
    expect(manager.absent).toBe(true);
    expect(manager.state).toBe('patrol');
    expect(manager.mesh.visible).toBe(false);
  });

  it('catches the same player when he is on their floor', () => {
    const manager = makeManager();
    const player = { position: manager.position.clone().add(new THREE.Vector3(0.5, 0, 0)) };
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    expect(manager.update(1 / 60, player, noise, { floor: 1, playerFloor: 1 })).toBe(true);
    expect(manager.absent).toBe(false);
    expect(manager.mesh.visible).toBe(true);
  });

  it('does not chase a player who is not on his floor', () => {
    const manager = makeManager();
    // The player stands right in front of him, torch on, on floor 2.
    const player = { position: manager.position.clone().add(new THREE.Vector3(1, 0, 0)) };
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    manager.update(1 / 60, player, noise, { floor: 1, playerFloor: 2 });
    expect(manager.state).toBe('patrol');
  });

  it('does not move at all while he is absent', () => {
    const manager = makeManager();
    const player = { position: new THREE.Vector3(41, 0, 3) };
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const before = manager.position.clone();
    for (let i = 0; i < 60; i++) {
      manager.update(1 / 60, player, noise, { floor: 2, playerFloor: 1 });
    }
    expect(manager.position.x).toBe(before.x);
    expect(manager.position.z).toBe(before.z);
    expect(manager.moving).toBe(false);
  });

  it('still patrols normally on the player\'s floor', () => {
    const manager = makeManager();
    const player = { position: new THREE.Vector3(41, 0, 3) };
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    const startX = manager.position.x;
    for (let i = 0; i < 60; i++) {
      manager.update(1 / 60, player, noise, { floor: 1, playerFloor: 1 });
    }
    expect(manager.position.x).toBeGreaterThan(startX);
  });
});

describe('twist 1 — the rearrange is the tell', () => {
  it('refuses every swap on the floor he stands on', () => {
    const entry = FLOORS[2];
    const playerCell = entry.lift;
    const objectiveCell = cellOfPoint(CONFIG.props.printer, CELL);
    const state = createRearrangeState(CONFIG.rearrange);
    const sources = sourcesFor(2, playerCell, entry.patrol[0], 2);
    const result = rearrangeStep(entry.map, 2, playerCell, objectiveCell, 0, state, sources, CONFIG);
    expect(result.swapped).toBe(false);
    expect(result.reason).toBe('the manager is on this floor');
    expect(result.grid).toBeUndefined();
    // The cooldown is not spent on a floor that never moves.
    expect(state.swaps).toBe(0);
    expect(state.canSwap(0)).toBe(true);
  });

  it('still swaps on a floor he is not on', () => {
    const entry = FLOORS[2];
    const playerCell = entry.lift;
    const objectiveCell = cellOfPoint(CONFIG.props.printer, CELL);
    const state = createRearrangeState(CONFIG.rearrange);
    const sources = sourcesFor(2, playerCell, entry.patrol[0], 3);
    const result = rearrangeStep(entry.map, 2, playerCell, objectiveCell, 0, state, sources, CONFIG);
    expect(result.swapped).toBe(true);
    expect(state.swaps).toBe(1);
  });

  it('names the tell in one place: managerBlind on the floor being scanned', () => {
    expect(managerBlind({ managerFloor: 2 }, 2, CONFIG)).toBe(true);
    expect(managerBlind({ managerFloor: 2 }, 3, CONFIG)).toBe(false);
    // A caller that names no floor (the rule alone) is not blind.
    expect(managerBlind({}, 2, CONFIG)).toBe(false);
    expect(managerBlind(undefined, 2, CONFIG)).toBe(false);
    expect(CONFIG.rearrange.blindFloor).toBe(true);
    expect(CONFIG.rearrange.stopCueSeconds).toBe(40);
  });

  it('never blinds floor 1, which does not rearrange at all', () => {
    expect(rearrangesOnFloor(1, CONFIG)).toBe(false);
    const entry = FLOORS[1];
    const state = createRearrangeState(CONFIG.rearrange);
    const sources = sourcesFor(1, entry.lift, entry.patrol[0], 1);
    const result = rearrangeStep(
      FLOOR_1, 1, entry.lift, cellOfPoint(CONFIG.props.printer, CELL), 0, state, sources, CONFIG,
    );
    expect(result.swapped).toBe(false);
    expect(result.reason).toBe('floor does not rearrange');
  });

  it('passes his floor into the scan from the game', () => {
    const gameSrc = readFileSync(new URL('../src/core/Game.js', import.meta.url).pathname, 'utf8');
    expect(gameSrc).toContain('managerFloor: this.manager.floor');
    expect(gameSrc).toContain('this.updateRearrangeStop(dt)');
    expect(gameSrc).toContain("this.hud.subtitle('cue.rearrange.stop')");
  });
});
