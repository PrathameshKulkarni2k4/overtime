/**
 * R5 — the record across a resume.
 *
 * Q19's save held eleven fields and no record, so a night picked up again
 * started its record at zero: the ending after a continue counted the second
 * sitting only. R5 puts the record (caught, minutesLost, peakNoise, loudest)
 * in the save, reads it back defensively like the other soft fields, and puts
 * it back on the night in applySave(), so the ending shows the whole night.
 *
 * Covers: the snapshot's record, the write/read round trip, a v1 save written
 * before R5 (no record at all), a corrupt record that never kills the save,
 * NightRecord.restore()'s own reads, the restore in applySave(), the ending
 * after a continue, and a fresh night still starting at nothing.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../src/config.js';
import {
  readSave,
  writeSave,
  sanitiseSave,
  SAVE_VERSION,
} from '../src/systems/NightSave.js';
import { NightRecord, NO_LOUD_CAUSE } from '../src/systems/NightRecord.js';
import { createTaskSystem } from '../src/systems/TaskSystem.js';
import { createNoteSystem } from '../src/systems/Notes.js';
import { Clock, NightTimer } from '../src/systems/Clock.js';
import { Game } from '../src/core/Game.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');

const KEY = CONFIG.save.key;

/** The record an untouched night reads as. */
const NO_RECORD = { caught: 0, minutesLost: 0, peakNoise: 0, loudest: null };

/* ------------------------------------------------------------- the fixtures */

/** A memory localStorage. */
function makeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    key: (i) => [...data.keys()][i] ?? null,
  };
}

/** A save as a night on floor 3 with two fields filed would write it. */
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
    record: { caught: 2, minutesLost: 40, peakNoise: 12, loudest: 'sprint' },
    ...over,
  };
}

/** A Game-shaped object: no renderer, no three.js scene, no DOM. */
function makeGame(over = {}) {
  const game = Object.create(Game.prototype);
  game.storage = makeStorage();
  game.night = 1;
  game.started = false;
  game.ended = false;
  game.resuming = false;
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
  game.nightRecord = new NightRecord();
  game.sound = { play() {}, unlock() {} };
  game.input = { requestLock() {} };
  game.overlay = { classList: { contains: () => false, add() {} } };
  game.benchSecondsFromUrl = () => 0;
  game.beginOpeningMove = () => null;
  game.rebuildPatrol = () => {};
  game.email = { keys: [], receive(key) { this.keys.push(key); } };
  game.events = { names: [], emit(name, payload) { this.names.push([name, payload]); } };
  game.shown = null;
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
    showEnding(kind, view) {
      this.calls.push(['ending', kind, view]);
      game.shown = { kind, view };
    },
    hideNote() {},
  };
  game.guideMarker = { setVisible() {} };
  game.player = { position: { x: 0, z: 0 } };
  // The floor load builds three.js: it records what it was asked for, and
  // saves, as the real one does.
  game.loadFloor = function loadFloor(floor, options) {
    this.floorNumber = floor;
    this.loadedFloor = { floor, options };
    this.saveNight();
    return undefined;
  };
  return Object.assign(game, over);
}

/* ------------------------------------------------------- the save's record */

