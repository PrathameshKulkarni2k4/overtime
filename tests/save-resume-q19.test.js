/**
 * Q19 — save and resume a night.
 *
 * Covers: the save object's shape and its own key, the write and read round
 * trip, the corrupt/missing/out-of-range/other-version reads, the continue
 * line on the title (markup, styles, strings, HUD), the restore of the night,
 * the floor, the task, the filed count, the keycard, the clock, the flags, the
 * notes and the run timer, the clear on the ending and on a fresh start, the
 * save triggers, and the pins the earlier items set on Game, Hud, the markup
 * and the string table.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../src/config.js';
import {
  readSave,
  writeSave,
  clearSave,
  sanitiseSave,
  emptySave,
  SAVE_VERSION,
} from '../src/systems/NightSave.js';
import { createTaskSystem, TASK_ORDER, TASK_ORDER_NIGHT_2 } from '../src/systems/TaskSystem.js';
import { createNoteSystem } from '../src/systems/Notes.js';
import { Clock, NightTimer, BEST_TIME_STORAGE_KEY } from '../src/systems/Clock.js';
import { Game } from '../src/core/Game.js';
import { Hud } from '../src/ui/Hud.js';
import { STRINGS, fill } from '../src/ui/strings.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(root('../index.html'), 'utf8');
const css = readFileSync(root('../src/styles.css'), 'utf8');
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const hudSrc = readFileSync(root('../src/ui/Hud.js'), 'utf8');

const KEY = CONFIG.save.key;

/* ------------------------------------------------------------- the fixtures */

/** A memory localStorage. */
function makeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    get length() { return data.size; },
    key: (i) => [...data.keys()][i] ?? null,
    _data: data,
  };
}

/** The save as a night on floor 3 with two fields filed would write it. */
function goodSave(over = {}) {
  return {
    v: SAVE_VERSION,
    night: 1,
    floor: 3,
    taskId: 'stamp',
    filed: 2,
    keycard: 3,
    minutes: CONFIG.clock.startMinutes + 200,
    flags: { seenNotice: true, readRecord: false, replied: false },
    notes: { stages: { 1: 1, 2: 2 }, padSigned: false },
    remember: 0,
    runSeconds: 143.2,
    // R5: the night's record travels in the save, so a night picked up again
    // carries one record across both sittings (the ending after a continue
    // shows the whole night). It is a soft field like the flags: a v1 save
    // written before R5 has no record on it and still reads, its record at
    // zero - which is why CONFIG.save.version stays 1.
    record: { caught: 2, minutesLost: 40, peakNoise: 12, loudest: 'sprint' },
    ...over,
  };
}

/** The update step the task tests use: fine enough for a 4 s hold. */
const DT = 0.05;

/**
 * Work the current task to complete and file it at the terminal, the way
 * Game.update() does, then call the game's own fileTask() for it.
 */
function workAndFile(sys, game) {
  const task = sys.task;
  sys.update(DT, { playerPos: task.origin, holding: false, targetId: null });
  for (let t = 0; t < 600 && sys.state !== 'complete'; t += 1) {
    sys.update(DT, { playerPos: task.origin, holding: true, targetId: task.object });
  }
  const atTerminal = { x: 0, z: 0 };
  for (let t = 0; t < 600 && sys.state !== 'filed'; t += 1) {
    sys.update(DT, { playerPos: atTerminal, holding: true, targetId: CONFIG.task.terminalId });
  }
  game.fileTask();
  // Off the terminal: the next email arrives and the next task unlocks.
  sys.update(DT, { playerPos: atTerminal, holding: false, targetId: null });
}

