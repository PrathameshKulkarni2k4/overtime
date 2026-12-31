import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Manager, routeLength, escalatedRoute } from '../src/entities/Manager.js';
import { dimLevel, Lighting } from '../src/systems/Lighting.js';
import { World, FLOORS } from '../src/world/World.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

const FLOOR_NUMBERS = [1, 2, 3, 4, 5];

/** The Manager's route on a floor after `filed` tasks, as the Game builds it. */
function routeFor(scene, floorNumber, filed) {
  const entry = FLOORS[floorNumber];
  const world = new World(scene, entry.map, { lift: entry.lift, task: entry.task, hides: entry.hides });
  const route = escalatedRoute(world.patrolPoints(entry.patrol), filed);
  world.dispose();
  return route;
}

describe('the escalation curve: waypoints', () => {
  it('is 8 waypoints at the start and 3 after five filed tasks', () => {
    expect(CONFIG.manager.routeWaypointsStart).toBe(8);
    expect(CONFIG.manager.routeWaypointsMin).toBe(3);
    expect(routeLength(8, 0)).toBe(8);
    expect(routeLength(8, 5)).toBe(3);
  });

  it('takes one waypoint off for each filed task', () => {
    expect([0, 1, 2, 3, 4, 5].map((filed) => routeLength(8, filed))).toEqual([8, 7, 6, 5, 4, 3]);
  });

  it('never goes below 3, however many tasks are filed', () => {
    expect(routeLength(8, 6)).toBe(3);
    expect(routeLength(8, 99)).toBe(3);
    expect(routeLength(4, 5)).toBe(3);
  });

  it('shortens every floor of the building by one per filed task', () => {
    const scene = new THREE.Scene();
    for (const n of FLOOR_NUMBERS) {
      const base = FLOORS[n].patrol.length;
      for (let filed = 0; filed <= 5; filed++) {
        const expected = Math.max(CONFIG.manager.routeWaypointsMin, base - filed);
        expect(routeFor(scene, n, filed).length, `floor ${n}, ${filed} filed`).toBe(expected);
      }
    }
  });

  it('keeps the first waypoints of the floor route, in order', () => {
    const scene = new THREE.Scene();
    const full = routeFor(scene, 3, 0);
    const short = routeFor(scene, 3, 5);
    expect(full.length).toBe(8);
    expect(short.length).toBe(3);
    short.forEach((point, i) => expect(point.equals(full[i])).toBe(true));
  });

  it('rebuilds the Manager\'s loop when a task is filed', () => {
    const scene = new THREE.Scene();
    const manager = new Manager(scene, routeFor(scene, 3, 0), FLOORS[3].map);
    expect(manager.waypoints.length).toBe(8);

    // The Manager is partway round the old loop when the task is filed.
    manager.index = 5;
    manager.state = 'investigate';
    const next = routeFor(scene, 3, 1);
    manager.setRoute(next);
    expect(manager.waypoints.length).toBe(7);
    expect(manager.index).toBe(0);
    expect(manager.state).toBe('patrol');
    expect(manager.position.equals(next[0])).toBe(true);
    expect(manager.target.equals(next[0])).toBe(true);
  });

  it('keeps the short loop even after the old one is lost', () => {
    const scene = new THREE.Scene();
    const manager = new Manager(scene, routeFor(scene, 3, 0), FLOORS[3].map);
    for (let filed = 1; filed <= 5; filed++) manager.setRoute(routeFor(scene, 3, filed));
    expect(manager.waypoints.length).toBe(3);
    // One more lap of the loop still visits 3 waypoints, not 8.
    expect(manager.waypoints.map((p) => p.x)).toEqual(routeFor(scene, 3, 5).map((p) => p.x));
  });
});

describe('the escalation curve: the lamps', () => {
  it('dims to the book\'s table as the clock runs', () => {
    expect(dimLevel(20 * 60 + 14)).toBeCloseTo(1.0, 6); // 8:14 pm
    expect(dimLevel(22 * 60 + 30)).toBeCloseTo(0.8, 6); // 10:30 pm
    expect(dimLevel(24 * 60)).toBeCloseTo(0.6, 6); // midnight
    expect(dimLevel(24 * 60 + 2 * 60)).toBeCloseTo(0.45, 6); // 2 am
    expect(dimLevel(24 * 60 + 4 * 60)).toBeCloseTo(0.3, 6); // 4 am
    expect(dimLevel(24 * 60 + 9 * 60)).toBeCloseTo(0.3, 6); // 9 am, no darker
  });

  it('interpolates between the rows of the table', () => {
    const mid = dimLevel((22 * 60 + 30 + 24 * 60) / 2); // halfway 10:30 pm to midnight
    expect(mid).toBeCloseTo(0.7, 6);
  });

  it('dims the lamps and the room light by the table level', () => {
    const scene = new THREE.Scene();
    const lighting = new Lighting(scene);
    lighting.addLamp(4, 4, 45, 18);
    const lamp = lighting.lamps[0];

    lighting.update(0, 20 * 60 + 14);
    expect(lighting.level).toBeCloseTo(1, 6);
    const atStart = lamp.light.intensity;
    expect(atStart).toBeGreaterThan(45 * 0.7);
    expect(atStart).toBeLessThanOrEqual(45);

    lighting.update(0, 24 * 60 + 4 * 60);
    expect(lighting.level).toBeCloseTo(0.3, 6);
    expect(lamp.light.intensity / atStart).toBeCloseTo(0.3, 6);
    expect(lighting.hemi.intensity).toBeCloseTo(CONFIG.lighting.hemiBase * 0.3, 6);
    expect(lighting.ambient.intensity).toBeCloseTo(CONFIG.lighting.ambientBase * 0.3, 6);
  });
});
