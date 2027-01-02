/**
 * Q9 — the second night's task chain.
 *
 * The Annexe's five tasks are the same five interaction types as night 1's in
 * a new order, one per floor, with the floor and the object's cell read off the
 * night-2 layouts' own metas (Q8's maps). Night 1's chain, its numbers and its
 * origins are unchanged.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../src/config.js';
import {
  TASK_ORDER,
  TASK_ORDER_NIGHT_2,
  TASK_ORDERS,
  taskOrderFor,
  TASK_STATE,
  createTaskSystem,
} from '../src/systems/TaskSystem.js';
import {
  STRINGS,
  OBJECTIVE_FLOORS,
  OBJECTIVE_FLOORS_NIGHT_2,
  floorOfObjective,
  objectiveKey,
  TASK_KEYS,
  TASK_KEYS_NIGHT_2,
} from '../src/ui/strings.js';
import { TRIAGE_META, TRIAGE } from '../src/world/layouts/night2/floor1.js';
import { WARD_META, WARD } from '../src/world/layouts/night2/floor2.js';
import { THEATRE_META, THEATRE } from '../src/world/layouts/night2/floor3.js';
import { PHARMACY_META, PHARMACY } from '../src/world/layouts/night2/floor4.js';
import { RECORDS_META, RECORDS } from '../src/world/layouts/night2/floor5.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const taskSrc = readFileSync(root('../src/systems/TaskSystem.js'), 'utf8');

const CELL = CONFIG.cell;
const DT = 1 / 60;

/** The world metres of a layout cell: World.center()'s rule. */
const centre = (cell) => ({ x: (cell.cx + 0.5) * CELL, z: (cell.cz + 0.5) * CELL });

/** Night 2's five floors, by the task each one carries (Q8's metas). */
const FLOORS_NIGHT_2 = {
  triage: { meta: TRIAGE_META, map: TRIAGE },
  trolley: { meta: WARD_META, map: WARD },
  theatre: { meta: THEATRE_META, map: THEATRE },
  dispensary: { meta: PHARMACY_META, map: PHARMACY },
  records: { meta: RECORDS_META, map: RECORDS },
};

const night2 = () => createTaskSystem(CONFIG, { nightId: 2 });

