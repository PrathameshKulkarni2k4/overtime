import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../src/config.js';
import {
  readRemember,
  writeRemember,
  emptyRemember,
} from '../src/systems/Remember.js';
import { createNoteSystem } from '../src/systems/Notes.js';
import { Lift } from '../src/systems/Lift.js';
import { createTaskSystem } from '../src/systems/TaskSystem.js';
import { Game } from '../src/core/Game.js';
import { Clock } from '../src/systems/Clock.js';

const KEY = CONFIG.remember.key;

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

describe('the second night — one line of state', () => {
  it('is the key twists.md section 5 names', () => {
    expect(KEY).toBe('overtime.remember');
  });

  it('reads as night 1 when the key is absent', () => {
    expect(readRemember(makeStorage())).toEqual(emptyRemember());
    expect(readRemember(makeStorage()).nights).toBe(0);
    expect(readRemember(null)).toEqual(emptyRemember());
    expect(readRemember(undefined)).toEqual(emptyRemember());
  });

  it('writes the four fields and reads them back', () => {
    const storage = makeStorage();
    const written = writeRemember(storage, {
      nights: 1,
      ending: 'filed',
      floor: 5,
      filed: ['printer', 'file', 'stamp', 'server', 'signature'],
    });
    expect(written).toEqual({
      nights: 1,
      ending: 'filed',
      floor: 5,
      filed: ['printer', 'file', 'stamp', 'server', 'signature'],
    });
    const raw = JSON.parse(storage.getItem(KEY));
    expect(Object.keys(raw).sort()).toEqual(['ending', 'filed', 'floor', 'nights']);
    expect(readRemember(storage)).toEqual(written);
  });

  it('counts nights up', () => {
    const storage = makeStorage();
    writeRemember(storage, { nights: 1, ending: 'left', floor: 1, filed: [] });
    const first = readRemember(storage);
    writeRemember(storage, { nights: first.nights + 1, ending: 'filed', floor: 5, filed: ['printer'] });
    expect(readRemember(storage).nights).toBe(2);
  });

  it('reads a corrupt value or a storage that throws as night 1', () => {
    expect(readRemember(makeStorage({ [KEY]: 'not json' }))).toEqual(emptyRemember());
    expect(readRemember(makeStorage({ [KEY]: '[]' }))).toEqual(emptyRemember());
    expect(readRemember(makeStorage({ [KEY]: 'null' }))).toEqual(emptyRemember());
    const angry = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
    };
    expect(readRemember(angry)).toEqual(emptyRemember());
    expect(() => writeRemember(angry, { nights: 1, ending: 'filed', floor: 1, filed: [] })).not.toThrow();
    expect(writeRemember(angry, { nights: 1 }).nights).toBe(1);
  });

  it('is written once at the ending and read once at boot', () => {
    const gameSrc = readFileSync(new URL('../src/core/Game.js', import.meta.url).pathname, 'utf8');
    expect(gameSrc.match(/readRemember\(/g) || []).toHaveLength(1);
    expect(gameSrc.match(/writeRemember\(/g) || []).toHaveLength(1);
    expect(gameSrc).toContain('this.remember = readRemember(this.storage);');
    expect(gameSrc).toContain('nights: this.remember.nights + 1,');
    // The write is in endNight, just before the ending screen.
    const endNight = /endNight\(\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(endNight).toBeTruthy();
    expect(endNight[1]).toContain('writeRemember');
    expect(endNight[1].indexOf('writeRemember')).toBeLessThan(endNight[1].indexOf('showEnding'));
  });
});

describe('the second night — what it alters', () => {
  it('starts the lift car on the remembered floor, not on floor 1', () => {
    expect(new Lift(CONFIG, { random: () => 0.99 }).floor).toBe(1);
    expect(new Lift(CONFIG, { random: () => 0.99, startFloor: null }).floor).toBe(1);
    expect(new Lift(CONFIG, { random: () => 0.99, startFloor: 4 }).floor).toBe(4);
    // A remembered floor that is not a floor falls back to the ground floor.
    expect(new Lift(CONFIG, { random: () => 0.99, startFloor: 99 }).floor).toBe(1);
  });

  it('costs the first call of night 2 the 4 s per floor of difference', () => {
    const lift = new Lift(CONFIG, { random: () => 0.99, startFloor: 4 });
    const press = lift.press(1, 1);
    expect(press.accepted).toBe(true);
    expect(lift.remaining).toBe(3 * CONFIG.lift.secondsPerFloor);
    expect(lift.remaining).toBe(12);
  });

  it('swaps the record for note.record.again, and leaves the back page alone', () => {
    const strings = {
      'note.record': 'RECORD\nCreated: Friday 20:14',
      'note.record.again': 'RECORD\nSigned by: you\nDated: Monday\nFiled: last night',
      'note.record.back': 'RECORD (continued)',
    };
    const done = new Set([1, 2, 3, 4, 5]);
    const night1 = createNoteSystem({ strings, night: 0, flags: {} });
    night1.read(1, done);
    expect(night1.read(2, done).key).toBe('note.record');

    const night2 = createNoteSystem({ strings, night: 1, flags: {} });
    night2.read(1, done);
    const again = night2.read(2, done);
    expect(again.key).toBe('note.record.again');
    expect(again.text).toBe(strings['note.record.again']);
    expect(night2.read(2, done).key).toBe('note.record.back');
  });

  it('drops the signature hold from 3 s to 1 s', () => {
    expect(CONFIG.task.signatureHoldNight2).toBe(1);
    const night1 = createTaskSystem(CONFIG);
    const night2 = createTaskSystem(CONFIG, { night: 1 });
    expect(night1.tasks[4].id).toBe('signature');
    expect(night1.tasks[4].holdSeconds).toBe(3);
    expect(night2.tasks[4].holdSeconds).toBe(1);
    // And nothing else about the five tasks changes.
    for (let i = 0; i < 4; i++) expect(night2.tasks[i]).toEqual(night1.tasks[i]);
  });

  it('leaves night 1 identical when the key is absent', () => {
    const storage = makeStorage();
    const remembered = readRemember(storage);
    expect(remembered.nights).toBe(0);
    // The car is on floor 1, the note is note.record, the signature is 3 s.
    expect(new Lift(CONFIG, { random: () => 0.99, startFloor: remembered.floor }).floor).toBe(1);
    const notes = createNoteSystem({ night: remembered.nights, flags: {} });
    expect(notes.keysFor(2)[0]).toBe('note.record');
    expect(createTaskSystem(CONFIG, { night: remembered.nights }).tasks[4].holdSeconds).toBe(3);
  });

  it('does not alter the Manager\'s floor rule, the clock, or the endings', () => {
    expect(CONFIG.manager.followObjective).toBe(true);
    expect(CONFIG.clock.replyPenalty).toBe(20);
    expect(CONFIG.clock.startMinutes).toBe(20 * 60 + 14);
    expect(CONFIG.clock.endMinutes).toBe(24 * 60 + 9 * 60);
    // The clock itself is untouched by the night count.
    expect(new Clock().minutes).toBe(20 * 60 + 14);
  });

  it('is passed from the game into the tasks and the lift at boot', () => {
    const gameSrc = readFileSync(new URL('../src/core/Game.js', import.meta.url).pathname, 'utf8');
    expect(gameSrc).toContain('this.tasks = createTaskSystem(CONFIG, { night: this.remember.nights, nightId: this.night });');
    expect(gameSrc).toContain('this.lift = new Lift(CONFIG, { startFloor: this.remember.floor });');
    // R2: the note system takes the night being played too, so the Annexe
    // reads its own five notes (tests/night2-notes.test.js).
    expect(gameSrc).toContain('this.notes = createNoteSystem({ night: this.remember.nights, nightId: this.night, flags: this.flags });');
  });
});

describe('the second night — what endNight() writes', () => {
  it('records the nights count, the ending, the floor and the filing order', () => {
    const game = Object.create(Game.prototype);
    game.ended = false;
    game.guideMarker = { setVisible() {} };
    game.hud = { showEnding() {}, hideNote() {} };
    game.flags = { seenNotice: false, readRecord: false, replied: false };
    game.filedTasks = ['printer', 'file', 'stamp', 'server'];
    game.floorNumber = 2;
    game.player = { position: { x: 0, z: 0 } };
    game.clock = new Clock();
    game.remember = { nights: 2, ending: 'left', floor: 1, filed: [] };
    game.storage = makeStorage();
    game.events = { emit() {} };

    Game.prototype.endNight.call(game);
    const saved = JSON.parse(game.storage.getItem(KEY));
    expect(saved.nights).toBe(3);
    expect(saved.ending).toBe('left'); // four fields filed: Ending B
    expect(saved.floor).toBe(2);
    expect(saved.filed).toEqual(['printer', 'file', 'stamp', 'server']);
    expect(game.remember.nights).toBe(3);
  });
});