/** A Game-shaped object: no renderer, no three.js scene, no DOM. */
function makeGame(over = {}) {
  const game = Object.create(Game.prototype);
  game.storage = makeStorage();
  game.night = 1;
  game.started = false;
  game.ended = false;
  game.floorNumber = 1;
  game.remember = { nights: 0, ending: null, floor: null, filed: [] };
  game.flags = { seenNotice: false, readRecord: false, replied: false };
  game.notes = createNoteSystem({ night: 0, flags: game.flags });
  game.tasks = createTaskSystem(CONFIG, { night: 0, nightId: 1 });
  game.clock = new Clock();
  game.nightTimer = new NightTimer({ now: () => 1000 });
  game.filedTasks = [];
  game.keycardLevel = CONFIG.keycard.startLevel;
  game.manager = null;
  game.sound = { play() {}, unlock() {} };
  game.input = { requestLock() {} };
  game.overlay = { classList: { contains: () => false, add() {} } };
  game.benchSecondsFromUrl = () => 0;
  game.beginOpeningMove = () => null;
  game.rebuildPatrol = () => {};
  game.email = { keys: [], receive(key) { this.keys.push(key); } };
  game.events = { names: [], emit(name, payload) { this.names.push([name, payload]); } };
  game.hud = {
    calls: [],
    setNight(n) { this.calls.push(['night', n]); },
    setUnread(n) { this.calls.push(['unread', n]); },
    setKeycard(k) { this.calls.push(['keycard', k]); },
    setObjective(t) { this.calls.push(['objective', t]); },
    setNightLine(n) { this.calls.push(['nightLine', n]); },
    setContinueLine(s) { this.calls.push(['continue', s]); },
    hideContinueLine() { this.calls.push(['hideContinue']); },
    hideNightPicker() { this.calls.push(['hidePicker']); },
    showEnding(kind, view) { this.calls.push(['ending', kind, view]); },
    hideNote() {},
  };
  game.guideMarker = { setVisible() {} };
  game.player = { position: { x: 0, z: 0 } };
  // The floor load is the one thing a Game-shaped object cannot do: it builds
  // three.js. It records what it was asked for and saves, as the real one does.
  game.loadFloor = function loadFloor(floor, options) {
    this.floorNumber = floor;
    this.loadedFloor = { floor, options };
    this.saveNight();
    return undefined;
  };
  return Object.assign(game, over);
}

/* --------------------------------------------------------------- the shape */

describe('Q19: the save is one small object under its own key', () => {
  it('has its own key, and it is not the night, the remember line or the best time', () => {
    expect(KEY).toBe('overtime.save.v1');
    expect(KEY).not.toBe(CONFIG.night.storageKey);
    expect(KEY).not.toBe(CONFIG.remember.key);
    expect(KEY).not.toBe(BEST_TIME_STORAGE_KEY);
    expect(SAVE_VERSION).toBe(1);
  });

  it('writes the eleven fields and the R5 record, and nothing else, and reads them back whole', () => {
    const storage = makeStorage();
    const written = writeSave(storage, goodSave());
    expect(written).toEqual(goodSave());
    const raw = JSON.parse(storage.getItem(KEY));
    expect(Object.keys(raw).sort()).toEqual([
      'filed', 'flags', 'keycard', 'minutes', 'night', 'notes',
      'remember', 'runSeconds', 'taskId', 'v', 'floor',
      // R5: the night's record (caught, minutesLost, peakNoise, loudest).
      'record',
    ].sort());
    expect(raw.flags).toEqual({ seenNotice: true, readRecord: false, replied: false });
    expect(raw.notes).toEqual({ stages: { 1: 1, 2: 2 }, padSigned: false });
    expect(raw.record).toEqual({ caught: 2, minutesLost: 40, peakNoise: 12, loudest: 'sprint' });
    expect(readSave(storage)).toEqual(written);
  });

  it('leaves the other three stores alone', () => {
    const storage = makeStorage();
    writeSave(storage, goodSave());
    expect(storage.getItem(CONFIG.night.storageKey)).toBeNull();
    expect(storage.getItem(CONFIG.remember.key)).toBeNull();
    expect(storage.getItem(BEST_TIME_STORAGE_KEY)).toBeNull();
  });

  it('writes a night-2 save with the Annexe task chain', () => {
    const storage = makeStorage();
    const save = goodSave({ night: 2, taskId: 'theatre', filed: 2, floor: 3 });
    expect(writeSave(storage, save)).toEqual(save);
    expect(readSave(storage).taskId).toBe('theatre');
    // A night-1 task id is not a night-2 save: it reads as no save.
    expect(sanitiseSave(goodSave({ night: 2, taskId: 'stamp' }))).toBeNull();
  });

  it('reads an absent key as no save at all', () => {
    expect(readSave(makeStorage())).toBeNull();
    expect(readSave(null)).toBeNull();
    expect(readSave(undefined)).toBeNull();
    expect(readSave({})).toBeNull();
    expect(emptySave()).toBeNull();
  });
});

/* ------------------------------------------------------------- the triggers */