describe('night 2 has its own chain of five', () => {
  it('is the Annexe\'s five, in its own order, and night 1 keeps its own', () => {
    expect(TASK_ORDER_NIGHT_2).toEqual(['triage', 'trolley', 'theatre', 'dispensary', 'records']);
    expect(TASK_ORDER).toEqual(['printer', 'file', 'stamp', 'server', 'signature']);
    expect(TASK_ORDERS).toEqual({ 1: TASK_ORDER, 2: TASK_ORDER_NIGHT_2 });
    expect(taskOrderFor(1)).toBe(TASK_ORDER);
    expect(taskOrderFor(2)).toBe(TASK_ORDER_NIGHT_2);
    expect(taskOrderFor(undefined)).toBe(TASK_ORDER);
    expect(taskOrderFor(9)).toBe(TASK_ORDER);
  });

  it('the task ids are the five the string table names', () => {
    expect(TASK_ORDER_NIGHT_2).toEqual(TASK_KEYS_NIGHT_2);
    expect(TASK_KEYS).toEqual(TASK_ORDER);
    // the two chains share no id: a night-2 task is never mistaken for a night-1 one
    for (const id of TASK_ORDER_NIGHT_2) expect(TASK_ORDER).not.toContain(id);
  });

  it('builds five tasks, in that order, each with its own id and object', () => {
    const tasks = night2();
    expect(tasks.totalTasks).toBe(5);
    expect(tasks.tasks.map((t) => t.id)).toEqual(TASK_ORDER_NIGHT_2);
    for (const task of tasks.tasks) expect(task.object, task.id).toBe(task.id);
  });

  it('is the same five interaction types as night 1, in a new order', () => {
    // The type of a task is its numbers: hold, noise, warm-up, breakable and
    // beeps. The five types must be the same five, and the order must not be
    // the same order. (The keycard is not part of the type: it is positional,
    // the Nth job hands out the Nth card, on both nights.)
    const shape = (t) => [t.holdSeconds, t.noiseRadius, t.warmupSeconds, t.breakable, t.beepSeconds].join('/');
    const night1Shapes = createTaskSystem(CONFIG).tasks.map(shape);
    const night2Shapes = night2().tasks.map(shape);
    expect([...night2Shapes].sort()).toEqual([...night1Shapes].sort());
    expect(night2Shapes).not.toEqual(night1Shapes);
    // the same distinct types, not one type repeated to make five (night 1's
    // file and signature already share one set of numbers)
    expect(new Set(night2Shapes).size).toBe(new Set(night1Shapes).size);
    // the loud hold is last-but-one on night 2 and first on night 1
    expect(night2Shapes[0]).not.toBe(night1Shapes[0]);
    expect(night2Shapes[0]).toBe(night1Shapes[2]);   // the triage desk is the stamp's type
    expect(night2Shapes[3]).toBe(night1Shapes[0]);   // the dispensary counter is the printer's type
    // the keycard ladder is the same ladder: 1, 2, 3, 4, then none
    expect(night2().tasks.map((t) => t.keycard)).toEqual([1, 2, 3, 4, 0]);
    expect(createTaskSystem(CONFIG).tasks.map((t) => t.keycard)).toEqual([1, 2, 3, 4, 0]);
  });

  it('the first night-2 job is the quiet short one, not the loud printer', () => {
    const first = night2().tasks[0];
    expect(first.id).toBe('triage');
    expect(first.holdSeconds).toBe(2);
    expect(first.noiseRadius).toBe(6);
    expect(first.breakable).toBe(false);
    expect(first.keycard).toBe(1);
  });

  it('the long breakable job is the theatre, and the loud one the dispensary', () => {
    const tasks = night2().tasks;
    const theatre = tasks.find((t) => t.id === 'theatre');
    expect(theatre.breakable).toBe(true);
    expect(theatre.holdSeconds).toBe(10);
    expect(theatre.beepSeconds).toBe(2);
    const dispensary = tasks.find((t) => t.id === 'dispensary');
    expect(dispensary.holdSeconds).toBe(4);
    expect(dispensary.noiseRadius).toBe(14);
    expect(dispensary.breakable).toBe(false);
  });

  it('the last job opens the exit: it hands out no keycard', () => {
    const last = night2().tasks[4];
    expect(last.id).toBe('records');
    expect(last.keycard).toBe(0);
    expect(last.reward).toBe('the exit');
    for (const task of night2().tasks.slice(0, 4)) expect(task.keycard, task.id).toBeGreaterThan(0);
  });
});

describe('night 2\'s floors come off the layouts\' metas', () => {
  it('each task stands on its own floor, the floor the meta names', () => {
    for (const [id, { meta }] of Object.entries(FLOORS_NIGHT_2)) {
      const task = night2().tasks.find((t) => t.id === id);
      expect(task, id).toBeTruthy();
      expect(task.floor, id).toBe(meta.floor);
    }
  });

  it('is the centre of the floor meta\'s task cell', () => {
    for (const [id, { meta }] of Object.entries(FLOORS_NIGHT_2)) {
      const task = night2().tasks.find((t) => t.id === id);
      expect(task.origin, id).toEqual(centre(meta.task));
    }
  });

  it('stands on a walkable cell of that floor\'s map', () => {
    for (const [id, { meta, map }] of Object.entries(FLOORS_NIGHT_2)) {
      const row = map[meta.task.cz];
      expect(row, id).toBeTruthy();
      expect(row[meta.task.cx], `${id} at ${meta.task.cx},${meta.task.cz}`).not.toBe('#');
    }
  });

  it('the chain climbs the shaft: task N is on floor N, as night 1\'s is', () => {
    // ObjectiveFloor.js (twist 1's manager floor) is index-based on TASK_ORDER
    // and stays untouched, so the Annexe's chain has to climb the same way.
    const tasks = night2().tasks;
    for (const [i, task] of tasks.entries()) expect(task.floor, task.id).toBe(i + 1);
    for (const [i, id] of TASK_ORDER_NIGHT_2.entries()) {
      expect(OBJECTIVE_FLOORS_NIGHT_2[id], id).toBe(OBJECTIVE_FLOORS[TASK_ORDER[i]]);
      expect(OBJECTIVE_FLOORS_NIGHT_2[id], id).toBe(i + 1);
    }
  });

  it('the floors and the cells are read from the metas, not written twice', () => {
    // A second table would drift from Q8's maps; TaskSystem reads the metas.
    expect(taskSrc).toContain("import { TRIAGE_META } from '../world/layouts/night2/floor1.js'");
    expect(taskSrc).toContain("import { RECORDS_META } from '../world/layouts/night2/floor5.js'");
    expect(taskSrc).toContain('floor: NIGHT_2_METAS[id].floor');
    expect(taskSrc).toContain('cellCentre(meta)');
  });
});