describe('R5: the record is in the save', () => {
  it('a snapshot writes the record the night has so far', () => {
    const game = makeGame();
    game.nightRecord.noteCaught(CONFIG.clock.caughtPenalty);
    game.nightRecord.noteCaught(CONFIG.clock.caughtPenalty);
    game.nightRecord.noteNoise(12, 'sprint');
    game.nightRecord.noteNoise(14, 'printer');
    const snap = game.snapshotSave();
    expect(snap.record).toEqual({ caught: 2, minutesLost: 40, peakNoise: 14, loudest: 'printer' });
    // and the rest of the save is unchanged by it
    expect(snap.taskId).toBe('printer');
    expect(snap.filed).toBe(0);
  });

  it('a Game-shaped object with no record on it writes the untouched zeros', () => {
    const game = makeGame();
    delete game.nightRecord;
    expect(game.snapshotSave().record).toEqual(NO_RECORD);
  });

  it('round trip: the record is written with the save and read back whole', () => {
    const storage = makeStorage();
    const save = goodSave();
    const written = writeSave(storage, save);
    expect(written).toEqual(save);
    const raw = JSON.parse(storage.getItem(KEY));
    expect(raw.record).toEqual({ caught: 2, minutesLost: 40, peakNoise: 12, loudest: 'sprint' });
    expect(readSave(storage)).toEqual(written);
    expect(readSave(storage).record).toEqual(save.record);
  });

  it('the version is still 1: a v1 save written before R5 reads, its record at zero', () => {
    expect(SAVE_VERSION).toBe(1);
    expect(CONFIG.save.version).toBe(1);
    // Exactly what Q19 wrote: eleven fields, no record at all.
    const legacy = goodSave();
    delete legacy.record;
    const storage = makeStorage({ [KEY]: JSON.stringify(legacy) });
    const read = readSave(storage);
    expect(read).not.toBeNull();
    expect(read.v).toBe(1);
    expect(read.floor).toBe(3);
    expect(read.taskId).toBe('stamp');
    expect(read.record).toEqual(NO_RECORD);
    // sanitiseSave() on the same object, and a written v1 save with no record.
    expect(sanitiseSave(legacy).record).toEqual(NO_RECORD);
    expect(writeSave(makeStorage(), legacy).record).toEqual(NO_RECORD);
  });

  it('a corrupt record reads as its own zeros and never kills the save', () => {
    const cases = [
      [{ record: null }, NO_RECORD],
      [{ record: 'a night' }, NO_RECORD],
      [{ record: [] }, NO_RECORD],
      [{ record: 7 }, NO_RECORD],
      [{ record: { caught: 'twice', minutesLost: 'a while', peakNoise: NaN, loudest: 3 } }, NO_RECORD],
      // Each field on its own: a negative count is zero, a known cause stands.
      [{ record: { caught: -1, minutesLost: -20, peakNoise: -4, loudest: 'sprint' } },
        { caught: 0, minutesLost: 0, peakNoise: 0, loudest: 'sprint' }],
      [{ record: { caught: 1.5 } }, { caught: 0, minutesLost: 0, peakNoise: 0, loudest: null }],
      // A cause the record has no word for is no cause.
      [{ record: { caught: 1, minutesLost: 20, peakNoise: 9, loudest: 'a-ghost' } },
        { caught: 1, minutesLost: 20, peakNoise: 9, loudest: null }],
      // Above the guard the config sets: held to it, not rejected.
      [{ record: { caught: 1e6, minutesLost: 0, peakNoise: 5000, loudest: 'lift' } },
        { caught: CONFIG.save.maxCaught, minutesLost: 0, peakNoise: CONFIG.save.maxPeakNoise, loudest: 'lift' }],
      // More minutes lost than the night has minutes: held to the night's own length.
      [{ record: { caught: 1, minutesLost: 1e6, peakNoise: 0, loudest: null } },
        { caught: 1, minutesLost: CONFIG.clock.endMinutes - CONFIG.clock.startMinutes, peakNoise: 0, loudest: null }],
    ];
    for (const [over, expected] of cases) {
      const clean = sanitiseSave(goodSave(over));
      expect(clean, JSON.stringify(over)).not.toBeNull();
      expect(clean.record, JSON.stringify(over)).toEqual(expected);
      // the rest of the save is untouched by the bad record
      expect(clean.floor).toBe(3);
      expect(clean.taskId).toBe('stamp');
    }
    // And through a real read off storage, the same.
    const storage = makeStorage({
      [KEY]: JSON.stringify(goodSave({ record: { caught: 'x', minutesLost: null, peakNoise: 'y' } })),
    });
    expect(readSave(storage).record).toEqual(NO_RECORD);
  });
});

/* ------------------------------------------------------ NightRecord.restore */

describe('R5: NightRecord.restore() reads a saved record defensively', () => {
  it('puts the four counters back', () => {
    const record = new NightRecord();
    record.restore({ caught: 3, minutesLost: 60, peakNoise: 18, loudest: 'phone' });
    expect(record.caught).toBe(3);
    expect(record.minutesLost).toBe(60);
    expect(record.peakNoise).toBe(18);
    expect(record.loudest).toBe('phone');
  });

  it('no record at all, or nonsense, reads as an untouched record', () => {
    for (const bad of [undefined, null, 'x', 7, [], { caught: 'x', minutesLost: NaN, peakNoise: -3, loudest: 'a-ghost' }]) {
      const record = new NightRecord();
      record.restore(bad);
      expect(record.caught, String(bad)).toBe(0);
      expect(record.minutesLost, String(bad)).toBe(0);
      expect(record.peakNoise, String(bad)).toBe(0);
      expect(record.loudest, String(bad)).toBe(null);
    }
  });

  it('replaces what was there rather than adding to it', () => {
    const record = new NightRecord();
    record.noteCaught(20);
    record.noteNoise(30, 'lift');
    record.restore({ caught: 1, minutesLost: 20, peakNoise: 12, loudest: 'sprint' });
    expect(record.peakNoise).toBe(12);
    expect(record.loudest).toBe('sprint');
    expect(record.caught).toBe(1);
  });
});

/* --------------------------------------------------------- the continue */