describe('Q19: what a save holds, read off a night that was played', () => {
  it('a snapshot is the night, the floor, the task, the count, the keycard, the clock, the flags, the timer and the record', () => {
    const game = makeGame();
    game.started = true;
    game.nightTimer.start();
    game.floorNumber = 3;
    game.keycardLevel = 3;
    game.clock.advance(200);
    game.flags.seenNotice = true;
    game.notes.read(1, new Set([1, 2, 3, 4, 5]));
    const snap = game.snapshotSave();
    expect(snap).toEqual({
      v: 1,
      night: 1,
      floor: 3,
      taskId: 'printer',
      filed: 0,
      keycard: 3,
      minutes: game.clock.minutes,
      flags: { seenNotice: true, readRecord: false, replied: false },
      notes: { stages: { 1: 1 }, padSigned: false },
      remember: 0,
      runSeconds: 0,
      // R5: this Game-shaped object kept no record, so the snapshot writes the
      // untouched zeros. A record with numbers on it is pinned in
      // tests/record-resume-r5.test.js.
      record: { caught: 0, minutesLost: 0, peakNoise: 0, loudest: null },
    });
  });

  it('filing a task writes the save, with the count and the keycard it just raised', () => {
    const game = makeGame();
    game.started = true;
    game.nightTimer.start();
    workAndFile(game.tasks, game);
    const saved = readSave(game.storage);
    expect(saved).not.toBeNull();
    expect(saved.taskId).toBe('printer');
    expect(saved.filed).toBe(1);
    expect(game.filedTasks).toEqual(['printer']);
    expect(saved.keycard).toBe(CONFIG.keycard.startLevel + CONFIG.task.keycardGain);
    expect(saved.minutes).toBe(game.clock.minutes);   // the filing's own jump is in it
  });

  it('a floor load writes the save; a title-screen floor load writes nothing', () => {
    const game = makeGame();
    // The boot floor, before the title goes down: no save is written.
    game.loadFloor(1, { atLift: false });
    expect(game.storage.getItem(KEY)).toBeNull();
    // The night is under way: a floor is a save point.
    game.started = true;
    game.loadFloor(3, { atLift: true });
    expect(readSave(game.storage).floor).toBe(3);
  });

  it('reading a note writes the save, with the note and its flag in it', () => {
    const game = makeGame();
    game.started = true;
    game.floorNumber = 1;
    game.doneFloors = () => new Set([1, 2, 3, 4, 5]);
    game.showNoteText = () => true;
    const note = Game.prototype.readNote.call(game);
    expect(note.key).toBe('note.reception');
    const saved = readSave(game.storage);
    expect(saved.notes.stages).toEqual({ 1: 1 });
    expect(saved.flags.seenNotice).toBe(true);
  });

  it('the reply to the blank sender writes the save, with its flag in it', () => {
    const game = makeGame();
    game.started = true;
    game.noise = { emit() {} };
    game.showSignedSender = () => {};
    Game.prototype.sendReply.call(game);
    expect(readSave(game.storage).flags.replied).toBe(true);
  });

  it('nothing is saved before the title is down, and nothing after the ending', () => {
    const game = makeGame();
    expect(game.saveNight()).toBeNull();
    expect(game.storage.getItem(KEY)).toBeNull();
    game.started = true;
    game.ended = true;
    expect(game.saveNight()).toBeNull();
    expect(game.storage.getItem(KEY)).toBeNull();
  });

  it('the frame loop never saves: update() has no save in it', () => {
    const update = /update\(dt\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(update, 'Game.update').toBeTruthy();
    expect(update[1]).not.toContain('saveNight');
    expect(update[1]).not.toContain('writeSave');
    // The seven moments that do: the start, the floor, the filing, the note, the
    // pad, the reply, and - S2 - a keycard taken out of a desk drawer.
    expect(gameSrc.match(/this\.saveNight\(\);/g) || []).toHaveLength(7);
  });

  it('saves at the floor, the filed task, the keycard, the note, the pad, the reply and the drawer keycard', () => {
    const body = (name) => {
      const m = new RegExp(`\\n  ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n  \\}`).exec(gameSrc);
      expect(m, `Game.${name}`).toBeTruthy();
      return m[1];
    };
    // S2: openDrawer() is the seventh - a keycard upgrade out of a desk drawer
    // is the same kind of moment as the one filing a task hands out.
    for (const name of ['loadFloor', 'fileTask', 'readNote', 'sendReply', 'onTaskComplete', 'openDrawer']) {
      expect(body(name), name).toContain('this.saveNight();');
    }
    expect(body('startNight')).toContain('this.saveNight();');
  });
});

/* ---------------------------------------------------------------- the reads */

describe('Q19: a corrupt, missing or out-of-range save reads as no save', () => {
  it('reads garbage, an empty string and the wrong shape as no save', () => {
    expect(readSave(makeStorage({ [KEY]: 'not json' }))).toBeNull();
    expect(readSave(makeStorage({ [KEY]: '[]' }))).toBeNull();
    expect(readSave(makeStorage({ [KEY]: 'null' }))).toBeNull();
    expect(readSave(makeStorage({ [KEY]: '"a string"' }))).toBeNull();
    expect(readSave(makeStorage({ [KEY]: '{}' }))).toBeNull();
    expect(readSave(makeStorage({ [KEY]: '' }))).toBeNull();
  });

  it('reads a storage that throws as no save, and never throws on a write', () => {
    const angry = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
      removeItem() { throw new Error('denied'); },
    };
    expect(readSave(angry)).toBeNull();
    expect(() => writeSave(angry, goodSave())).not.toThrow();
    expect(writeSave(angry, goodSave())).toBeNull();
    expect(() => clearSave(angry)).not.toThrow();
    expect(clearSave(angry)).toBe(false);
  });

  it('ignores a save from another version of the game', () => {
    const storage = makeStorage({ [KEY]: JSON.stringify(goodSave({ v: 2 })) });
    expect(readSave(storage)).toBeNull();
    const none = makeStorage({ [KEY]: JSON.stringify({ ...goodSave(), v: undefined }) });
    expect(readSave(none)).toBeNull();
    // And this build never writes a save it could not read back.
    expect(writeSave(makeStorage(), goodSave({ v: 2 }))).toBeNull();
  });

  it('reads a field out of range as no save', () => {
    expect(sanitiseSave(goodSave({ night: 3 }))).toBeNull();
    expect(sanitiseSave(goodSave({ night: 0 }))).toBeNull();
    expect(sanitiseSave(goodSave({ floor: 0 }))).toBeNull();
    expect(sanitiseSave(goodSave({ floor: 6 }))).toBeNull();
    expect(sanitiseSave(goodSave({ floor: 2.5 }))).toBeNull();
    expect(sanitiseSave(goodSave({ floor: '3' }))).toBeNull();
    expect(sanitiseSave(goodSave({ taskId: 'not-a-task' }))).toBeNull();
    expect(sanitiseSave(goodSave({ taskId: null }))).toBeNull();
    expect(sanitiseSave(goodSave({ filed: 5 }))).toBeNull();   // stamp is the third: 2 or 3
    expect(sanitiseSave(goodSave({ filed: 0 }))).toBeNull();
    expect(sanitiseSave(goodSave({ keycard: 99 }))).toBeNull();
    expect(sanitiseSave(goodSave({ keycard: -1 }))).toBeNull();
    expect(sanitiseSave(goodSave({ minutes: CONFIG.clock.startMinutes - 1 }))).toBeNull();
    expect(sanitiseSave(goodSave({ minutes: CONFIG.clock.endMinutes + 1 }))).toBeNull();
    expect(sanitiseSave(goodSave({ minutes: 'late' }))).toBeNull();
  });

  it('a filed count of the task\'s own index or one more are the only two it takes', () => {
    expect(sanitiseSave(goodSave({ taskId: 'stamp', filed: 2 })).filed).toBe(2);
    expect(sanitiseSave(goodSave({ taskId: 'stamp', filed: 3 })).filed).toBe(3);
    expect(sanitiseSave(goodSave({ taskId: 'stamp', filed: 1 }))).toBeNull();
    expect(sanitiseSave(goodSave({ taskId: 'stamp', filed: 4 }))).toBeNull();
  });

  it('reads the five soft fields as their safe empty value, not as a dead save', () => {
    const clean = sanitiseSave(goodSave({
      flags: { seenNotice: 'yes', readRecord: 1, replied: null },
      notes: { stages: { 1: 99, 9: 1, two: 1 }, padSigned: 'true' },
      remember: -4,
      runSeconds: 'a while',
      // R5: the record is the fifth soft field, read the same way.
      record: { caught: 'twice', minutesLost: -20, peakNoise: 'loud', loudest: 'a-ghost' },
    }));
    expect(clean).not.toBeNull();
    expect(clean.flags).toEqual({ seenNotice: false, readRecord: false, replied: false });
    // 99 holds is held to the most any note has (CONFIG.save.maxNoteStages);
    // floor 9 is not a floor. Notes.restore() holds a floor to its own count.
    expect(clean.notes).toEqual({ stages: { 1: CONFIG.save.maxNoteStages }, padSigned: false });
    expect(clean.remember).toBe(0);
    expect(clean.runSeconds).toBe(0);
    expect(clean.record).toEqual({ caught: 0, minutesLost: 0, peakNoise: 0, loudest: null });
  });
});