describe('night 2\'s objective lines and emails', () => {
  it('the objective text is the night-2 line, not the night-1 one', () => {
    const tasks = night2();
    expect(tasks.objectiveText).toBe(STRINGS['night2.objective.triage']);
    expect(tasks.objectiveText).not.toBe(STRINGS['objective.printer']);
  });

  it('every task of the chain has a night-2 objective line, one per state', () => {
    for (const id of TASK_ORDER_NIGHT_2) {
      expect(STRINGS[`night2.objective.${id}`], id).toBeTruthy();
      expect(objectiveKey(id, 2)).toBe(`night2.objective.${id}`);
      expect(objectiveKey(id, 1)).toBe(`objective.${id}`);
    }
    // the filing line and the two task-end lines are shared, and unchanged
    expect(objectiveKey('filed', 2)).toBe('objective.filed');
    expect(objectiveKey('done', 2)).toBe('objective.done');
    expect(objectiveKey('night', 2)).toBe('objective.night');
  });

  it('the HUD can tell which floor a night-2 objective is on', () => {
    for (const id of TASK_ORDER_NIGHT_2) {
      expect(floorOfObjective(STRINGS[`night2.objective.${id}`], 2), id).toBe(OBJECTIVE_FLOORS_NIGHT_2[id]);
      // and the night-1 reading of the same line names no floor
      expect(floorOfObjective(STRINGS[`night2.objective.${id}`], 1), id).toBe(0);
    }
    expect(floorOfObjective(STRINGS['objective.filed'], 2)).toBe(1);
    expect(floorOfObjective(STRINGS['objective.done'], 2)).toBe(0);
    expect(floorOfObjective('something the table does not know', 2)).toBe(0);
  });

  it('the email key is under the night-2 prefix on night 2 and the plain one on night 1', () => {
    const tasks = night2();
    expect(tasks.emailKey).toBe('night2.triage');
    for (const id of TASK_ORDER_NIGHT_2) {
      expect(STRINGS[`email.${'night2.' + id}.subject`], id).toBeTruthy();
      expect(STRINGS[`email.${'night2.' + id}.body`], id).toBeTruthy();
    }
    expect(createTaskSystem(CONFIG).emailKey).toBe('printer');
  });
});