describe('R5: a continued night carries one record across both sittings', () => {
  it('applySave() puts the saved record back on the night', () => {
    const storage = makeStorage();
    writeSave(storage, goodSave({
      record: { caught: 3, minutesLost: 60, peakNoise: 18, loudest: 'phone' },
    }));
    const game = makeGame({ storage });
    expect(game.applySave(readSave(storage))).toBe(true);
    expect(game.nightRecord.caught).toBe(3);
    expect(game.nightRecord.minutesLost).toBe(60);
    expect(game.nightRecord.peakNoise).toBe(18);
    expect(game.nightRecord.loudest).toBe('phone');
  });

  it('continue of a save with no record leaves the record at zero', () => {
    const storage = makeStorage();
    const legacy = goodSave();
    delete legacy.record;
    writeSave(storage, legacy);
    const game = makeGame({ storage });
    game.nightRecord.noteCaught(20);      // something the last sitting of this boot did
    expect(game.continueNight()).toBe(true);
    expect(game.nightRecord.caught).toBe(0);
    expect(game.nightRecord.minutesLost).toBe(0);
    expect(game.nightRecord.peakNoise).toBe(0);
    expect(game.nightRecord.loudest).toBe(null);
  });

  it('the night left, reloaded and continued: the record is the whole night', () => {
    /* ---- the first sitting: two catches and a sprint ---- */
    const storage = makeStorage();
    const first = makeGame({ storage });
    first.startNight();
    first.nightRecord.noteCaught(CONFIG.clock.caughtPenalty);
    first.nightRecord.noteCaught(CONFIG.clock.caughtPenalty);
    first.nightRecord.noteNoise(12, 'sprint');
    first.saveNight();
    const left = readSave(storage);
    expect(left.record).toEqual({ caught: 2, minutesLost: 40, peakNoise: 12, loudest: 'sprint' });

    /* ---- the reload ---- */
    const second = makeGame({ storage });
    expect(second.continueNight()).toBe(true);
    expect(second.nightRecord.caught).toBe(2);
    expect(second.nightRecord.minutesLost).toBe(40);
    expect(second.nightRecord.peakNoise).toBe(12);
    expect(second.nightRecord.loudest).toBe('sprint');

    /* ---- the second sitting: one more catch, and the phone is louder ---- */
    second.nightRecord.noteCaught(CONFIG.clock.caughtPenalty);
    second.nightRecord.noteNoise(18, 'phone');
    second.saveNight();
    expect(readSave(storage).record)
      .toEqual({ caught: 3, minutesLost: 60, peakNoise: 18, loudest: 'phone' });
  });

  it('the ending after a continue shows the whole night, not just the second sitting', () => {
    const storage = makeStorage();
    const first = makeGame({ storage });
    first.startNight();
    first.filedTasks = ['printer', 'file'];
    first.nightRecord.noteCaught(CONFIG.clock.caughtPenalty);
    first.nightRecord.noteCaught(CONFIG.clock.caughtPenalty);
    first.nightRecord.noteNoise(12, 'sprint');
    first.saveNight();

    const second = makeGame({ storage });
    expect(second.continueNight()).toBe(true);
    second.filedTasks = ['printer', 'file', 'stamp'];
    second.nightRecord.noteCaught(CONFIG.clock.caughtPenalty);
    second.nightRecord.noteNoise(14, 'printer');
    Game.prototype.endNight.call(second);

    expect(second.shown.kind).toBe('left');            // three filed: Ending B
    expect(second.shown.view.record).toEqual({
      filed: 3,
      filedTotal: 5,
      caught: 3,                                       // two from the first sitting
      minutesLost: 60,
      loudest: 'printer',
      peakNoise: 14,
      ending: 'left',
    });
  });

  it('the ending after a continue of a record-less v1 save reads honest zeros', () => {
    const storage = makeStorage();
    const legacy = goodSave({ taskId: 'stamp', filed: 2 });
    delete legacy.record;
    writeSave(storage, legacy);
    const game = makeGame({ storage });
    expect(game.continueNight()).toBe(true);
    Game.prototype.endNight.call(game);
    expect(game.shown.view.record.caught).toBe(0);
    expect(game.shown.view.record.minutesLost).toBe(0);
    expect(game.shown.view.record.peakNoise).toBe(0);
    expect(game.shown.view.record.loudest).toBe(NO_LOUD_CAUSE);
  });

  it('a fresh night started from the title still starts its record at nothing', () => {
    const storage = makeStorage();
    writeSave(storage, goodSave({ record: { caught: 3, minutesLost: 60, peakNoise: 18, loudest: 'phone' } }));
    const game = makeGame({ storage });
    expect(game.continueNight()).toBe(true);
    expect(game.nightRecord.caught).toBe(3);
    // The player goes back to the title and starts a fresh night instead.
    expect(game.startNight()).toBe(true);
    expect(game.nightRecord.caught).toBe(0);
    expect(game.nightRecord.minutesLost).toBe(0);
    expect(game.nightRecord.peakNoise).toBe(0);
    expect(game.nightRecord.loudest).toBe(null);
    expect(readSave(storage).record).toEqual(NO_RECORD);
  });

  it('the save writes the record through every save point the night has', () => {
    // The snapshot is the one place the record is read off the night, and
    // saveNight() is the one place it is written: no second writer to drift.
    expect(gameSrc).toMatch(/snapshotSave\(\) \{[\s\S]*?record: \{/);
    expect(gameSrc.match(/writeSave\(/g) || []).toHaveLength(1);
    expect(gameSrc).toMatch(/this\.nightRecord\.restore\(save\.record\)/);
  });
});
