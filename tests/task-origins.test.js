import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../src/config.js';
import { createTaskSystem, TASK_ORDER } from '../src/systems/TaskSystem.js';
import { FLOOR_2_META } from '../src/world/layouts/floor2.js';
import { FLOOR_3_META } from '../src/world/layouts/floor3.js';
import { FLOOR_4_META } from '../src/world/layouts/floor4.js';
import { FLOOR_5_META } from '../src/world/layouts/floor5.js';
import { FLOOR_2 } from '../src/world/layouts/floor2.js';
import { FLOOR_3 } from '../src/world/layouts/floor3.js';
import { FLOOR_4 } from '../src/world/layouts/floor4.js';
import { FLOOR_5 } from '../src/world/layouts/floor5.js';

const CELL = CONFIG.cell;

/** The world metres of a layout cell: World.center()'s rule. */
function centre(cell) {
  return { x: (cell.cx + 0.5) * CELL, z: (cell.cz + 0.5) * CELL };
}

/** The four non-printer tasks, with the floor whose meta carries their cell. */
const FLOORS = {
  file: { meta: FLOOR_2_META, map: FLOOR_2 },
  stamp: { meta: FLOOR_3_META, map: FLOOR_3 },
  server: { meta: FLOOR_4_META, map: FLOOR_4 },
  signature: { meta: FLOOR_5_META, map: FLOOR_5 },
};

const GAME_SRC = readFileSync(
  fileURLToPath(new URL('../src/core/Game.js', import.meta.url)),
  'utf8',
);

describe('task origins follow the floor layouts', () => {
  const tasks = createTaskSystem(CONFIG);

  it('is the centre of the floor meta\'s task cell', () => {
    for (const [id, { meta }] of Object.entries(FLOORS)) {
      const task = tasks.tasks.find((t) => t.id === id);
      expect(task, id).toBeTruthy();
      expect(task.origin, id).toEqual(centre(meta.task));
    }
  });

  it('stands on a walkable cell of that floor\'s map', () => {
    for (const [id, { meta, map }] of Object.entries(FLOORS)) {
      const row = map[meta.task.cz];
      expect(row, id).toBeTruthy();
      expect(row[meta.task.cx], `${id} at ${meta.task.cx},${meta.task.cz}`).not.toBe('#');
    }
  });

  it('is on the task\'s own floor', () => {
    for (const [id, { meta }] of Object.entries(FLOORS)) {
      const task = tasks.tasks.find((t) => t.id === id);
      expect(task.floor, id).toBe(meta.floor);
    }
  });

  it('keeps the printer where floor 1 builds it', () => {
    const printer = tasks.tasks[0];
    expect(printer.origin).toEqual({ x: CONFIG.props.printer.x, z: CONFIG.props.printer.z });
  });

  it('is no longer the stale hardcoded pair for any of the four', () => {
    const stale = {
      file: { x: 18, z: 22 },
      stamp: { x: 16, z: 26 },
      server: { x: 30, z: 18 },
      signature: { x: 24, z: 8 },
    };
    for (const [id, old] of Object.entries(stale)) {
      const task = tasks.tasks.find((t) => t.id === id);
      expect(task.origin, id).not.toEqual(old);
    }
  });

  it('still lets config.props override an origin', () => {
    const custom = {
      ...CONFIG,
      props: { ...CONFIG.props, server: { ...CONFIG.props.printer, x: 7, z: 9 } },
    };
    const task = createTaskSystem(custom).tasks.find((t) => t.id === 'server');
    expect(task.origin).toEqual({ x: 7, z: 9 });
  });
});

describe('the task object on floor N is the Nth task', () => {
  it('names the floor task TASK_ORDER[N - 1], not TASK_ORDER[N - 2]', () => {
    // Floor 2's cabinet is the file task, floor 3's desk the stamp, and so on:
    // the task system matches the interactable by id, so an off-by-one here
    // leaves the task unworkable.
    for (const floorNumber of [2, 3, 4, 5]) {
      const taskId = TASK_ORDER[floorNumber - 1];
      const task = createTaskSystem(CONFIG).tasks.find((t) => t.id === taskId);
      expect(task, `floor ${floorNumber} -> ${taskId}`).toBeTruthy();
      expect(task.object).toBe(taskId);
      expect(FLOORS[taskId].meta.floor).toBe(floorNumber);
    }
    expect(GAME_SRC).toContain('TASK_ORDER[this.floorNumber - 1]');
    expect(GAME_SRC).not.toContain('TASK_ORDER[this.floorNumber - 2]');
  });
});