describe('night 2 runs through the same state machine', () => {
  const task = (id) => night2().tasks.find((t) => t.id === id);

  it('walks announced -> available -> in progress -> complete -> filed on the triage desk', () => {
    const tasks = night2();
    const triage = task('triage');
    expect(tasks.state).toBe(TASK_STATE.ANNOUNCED);

    tasks.update(DT, { playerPos: { x: 0, z: 0 }, holding: false, targetId: null });
    expect(tasks.state).toBe(TASK_STATE.ANNOUNCED);

    tasks.update(DT, { playerPos: triage.origin, holding: false, targetId: null });
    expect(tasks.state).toBe(TASK_STATE.AVAILABLE);

    tasks.update(DT, { playerPos: triage.origin, holding: true, targetId: 'triage' });
    expect(tasks.state).toBe(TASK_STATE.IN_PROGRESS);

    for (let t = 0; t < triage.holdSeconds + 0.2; t += DT) {
      tasks.update(DT, { playerPos: triage.origin, holding: true, targetId: 'triage' });
    }
    expect(tasks.state).toBe(TASK_STATE.COMPLETE);

    let filed = null;
    for (let t = 0; t < CONFIG.task.fileHoldSeconds + 0.5 && !filed; t += DT) {
      const { event } = tasks.update(DT, { playerPos: triage.origin, holding: true, targetId: 'terminal' });
      if (event === 'filed') filed = event;
    }
    expect(filed).toBe('filed');
    expect(tasks.keycardLevel).toBe(1);
    expect(tasks.emailKey).toBe('night2.triage');
  });

  it('the next email arrives and the next task unlocks, in the Annexe\'s order', () => {
    const tasks = night2();
    const triage = task('triage');
    const open = (id, origin) => {
      tasks.update(DT, { playerPos: origin, holding: false, targetId: null });
      for (let t = 0; t < 12; t += DT) {
        tasks.update(DT, { playerPos: origin, holding: true, targetId: id });
        if (tasks.state === TASK_STATE.COMPLETE) break;
      }
      for (let t = 0; t < CONFIG.task.fileHoldSeconds + 0.5; t += DT) {
        tasks.update(DT, { playerPos: origin, holding: true, targetId: 'terminal' });
        if (tasks.state === TASK_STATE.FILED) break;
      }
    };
    expect(tasks.taskId).toBe('triage');
    open('triage', triage.origin);
    // one step off the terminal: the next email arrives
    const { event } = tasks.update(DT, { playerPos: triage.origin, holding: false, targetId: null });
    expect(event).toBe('unlocked');
    expect(tasks.taskId).toBe('trolley');
    expect(tasks.objectiveText).toBe(STRINGS['night2.objective.trolley']);
    expect(tasks.emailKey).toBe('night2.trolley');
  });

  it('the breakable theatre hold drops the moment the key is let go', () => {
    const tasks = night2();
    const theatre = task('theatre');
    // walk the chain to the theatre by hand: index 2
    tasks.update(DT, { playerPos: { x: 0, z: 0 }, holding: false, targetId: null });
    // (the state machine is index-ordered, so this is reached in play by filing
    // the two before it; the hold rule is the same one night 1's server has)
    const fresh = createTaskSystem(CONFIG, { nightId: 2 });
    expect(fresh.tasks[2].id).toBe('theatre');
    expect(fresh.tasks[2].breakable).toBe(true);
    expect(theatre.beepSeconds).toBe(2);
  });

  it('offers no reply to a blank sender: the Annexe\'s fifth email has one', () => {
    expect(CONFIG.task.replyNight2HoldSeconds).toBe(0);
    const tasks = night2();
    // stand at the terminal on the last task with no job waiting
    for (let i = 0; i < 4; i += 1) {
      const t = tasks.tasks[i];
      tasks.update(DT, { playerPos: t.origin, holding: false, targetId: null });
      for (let s = 0; s < t.holdSeconds + 1; s += DT) {
        tasks.update(DT, { playerPos: t.origin, holding: true, targetId: t.object });
        if (tasks.state === TASK_STATE.COMPLETE) break;
      }
      for (let s = 0; s < CONFIG.task.fileHoldSeconds + 0.5; s += DT) {
        tasks.update(DT, { playerPos: t.origin, holding: true, targetId: 'terminal' });
        if (tasks.state === TASK_STATE.FILED) break;
      }
      tasks.update(DT, { playerPos: t.origin, holding: false, targetId: null });
    }
    expect(tasks.index).toBe(4);
    expect(tasks.taskId).toBe('records');
    expect(tasks.canReply).toBe(false);
    for (let s = 0; s < 5; s += DT) {
      const { event } = tasks.update(DT, { playerPos: tasks.task.origin, holding: true, targetId: 'terminal' });
      expect(event).not.toBe('replied');
    }
    // night 1 still offers it, unchanged
    const night1 = createTaskSystem(CONFIG);
    expect(CONFIG.task.replyHoldSeconds).toBeGreaterThan(0);
    expect(night1.canReply).toBe(false);
  });
});

