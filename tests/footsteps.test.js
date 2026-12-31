import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Manager, stepSecondsFor, advanceStepTimer } from '../src/entities/Manager.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { RECIPES } from '../src/audio/recipes.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

const GAME_SRC = readFileSync(
  fileURLToPath(new URL('../src/core/Game.js', import.meta.url)),
  'utf8',
);

const waypoints = [new THREE.Vector3(5, 0, 19), new THREE.Vector3(41, 0, 19)];
const away = { position: new THREE.Vector3(41, 0, 3) };

function makeManager() {
  return new Manager(new THREE.Scene(), waypoints, FLOOR_1);
}

/** Run Game's own step timer over `seconds` and count the steps it plays. */
function countSteps(manager, seconds, dt = 1 / 60) {
  let timer = 0;
  let steps = 0;
  for (let t = 0; t < seconds; t += dt) {
    const next = advanceStepTimer(timer, dt, manager);
    timer = next.timer;
    if (next.stepped) steps += 1;
  }
  return steps;
}

describe('the footstep cadence numbers', () => {
  it('is 1.2 s on patrol and 0.7 s in a chase', () => {
    expect(stepSecondsFor('patrol')).toBe(1.2);
    expect(stepSecondsFor('chase')).toBe(0.7);
    expect(stepSecondsFor('investigate')).toBe(1.2);
    expect(CONFIG.manager.stepSeconds.patrol).toBe(1.2);
    expect(CONFIG.manager.stepSeconds.chase).toBe(0.7);
  });

  it('falls back to the patrol cadence for an unknown state', () => {
    expect(stepSecondsFor('search')).toBe(1.2);
    expect(stepSecondsFor(undefined)).toBe(1.2);
  });

  it('the cue is the audio module\'s loudest one', () => {
    expect(RECIPES.footstep_manager.priority).toBe(1);
    expect(RECIPES.footstep_manager.layer).toBe('manager');
  });
});

describe('the footstep timer', () => {
  it('counts down only while he is walking', () => {
    const walking = { moving: true, state: 'patrol' };
    const still = { moving: false, state: 'patrol' };
    expect(advanceStepTimer(1.2, 0.5, walking)).toEqual({ timer: 0.7, stepped: false });
    expect(advanceStepTimer(0.3, 0.5, still)).toEqual({ timer: 0, stepped: false });
    expect(advanceStepTimer(1.2, 0.5, still)).toEqual({ timer: 0, stepped: false });
  });

  it('steps when the timer runs out and restarts at the state\'s cadence', () => {
    expect(advanceStepTimer(0.1, 0.2, { moving: true, state: 'patrol' }))
      .toEqual({ timer: 1.2, stepped: true });
    expect(advanceStepTimer(0.1, 0.2, { moving: true, state: 'chase' }))
      .toEqual({ timer: 0.7, stepped: true });
  });

  it('ignores a zero or negative frame delta', () => {
    expect(advanceStepTimer(0.05, 0, { moving: true, state: 'chase' }))
      .toEqual({ timer: 0, stepped: false });
  });

  it('gives one step per cadence, the first on the frame he starts walking', () => {
    // 6 s of walking: a step every 1.2 s on patrol, every 0.7 s in a chase.
    expect(countSteps({ moving: true, state: 'patrol' }, 6)).toBe(6);
    expect(countSteps({ moving: true, state: 'chase' }, 6)).toBe(9);
    expect(countSteps({ moving: false, state: 'chase' }, 6)).toBe(0);
  });
});

describe('the Manager reports whether he is walking', () => {
  it('is moving while he walks his patrol', () => {
    const manager = makeManager();
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    // The first frame picks the next waypoint; the second one walks to it.
    manager.update(1 / 60, away, noise);
    manager.update(1 / 60, away, noise);
    expect(manager.moving).toBe(true);
  });

  it('is not moving while he waits out the caught grace', () => {
    const manager = makeManager();
    manager.startGrace(2);
    manager.update(1 / 60, away, new NoiseField(CONFIG.noise.decayPerSecond));
    expect(manager.moving).toBe(false);
  });

  it('is not moving while he stands at a spot looking inside it', () => {
    const manager = makeManager();
    manager.lookTimer = 1;
    manager.update(1 / 60, away, new NoiseField(CONFIG.noise.decayPerSecond));
    expect(manager.moving).toBe(false);
  });
});

describe('Game plays the cue on the cadence', () => {
  it('calls sound.play(\'footstep_manager\') with the Manager\'s position', () => {
    expect(GAME_SRC).toContain("this.sound.play('footstep_manager', { position: this.manager.position })");
  });

  it('runs the timer from Game.update', () => {
    expect(GAME_SRC).toContain('this.updateManagerFootsteps(dt)');
    expect(GAME_SRC).toContain('this.managerStepTimer');
    expect(GAME_SRC).toMatch(/import \{ Manager, escalatedRoute, advanceStepTimer \} from '\.\.\/entities\/Manager\.js'/);
  });
});