/* -------------------------------------------------------------- the restore */

describe('Q19: continue puts the night back', () => {
  it('the task chain comes back on the same task, with the same count filed', () => {
    const sys = createTaskSystem(CONFIG);
    const game = { fileTask() {} };
    workAndFile(sys, game);
    workAndFile(sys, game);
    expect(sys.taskId).toBe('stamp');
    expect(sys.filedCount).toBe(2);

    const again = createTaskSystem(CONFIG);
    const back = again.restore({ taskId: 'stamp', filed: 2 });
    expect(back).toEqual({ index: 2, state: 'announced', filed: 2 });
    expect(again.taskId).toBe('stamp');
    expect(again.index).toBe(2);
    expect(again.filedCount).toBe(2);
    expect(again.state).toBe('announced');
    expect(again.objectiveText).toBe(sys.objectiveText);
  });

  it('a fifth field filed comes back filed, so it cannot be filed twice', () => {
    const again = createTaskSystem(CONFIG);
    again.restore({ taskId: 'signature', filed: 5 });
    expect(again.index).toBe(4);
    expect(again.filedCount).toBe(5);
    expect(again.state).toBe('filed');
    expect(again.objectiveText).toBe(STRINGS['objective.done']);
    // Filing again does nothing: the chain is done.
    for (let t = 0; t < 20; t += 1) {
      again.update(DT, { playerPos: { x: 0, z: 0 }, holding: true, targetId: CONFIG.task.terminalId });
    }
    expect(again.filedCount).toBe(5);
  });

  it('a night-2 chain restores its own task ids', () => {
    const sys = createTaskSystem(CONFIG, { nightId: 2 });
    sys.restore({ taskId: 'theatre', filed: 2 });
    expect(sys.taskId).toBe('theatre');
    expect(TASK_ORDER_NIGHT_2[2]).toBe('theatre');
    expect(TASK_ORDER[2]).toBe('stamp');
  });

  it('the notes read come back, and the pad line with them', () => {
    const flags = {};
    const notes = createNoteSystem({ strings: STRINGS, night: 0, flags });
    notes.restore({ stages: { 1: 1, 2: 2 }, padSigned: true });
    expect(notes.opened).toEqual([1, 2]);
    expect(notes.stages).toEqual({ stages: { 1: 1, 2: 2 }, padSigned: true });
    // Floor 1's notice is spent and floor 2's record is turned over for good.
    const done = new Set([1, 2, 3, 4, 5]);
    expect(notes.available(1, done)).toBe(false);
    expect(notes.available(2, done)).toBe(false);
    expect(notes.read(2, done)).toBeNull();
    // The pad's line was shown once already.
    expect(notes.signedPad()).toBeNull();
  });

  it('the run timer carries on from the saved seconds', () => {
    let ms = 5000;
    const timer = new NightTimer({ now: () => ms });
    timer.start();
    ms += 7000;
    expect(timer.elapsedSeconds).toBe(7);
    const resumed = new NightTimer({ now: () => ms });
    resumed.resume(143.2);
    expect(resumed.running).toBe(true);
    expect(resumed.elapsedSeconds).toBe(143.2);
    ms += 3000;
    expect(resumed.elapsedSeconds).toBe(146.2);
    // A nonsense number is a fresh start, not a negative night.
    const fresh = new NightTimer({ now: () => ms });
    fresh.resume('a while');
    expect(fresh.elapsedSeconds).toBe(0);
  });

  it('the whole night: floor 3, two fields filed, quit, reload, continue', () => {
    /* ---- the first sitting ---- */
    const storage = makeStorage();
    const first = makeGame({ storage });
    first.startNight();
    first.nightTimer.start();
    workAndFile(first.tasks, first);
    workAndFile(first.tasks, first);
    first.floorNumber = 3;
    first.clock.advance(120);
    first.keycardLevel = 3;
    first.notes.restore({ stages: { 1: 1 }, padSigned: false });
    first.flags.seenNotice = true;
    first.saveNight();
    const leftAt = first.clock.minutes;
    expect(readSave(storage).floor).toBe(3);
    expect(readSave(storage).filed).toBe(2);

    /* ---- the reload ---- */
    const second = makeGame({ storage });
    expect(readSave(storage).floor).toBe(3);
    expect(second.continueNight()).toBe(true);

    expect(second.started).toBe(true);
    expect(second.night).toBe(1);
    expect(second.floorNumber).toBe(3);
    expect(second.loadedFloor.floor).toBe(3);
    expect(second.tasks.taskId).toBe('stamp');
    expect(second.tasks.index).toBe(2);
    expect(second.tasks.filedCount).toBe(2);
    expect(second.filedTasks).toEqual(['printer', 'file']);
    expect(second.keycardLevel).toBe(3);
    expect(second.clock.minutes).toBe(leftAt);
    expect(second.flags.seenNotice).toBe(true);
    expect(second.notes.opened).toEqual([1]);
    expect(second.hud.calls).toContainEqual(['keycard', 3]);
    expect(second.email.keys).toContain(second.tasks.emailKey);
    // And the night is written back, so it can be left again.
    const back = readSave(storage);
    expect(back.floor).toBe(3);
    expect(back.taskId).toBe('stamp');
    expect(back.filed).toBe(2);
    expect(back.keycard).toBe(3);
  });

  it('continue resumes a night-2 save on night 2, with the Annexe chain', () => {
    const storage = makeStorage();
    writeSave(storage, goodSave({ night: 2, taskId: 'theatre', filed: 2, floor: 3, keycard: 3 }));
    const game = makeGame({ storage });
    expect(game.continueNight()).toBe(true);
    expect(game.night).toBe(2);
    expect(game.tasks.taskId).toBe('theatre');
    expect(game.tasks.tasks.map((t) => t.id)).toEqual(TASK_ORDER_NIGHT_2);
    expect(game.loadedFloor.floor).toBe(3);
  });

  it('continue with no save does nothing, and puts the line away', () => {
    const game = makeGame();
    expect(game.continueNight()).toBe(false);
    expect(game.started).toBe(false);
    expect(game.hud.calls).toContainEqual(['continue', null]);
  });

  it('a fresh start clears the old save and writes the new night in its place', () => {
    const storage = makeStorage();
    writeSave(storage, goodSave({ floor: 3, filed: 2, taskId: 'stamp', keycard: 3 }));
    const game = makeGame({ storage });
    expect(game.startNight()).toBe(true);
    const saved = readSave(storage);
    expect(saved.floor).toBe(1);
    expect(saved.filed).toBe(0);
    expect(saved.taskId).toBe('printer');
    expect(saved.keycard).toBe(CONFIG.keycard.startLevel);
    expect(saved.minutes).toBe(CONFIG.clock.startMinutes);
    expect(saved.flags).toEqual({ seenNotice: false, readRecord: false, replied: false });
    expect(saved.notes).toEqual({ stages: {}, padSigned: false });
  });

  it('the ending deletes the save', () => {
    const storage = makeStorage();
    writeSave(storage, goodSave());
    const game = makeGame({ storage });
    game.started = true;
    game.filedTasks = ['printer', 'file'];
    game.floorNumber = 3;
    game.hud = {
      showEnding() {},
      hideNote() {},
    };
    Game.prototype.endNight.call(game);
    expect(storage.getItem(KEY)).toBeNull();
    expect(readSave(storage)).toBeNull();
  });
});