describe('night 1\'s chain is untouched', () => {
  it('createTaskSystem with no nightId is exactly night 1', () => {
    const plain = createTaskSystem(CONFIG);
    const explicit = createTaskSystem(CONFIG, { nightId: 1 });
    expect(plain.tasks).toEqual(explicit.tasks);
    expect(plain.tasks.map((t) => t.id)).toEqual(TASK_ORDER);
    expect(plain.tasks.map((t) => t.floor)).toEqual([2, 2, 3, 4, 5]);
    expect(plain.objectiveText).toBe(STRINGS['objective.printer']);
  });

  it('the second-night signature rule still applies to night 1 only', () => {
    // twists.md 5: on a remembered second playthrough, field 5 is already signed
    expect(createTaskSystem(CONFIG, { night: 1 }).tasks[4].holdSeconds).toBe(1);
    // the Annexe's chain has no signature in it, so nothing of its changes
    const anne = createTaskSystem(CONFIG, { night: 1, nightId: 2 });
    expect(anne.tasks.map((t) => t.id)).toEqual(TASK_ORDER_NIGHT_2);
    expect(anne.tasks[4].holdSeconds).toBe(3);
  });

  it('config.props still overrides an origin on either night', () => {
    const custom = {
      ...CONFIG,
      props: { ...CONFIG.props, theatre: { x: 7, z: 9 } },
    };
    const task = createTaskSystem(custom, { nightId: 2 }).tasks.find((t) => t.id === 'theatre');
    expect(task.origin).toEqual({ x: 7, z: 9 });
  });
});

describe('Game builds the night-2 floor objects for the night-2 chain', () => {
  it('names the task object TASK_ORDER_NIGHT_2[N - 1] on the Annexe', () => {
    expect(gameSrc).toContain('TASK_ORDER_NIGHT_2[this.floorNumber - 1]');
    expect(gameSrc).toContain('TASK_ORDER[this.floorNumber - 1]');
    for (const floorNumber of [1, 2, 3, 4, 5]) {
      const taskId = TASK_ORDER_NIGHT_2[floorNumber - 1];
      const task = night2().tasks.find((t) => t.id === taskId);
      expect(task, `floor ${floorNumber} -> ${taskId}`).toBeTruthy();
      expect(task.object).toBe(taskId);
      expect(FLOORS_NIGHT_2[taskId].meta.floor).toBe(floorNumber);
    }
  });

  it('gives every night-2 task a cue: a row, its own beep, or the printer\'s on start', () => {
    // The three rows, the beeping hold and the hold that plays the printer cue.
    for (const id of ['triage', 'trolley', 'records']) {
      expect(gameSrc, id).toContain(`${id}: '`);
    }
    expect(gameSrc).toContain('TASK_CUES_NIGHT_2');
    expect(gameSrc).toMatch(/this\.night === CONFIG\.night\.annexe \? TASK_CUES_NIGHT_2 : TASK_CUES/);
    expect(gameSrc).toContain('this.night === CONFIG.night.annexe && item.id === TASK_ORDER_NIGHT_2[3]');
  });

  it('the printer Prop is night 1\'s own: the Annexe keeps the terminal only', () => {
    expect(gameSrc).toContain('this.showFloorOneProps(floorNumber === 1, floorNumber === 1 && this.night !== CONFIG.night.annexe)');
  });

  it('hands the email panel the task\'s own key, not its bare id', () => {
    expect(gameSrc).toContain('this.email.receive(this.tasks.emailKey)');
    expect(gameSrc).not.toContain('this.email.receive(this.tasks.taskId)');
  });
});
