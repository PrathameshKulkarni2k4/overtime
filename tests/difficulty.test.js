import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { CONFIG, difficultyMultipliers } from '../src/config.js';
import { SETTINGS_SPEC } from '../src/ui/Settings.js';
import { Manager } from '../src/entities/Manager.js';
import { Clock } from '../src/systems/Clock.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

const GAME_SRC = readFileSync(
  fileURLToPath(new URL('../src/core/Game.js', import.meta.url)),
  'utf8',
);

describe('difficultyMultipliers', () => {
  it('is the design book table for the three levels', () => {
    expect(difficultyMultipliers('assisted')).toMatchObject({
      noise: 0.75, managerSpeed: 0.85, clock: 0.8, hideNoiseBar: false,
    });
    expect(difficultyMultipliers('standard')).toMatchObject({
      noise: 1, managerSpeed: 1, clock: 1, hideNoiseBar: false,
    });
    expect(difficultyMultipliers('overtime')).toMatchObject({
      noise: 1.25, managerSpeed: 1.15, clock: 1.1, hideNoiseBar: true,
    });
  });

  it('names the level it resolved to', () => {
    expect(difficultyMultipliers('assisted').level).toBe('assisted');
    expect(difficultyMultipliers('overtime').level).toBe('overtime');
  });

  it('gives the standard numbers for anything that is not one of the three', () => {
    for (const bad of [undefined, null, '', 'hard', 'OVERTIME', 3, {}, NaN]) {
      expect(difficultyMultipliers(bad)).toMatchObject({
        level: 'standard', noise: 1, managerSpeed: 1, clock: 1, hideNoiseBar: false,
      });
    }
  });

  it('covers every value the options panel offers', () => {
    for (const level of SETTINGS_SPEC.difficulty.values) {
      expect(CONFIG.difficulty.levels[level], level).toBeTypeOf('object');
      expect(difficultyMultipliers(level).level).toBe(level);
    }
    expect(Object.keys(CONFIG.difficulty.levels).sort())
      .toEqual([...SETTINGS_SPEC.difficulty.values].sort());
  });

  it('only Overtime hides the noise bar', () => {
    const hidden = Object.entries(CONFIG.difficulty.levels)
      .filter(([, v]) => v.hideNoiseBar).map(([k]) => k);
    expect(hidden).toEqual(['overtime']);
  });

  it('returns a fresh copy, so one caller cannot change the table', () => {
    const a = difficultyMultipliers('overtime');
    a.noise = 99;
    expect(difficultyMultipliers('overtime').noise).toBe(1.25);
  });
});

describe('the difficulty numbers are applied', () => {
  it('scales the Manager\'s speed through speedScale', () => {
    const waypoints = [new THREE.Vector3(5, 0, 19), new THREE.Vector3(41, 0, 19)];
    const player = { position: new THREE.Vector3(41, 0, 3) };
    const walk = (scale) => {
      const manager = new Manager(new THREE.Scene(), waypoints, FLOOR_1);
      manager.speedScale = scale;
      const noise = new NoiseField(CONFIG.noise.decayPerSecond);
      for (let i = 0; i < 60; i++) manager.update(1 / 60, player, noise);
      return manager.position.x - waypoints[0].x;
    };
    const standard = walk(1);
    expect(walk(difficultyMultipliers('assisted').managerSpeed)).toBeCloseTo(standard * 0.85, 3);
    expect(walk(difficultyMultipliers('overtime').managerSpeed)).toBeCloseTo(standard * 1.15, 3);
  });

  it('scales the clock rate through minutesPerSecond', () => {
    const run = (mult) => {
      const clock = new Clock(CONFIG.clock);
      clock.minutesPerSecond = CONFIG.clock.minutesPerSecond * mult;
      clock.tick(10);
      return clock.minutes - CONFIG.clock.startMinutes;
    };
    expect(run(1)).toBeCloseTo(CONFIG.clock.minutesPerSecond * 10, 6);
    expect(run(0.8)).toBeCloseTo(CONFIG.clock.minutesPerSecond * 10 * 0.8, 6);
    expect(run(1.1)).toBeCloseTo(CONFIG.clock.minutesPerSecond * 10 * 1.1, 6);
  });

  it('scales a noise radius at the moment it is emitted', () => {
    const heard = (mult) => {
      const noise = new NoiseField(CONFIG.noise.decayPerSecond);
      noise.emit(CONFIG.noise.walk * mult, 0, 0);
      return noise.level;
    };
    expect(heard(0.75)).toBeCloseTo(CONFIG.noise.walk * 0.75, 6);
    expect(heard(1.25)).toBeCloseTo(CONFIG.noise.walk * 1.25, 6);
  });
});

describe('Game wires the difficulty setting', () => {
  it('reads the setting through difficultyMultipliers', () => {
    expect(GAME_SRC).toMatch(/import \{ CONFIG, difficultyMultipliers \} from '\.\.\/config\.js'/);
    expect(GAME_SRC).toContain("difficultyMultipliers(this.settings.get('difficulty'))");
  });

  it('applies it to the Manager, the clock and the noise bar in one place', () => {
    expect(GAME_SRC).toContain('this.manager.speedScale = d.managerSpeed');
    expect(GAME_SRC).toContain('this.clock.minutesPerSecond = CONFIG.clock.minutesPerSecond * d.clock');
    expect(GAME_SRC).toContain('d.hideNoiseBar');
  });

  it('multiplies the player\'s noise radius and the interact noise by the noise multiplier', () => {
    expect(GAME_SRC).toContain('this.player.noiseRadius * this.difficulty.noise');
    expect(GAME_SRC).toContain('radius * this.difficulty.noise');
  });

  it('re-applies the difficulty when the option changes', () => {
    expect(GAME_SRC).toContain("if (key === 'difficulty') this.applyDifficulty()");
  });
});