/* ------------------------------------------------------------- the title */

describe('Q19: the continue line on the title', () => {
  it('is its own layer in the markup, over the title, with one button', () => {
    const line = /<div[^>]*id="continue-line"[^>]*>/.exec(html);
    expect(line, '#continue-line').toBeTruthy();
    expect(line[0]).toContain('class="continue-line hidden"');
    const button = /<button[^>]*id="continue-night"[^>]*>/.exec(html);
    expect(button, '#continue-night').toBeTruthy();
    expect(button[0]).toContain('type="button"');
    // Every word comes from the string table: the button ships empty.
    expect(html).toMatch(/id="continue-night"[^>]*><\/button>/);
    // It is not inside the title button: #overlay is role="button".
    const overlay = /<div[^>]*id="overlay"[^>]*>([\s\S]*?)\n    <\/div>/.exec(html);
    expect(overlay[1]).not.toContain('continue-line');
    expect(overlay[1]).not.toContain('continue-night');
  });

  it('paints above the title overlay, is pointer-transparent and has a hidden state', () => {
    expect(css).toMatch(/#continue-line \{[^}]*position: fixed/);
    expect(css).toMatch(/#continue-line \{[^}]*pointer-events: none/);
    expect(css).toMatch(/#continue-line > \* \{[^}]*pointer-events: auto/);
    expect(css).toMatch(/#continue-line\.hidden \{ display: none/);
    const overlayZ = Number(/#overlay \{[^}]*z-index: (\d+)/.exec(css)[1]);
    const lineZ = Number(/#continue-line \{[^}]*z-index: (\d+)/.exec(css)[1]);
    expect(lineZ).toBeGreaterThan(overlayZ);
  });

  it('says Continue — floor N, from the string table', () => {
    expect(STRINGS['title.continue']).toBe('Continue — floor {floor}');
    expect(fill(STRINGS['title.continue'], { floor: 3 })).toBe('Continue — floor 3');
    expect(STRINGS['title.continue'].length).toBeLessThanOrEqual(60);
  });

  it('the HUD writes the line for a save and keeps it down with none', () => {
    const makeEl = () => {
      const classes = new Set(['hidden']);
      return {
        textContent: '',
        attrs: {},
        classList: {
          add: (c) => classes.add(c),
          remove: (c) => classes.delete(c),
          contains: (c) => classes.has(c),
        },
        setAttribute(name, value) { this.attrs[name] = value; },
      };
    };
    const hud = Object.create(Hud.prototype);
    hud.continueEl = makeEl();

    expect(hud.setContinueLine(null)).toBe('');
    expect(hud.continueEl.classList.contains('hidden')).toBe(true);
    expect(hud.continueEl.textContent).toBe('');

    expect(hud.setContinueLine({ floor: 3 })).toBe('Continue — floor 3');
    expect(hud.continueEl.textContent).toBe('Continue — floor 3');
    expect(hud.continueEl.classList.contains('hidden')).toBe(false);

    expect(hud.setContinueLine({ floor: 'nope' })).toBe('');
    expect(hud.continueEl.classList.contains('hidden')).toBe(true);

    hud.setContinueLine({ floor: 2 });
    expect(hud.hideContinueLine()).toBe(false);
    expect(hud.continueEl.classList.contains('hidden')).toBe(true);
  });

  it('Game reads the save at boot, shows the line, and wires the button', () => {
    expect(gameSrc).toContain('this.save = readSave(this.storage);');
    expect(gameSrc).toMatch(/this\.hud\.setContinueLine\(this\.save\)/);
    expect(gameSrc).toMatch(/bindContinueLine\(\) \{/);
    expect(gameSrc).toContain('getElementById(\'continue-night\')');
    expect(gameSrc).toMatch(/stopPropagation\(\)[\s\S]{0,120}this\.continueNight\(\)/);
    expect(hudSrc).toContain("getElementById('continue-line')");
    expect(hudSrc).toContain("getElementById('continue-night')");
    expect(hudSrc).toContain('setContinueLine(save) {');
    expect(hudSrc).toContain('hideContinueLine() {');
  });

  it('the line goes down with the title, and a fresh start clears the save', () => {
    const body = /startNight\(\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(body, 'Game.startNight').toBeTruthy();
    expect(body[1]).toContain('hideContinueLine()');
    expect(body[1]).toContain('this.clearSavedNight();');
    expect(body[1]).toContain('this.saveNight();');
  });

  it('the ending still writes the remember line, then deletes the save, then shows the ending', () => {
    const endNight = /endNight\(\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(endNight).toBeTruthy();
    const body = endNight[1];
    expect(body).toContain('this.clearSavedNight();');
    expect(body.indexOf('writeRemember')).toBeLessThan(body.indexOf('clearSavedNight'));
    expect(body.indexOf('clearSavedNight')).toBeLessThan(body.indexOf('showEnding'));
  });
});
