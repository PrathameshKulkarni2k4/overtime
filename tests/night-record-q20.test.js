/**
 * Q20: the night's record - the ending screen's list of what the run did.
 *
 * Five counters, and not one of them is invented:
 *   fields filed   the task system's own count (Game.filedTasks)
 *   times caught   Game.caught(), counted at the catch
 *   minutes lost   the minutes the building's clock actually moved (the caught
 *                  penalty, clamped by the end of the night)
 *   the loudest    the peak radius the player's own action ever handed the noise
 *                  field, kept with its cause (a sprint, a phone, the printer,
 *                  the lift, ...)
 *   the ending     pickEnding()'s answer, at endNight()
 *
 * The screen: one small list under the ending card, each row a label and a
 * figure, every string out of src/ui/strings.js. An untouched counter reads its
 * honest zero.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../src/config.js';
import { Clock } from '../src/systems/Clock.js';
import {
  NightRecord,
  recordView,
  LOUD_CAUSES,
  NO_LOUD_CAUSE,
} from '../src/systems/NightRecord.js';
import { Game } from '../src/core/Game.js';
import { STRINGS, ENDING_KEYS, fill, TASK_KEYS, taskKeysFor } from '../src/ui/strings.js';
import { recordRows } from '../src/ui/Hud.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const hudSrc = readFileSync(root('../src/ui/Hud.js'), 'utf8');
const html = readFileSync(root('../index.html'), 'utf8');
const css = readFileSync(root('../src/styles.css'), 'utf8');

/** A memory localStorage, for the remember line endNight() writes. */
function makeStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    key: (i) => [...data.keys()][i] ?? null,
  };
}

/* ------------------------------------------------------------- the counters */

describe('Q20: the record counts what the run did', () => {
  it('is born at zero - every counter, untouched', () => {
    const record = new NightRecord();
    expect(record.caught).toBe(0);
    expect(record.minutesLost).toBe(0);
    expect(record.peakNoise).toBe(0);
    expect(record.loudest).toBe(null);
  });

  it('keeps the loudest noise and its cause, and a quieter one does not replace it', () => {
    const record = new NightRecord();
    record.noteNoise(6, 'walk');
    expect(record.peakNoise).toBe(6);
    expect(record.loudest).toBe('walk');
    record.noteNoise(12, 'sprint');
    expect(record.peakNoise).toBe(12);
    expect(record.loudest).toBe('sprint');
    record.noteNoise(4, 'battery');           // quieter: the sprint still stands
    expect(record.peakNoise).toBe(12);
    expect(record.loudest).toBe('sprint');
    record.noteNoise(18, 'phone');            // louder: the phone takes it
    expect(record.peakNoise).toBe(18);
    expect(record.loudest).toBe('phone');
  });

  it('the same radius twice keeps the first cause: nothing got louder', () => {
    const record = new NightRecord();
    record.noteNoise(12, 'sprint');
    record.noteNoise(12, 'phone');
    expect(record.loudest).toBe('sprint');
  });

  it('names a cause it has no word for as other, and ignores a noise of nothing', () => {
    const record = new NightRecord();
    record.noteNoise(9, 'a-ghost');           // not in LOUD_CAUSES
    expect(record.loudest).toBe('other');
    const quiet = new NightRecord();
    quiet.noteNoise(0, 'sprint');
    quiet.noteNoise(-4, 'sprint');
    quiet.noteNoise(NaN, 'sprint');
    expect(quiet.peakNoise).toBe(0);
    expect(quiet.loudest).toBe(null);
  });

  it('counts the catches and sums the minutes the clock lost', () => {
    const record = new NightRecord();
    record.noteCaught(20);
    expect(record.caught).toBe(1);
    expect(record.minutesLost).toBe(20);
    record.noteCaught(20);
    expect(record.caught).toBe(2);
    expect(record.minutesLost).toBe(40);
    // a catch that cost nothing still counts as a catch
    record.noteCaught(0);
    expect(record.caught).toBe(3);
    expect(record.minutesLost).toBe(40);
  });

  it('reset() puts a fresh night back to nothing', () => {
    const record = new NightRecord();
    record.noteNoise(12, 'sprint');
    record.noteCaught(20);
    record.reset();
    expect(record.caught).toBe(0);
    expect(record.minutesLost).toBe(0);
    expect(record.peakNoise).toBe(0);
    expect(record.loudest).toBe(null);
  });

  it('every cause the record can name has a line in the string table', () => {
    for (const cause of [...LOUD_CAUSES, NO_LOUD_CAUSE]) {
      expect(STRINGS[`end.record.loud.${cause}`], cause).toBeTypeOf('string');
      expect(STRINGS[`end.record.loud.${cause}`].trim(), cause).not.toBe('');
    }
    // and the record's own list of causes is the table's: one line each
    const loudKeys = Object.keys(STRINGS).filter((k) => k.startsWith('end.record.loud.'));
    expect(loudKeys.sort()).toEqual([...LOUD_CAUSES, NO_LOUD_CAUSE].map((c) => `end.record.loud.${c}`).sort());
  });

  it('reads a record that is not one as an untouched record, never a guess', () => {
    for (const nothing of [null, undefined, 42, 'x', {}]) {
      const view = recordView(nothing, { filed: 0, filedTotal: 5, ending: 'left' });
      expect(view.caught, String(nothing)).toBe(0);
      expect(view.minutesLost, String(nothing)).toBe(0);
      expect(view.loudest, String(nothing)).toBe(NO_LOUD_CAUSE);
      expect(view.peakNoise, String(nothing)).toBe(0);
    }
    const junk = recordView({ caught: NaN, minutesLost: -5, peakNoise: Infinity, loudest: 'nope' });
    expect(junk.caught).toBe(0);
    expect(junk.minutesLost).toBe(0);
    expect(junk.peakNoise).toBe(0);
    expect(junk.loudest).toBe(NO_LOUD_CAUSE);
  });

  it('the view carries the run\'s own numbers, not the record object', () => {
    const record = new NightRecord();
    record.noteNoise(12, 'sprint');
    record.noteCaught(20);
    record.noteCaught(20);
    const view = record.view({ filed: 3, filedTotal: 5, ending: 'left' });
    expect(view).toEqual({
      filed: 3,
      filedTotal: 5,
      caught: 2,
      minutesLost: 40,
      loudest: 'sprint',
      peakNoise: 12,
      ending: 'left',
    });
  });
});

/* ------------------------------------------------------------ the Game wiring */

/** A Game-shaped object: only what caught() and the noise notes touch. */
function makeCaughtGame() {
  const game = Object.create(Game.prototype);
  game.reduceMotion = true;                 // no vfx needed
  game.vfx = { trigger: () => true };
  game.sound = { play() {} };
  game.noise = { clear() {}, emitted: [], emit(r) { this.emitted.push(r); } };
  game.clock = new Clock();
  game.caughtTimer = 0;
  game.caughtLine = 0;
  game.caughtLineEl = { textContent: '' };
  game.caughtEl = { classList: { add() {}, remove() {} } };
  game.player = { respawn() {}, position: { x: 0, z: 0 } };
  game.manager = { startGrace() {} };
  game.events = { emit() {} };
  game.nightRecord = new NightRecord();
  game.flags = { seenNotice: false, readRecord: false, replied: false };
  game.filedTasks = [];
  game.floorNumber = 1;
  game.night = 1;
  game.remember = { nights: 0, ending: null, floor: null, filed: [] };
  game.storage = makeStorage();
  game.ended = false;
  game.guideMarker = { setVisible() {} };
  game.shown = null;
  game.hud = {
    showEnding(kind, view) { game.shown = { kind, view }; },
    hideNote() {},
  };
  return game;
}

describe('Q20: Game writes the record at the moment the thing happens', () => {
  it('a catch is one catch, and the minutes are the ones the clock lost', () => {
    const game = makeCaughtGame();
    const before = game.clock.minutes;
    Game.prototype.caught.call(game);
    expect(game.nightRecord.caught).toBe(1);
    expect(game.nightRecord.minutesLost).toBe(CONFIG.clock.caughtPenalty);
    expect(game.clock.minutes - before).toBe(CONFIG.clock.caughtPenalty);
    Game.prototype.caught.call(game);
    expect(game.nightRecord.caught).toBe(2);
    expect(game.nightRecord.minutesLost).toBe(2 * CONFIG.clock.caughtPenalty);
    // the caught-line index is Game's own counter and the record counts the same
    // event: after two full caught-and-recovered cycles the two agree
    Game.prototype.recoverFromCaught.call(game);
    Game.prototype.recoverFromCaught.call(game);
    expect(game.caughtLine).toBe(2);
    expect(game.nightRecord.caught).toBe(2);
  });

  it('a catch at the very end of the night claims only the minutes the clock took', () => {
    const game = makeCaughtGame();
    game.clock.minutes = CONFIG.clock.endMinutes - 3;   // 3 minutes to 9:00 am
    Game.prototype.caught.call(game);
    expect(game.clock.minutes).toBe(CONFIG.clock.endMinutes);
    expect(game.nightRecord.caught).toBe(1);
    expect(game.nightRecord.minutesLost).toBe(3);       // not the 20 it asked for
  });

  it('the player\'s own noise is noted with what kind of step it was', () => {
    // the four causes the movement line can write, one by one
    expect(gameSrc).toContain("this.player.crouching ? 'crouch' : (this.input && this.input.sprinting ? 'sprint' : 'walk')");
    expect(gameSrc).toContain('this.noteNoise(radius, this.player.crouching');
  });

  it('a sprint is the loudest step, a walk the next and a crouch the quietest', () => {
    const record = new NightRecord();
    const step = (radius, cause) => record.noteNoise(radius * 1, cause);
    step(CONFIG.noise.walk, 'walk');
    step(CONFIG.noise.crouch, 'crouch');
    expect(record.loudest).toBe('walk');
    step(CONFIG.noise.sprint, 'sprint');
    expect(record.loudest).toBe('sprint');
    expect(record.peakNoise).toBe(CONFIG.noise.sprint);
  });

  it('the phone, the reply, the lift and the battery swap are each noted with their cause', () => {
    // every noise Game emits by hand carries its own note, on the next line
    const pins = [
      ["this.noise.emit(PHONE_NOISE_RADIUS, at.x, at.z);", "this.noteNoise(PHONE_NOISE_RADIUS, 'phone');"],
      ["this.noise.emit(CONFIG.task.replyNoiseRadius, at.x, at.z);", "this.noteNoise(CONFIG.task.replyNoiseRadius, 'reply');"],
      ["this.noise.emit(event.radius, event.x, event.z, event.floor);", "this.noteNoise(event.radius, 'lift');"],
      ["this.noise.emit(swap.noiseRadius, this.player.position.x, this.player.position.z);", "this.noteNoise(swap.noiseRadius, 'battery');"],
    ];
    for (const [emit, note] of pins) {
      expect(gameSrc, emit).toContain(emit);      // the old line is untouched
      expect(gameSrc, note).toContain(note);
    }
  });

  it('the lift\'s own noises are noted as the lift: the click and the ding at the shaft', () => {
    // a press that only clicks (CONFIG.lift.clickNoiseRadius)
    const game = makeCaughtGame();
    game.lift = {
      press: () => ({ accepted: false, noise: { radius: CONFIG.lift.clickNoiseRadius, x: 2, z: 3 } }),
    };
    Game.prototype.pressLift.call(game);
    expect(game.noise.emitted).toEqual([CONFIG.lift.clickNoiseRadius]);
    expect(game.nightRecord.peakNoise).toBe(CONFIG.lift.clickNoiseRadius);
    expect(game.nightRecord.loudest).toBe('lift');

    // and the ding at the shaft, on every floor at once (twist 2)
    const ding = makeCaughtGame();
    const events = [1, 2, 3, 4, 5].map((floor) => ({
      floor, radius: CONFIG.lift.arriveNoiseRadius, x: 4, z: 4,
    }));
    Game.prototype.emitShaftNoise.call(ding, events);
    expect(ding.noise.emitted).toEqual(Array(5).fill(CONFIG.lift.arriveNoiseRadius));
    expect(ding.nightRecord.peakNoise).toBe(CONFIG.lift.arriveNoiseRadius);
    expect(ding.nightRecord.loudest).toBe('lift');
  });

  it('the interact system\'s noise is scaled by difficulty and noted, the printer by name', () => {
    const game = makeCaughtGame();
    game.difficulty = { noise: 1.25 };                       // Overtime
    game.tasks = { taskId: 'printer', noiseRadius: 14 };
    const scaled = Game.prototype.makeScaledNoise.call(game);
    scaled.emit(14, 1, 2);                                   // holding at the printer
    expect(game.noise.emitted).toEqual([14 * 1.25]);
    expect(game.nightRecord.peakNoise).toBe(14 * 1.25);
    expect(game.nightRecord.loudest).toBe('printer');

    // a hold pulse is the work, and so is any other task object
    const other = makeCaughtGame();
    other.difficulty = { noise: 1 };
    other.tasks = { taskId: 'file', noiseRadius: 5 };
    const work = Game.prototype.makeScaledNoise.call(other);
    work.emit(CONFIG.interact.workNoise, 1, 2);
    expect(other.nightRecord.loudest).toBe('work');
    work.emit(5, 1, 2);                                      // 'file' is not the printer
    expect(other.nightRecord.loudest).toBe('work');
    expect(other.nightRecord.peakNoise).toBe(5);
  });

  it('workNoiseCause() names the printer and nothing else', () => {
    const game = makeCaughtGame();
    game.tasks = { taskId: 'printer', noiseRadius: 14 };
    expect(Game.prototype.workNoiseCause.call(game, 14)).toBe('printer');
    expect(Game.prototype.workNoiseCause.call(game, CONFIG.interact.workNoise)).toBe('work');
    game.tasks = { taskId: 'server', noiseRadius: 9 };
    expect(Game.prototype.workNoiseCause.call(game, 9)).toBe('work');
    delete game.tasks;
    expect(Game.prototype.workNoiseCause.call(game, 9)).toBe('work');
  });

  it('endNight() hands the HUD the record the run produced', () => {
    const game = makeCaughtGame();
    game.filedTasks = ['printer', 'file', 'stamp'];
    game.nightRecord.noteCaught(20);
    game.nightRecord.noteCaught(20);
    game.nightRecord.noteNoise(12, 'sprint');
    game.nightRecord.noteNoise(14, 'printer');
    Game.prototype.endNight.call(game);

    expect(game.shown.kind).toBe('left');            // three filed: Ending B
    expect(game.shown.view.record).toEqual({
      filed: 3,
      filedTotal: 5,
      caught: 2,
      minutesLost: 40,
      loudest: 'printer',
      peakNoise: 14,
      ending: 'left',
    });
  });

  it('endNight() on a game that never kept a record still hands over honest zeros', () => {
    const game = makeCaughtGame();
    delete game.nightRecord;                          // an older Game-shaped stub
    Game.prototype.endNight.call(game);
    expect(game.shown.view.record).toEqual({
      filed: 0,
      filedTotal: 5,
      caught: 0,
      minutesLost: 0,
      loudest: NO_LOUD_CAUSE,
      peakNoise: 0,
      ending: 'left',
    });
  });

  it('the night-2 record counts the Annexe\'s own five tasks', () => {
    const game = makeCaughtGame();
    game.night = CONFIG.night.annexe;
    game.filedTasks = ['triage', 'trolley'];
    Game.prototype.endNight.call(game);
    expect(game.shown.view.record.filed).toBe(2);
    expect(game.shown.view.record.filedTotal).toBe(taskKeysFor(2).length);
    expect(taskKeysFor(2).length).toBe(5);
    expect(game.shown.view.record.ending).toBe('left');
  });

  it('the five filed fields are the task system\'s count, and five of five is the filed ending', () => {
    const game = makeCaughtGame();
    game.filedTasks = [...TASK_KEYS];
    Game.prototype.endNight.call(game);
    expect(game.shown.kind).toBe('filed');
    expect(game.shown.view.record.filed).toBe(5);
    expect(game.shown.view.record.filedTotal).toBe(5);
    expect(game.shown.view.record.ending).toBe('filed');
  });
});

/* ------------------------------------------------------------------ the rows */

describe('Q20: the record\'s five rows', () => {
  it('is one row each, in order: filed, caught, minutes, loudest, ending', () => {
    const rows = recordRows({
      filed: 3, filedTotal: 5, caught: 2, minutesLost: 40, loudest: 'sprint', ending: 'left',
    });
    expect(rows.map((r) => r.id)).toEqual(['filed', 'caught', 'minutes', 'loudest', 'ending']);
    expect(rows.map((r) => r.label)).toEqual([
      STRINGS['end.record.filed'],
      STRINGS['end.record.caught'],
      STRINGS['end.record.minutes'],
      STRINGS['end.record.loudest'],
      STRINGS['end.record.ending'],
    ]);
    expect(rows.map((r) => r.figure)).toEqual([
      '3 / 5',
      '2 times',
      '40',
      'a sprint',
      'left early',
    ]);
  });

  it('reads the four lines the brief asked for, word for word', () => {
    const rows = recordRows({
      filed: 3, filedTotal: 5, caught: 2, minutesLost: 40, loudest: 'sprint', ending: 'left',
    });
    const line = (row) => `${row.label} ${row.figure}`;
    expect(line(rows[0])).toBe('Fields filed 3 / 5');
    expect(line(rows[1])).toBe('Caught 2 times');
    expect(line(rows[2])).toBe('Minutes lost 40');
    expect(line(rows[3])).toBe('Loudest a sprint');
    expect(line(rows[4])).toBe('Ending left early');
  });

  it('an untouched record reads its honest zero, every row of it', () => {
    const rows = recordRows({ filed: 0, filedTotal: 5, caught: 0, minutesLost: 0, loudest: NO_LOUD_CAUSE, ending: 'left' });
    expect(rows[0].figure).toBe('0 / 5');
    expect(rows[1].figure).toBe('0 times');
    expect(rows[2].figure).toBe('0');
    expect(rows[3].figure).toBe(STRINGS['end.record.loud.none']);
    expect(rows[4].figure).toBe('left early');
  });

  it('one catch reads 1 time, not 1 times', () => {
    expect(recordRows({ caught: 1 }).find((r) => r.id === 'caught').figure).toBe('1 time');
    expect(recordRows({ caught: 2 }).find((r) => r.id === 'caught').figure).toBe('2 times');
    expect(recordRows({ caught: 0 }).find((r) => r.id === 'caught').figure).toBe('0 times');
  });

  it('no record at all is five honest zeros, not a crash and not a guess', () => {
    for (const nothing of [null, undefined, {}, 'x', 7]) {
      const rows = recordRows(nothing);
      expect(rows, String(nothing)).toHaveLength(5);
      expect(rows[0].figure, String(nothing)).toBe('0 / 0');
      expect(rows[1].figure, String(nothing)).toBe('0 times');
      expect(rows[2].figure, String(nothing)).toBe('0');
      expect(rows[3].figure, String(nothing)).toBe(STRINGS['end.record.loud.none']);
      expect(rows[4].figure, String(nothing)).toBe(STRINGS['end.record.ending.none']);
    }
  });

  it('a nonsense number is a zero, never NaN on the card', () => {
    const rows = recordRows({ filed: NaN, filedTotal: 'x', caught: -3, minutesLost: Infinity, loudest: 'nope', ending: 'nope' });
    expect(rows[0].figure).toBe('0 / 0');
    expect(rows[1].figure).toBe('0 times');
    expect(rows[2].figure).toBe('0');
    expect(rows[3].figure).toBe(STRINGS['end.record.loud.none']);
    expect(rows[4].figure).toBe(STRINGS['end.record.ending.none']);
    for (const row of rows) expect(row.figure).not.toContain('NaN');
  });

  it('names every ending the four kinds can reach, and no other', () => {
    for (const kind of ENDING_KEYS) {
      const figure = recordRows({ ending: kind }).find((r) => r.id === 'ending').figure;
      expect(figure, kind).toBe(STRINGS[`end.record.ending.${kind}`]);
      expect(figure.trim(), kind).not.toBe('');
    }
    const endingKeys = Object.keys(STRINGS).filter((k) => k.startsWith('end.record.ending.'));
    expect(endingKeys.sort()).toEqual(
      [...ENDING_KEYS, 'none'].map((k) => `end.record.ending.${k}`).sort(),
    );
  });

  it('names every cause the record can keep, one line each', () => {
    for (const cause of LOUD_CAUSES) {
      const figure = recordRows({ loudest: cause }).find((r) => r.id === 'loudest').figure;
      expect(figure, cause).toBe(STRINGS[`end.record.loud.${cause}`]);
    }
  });

  it('fills the templates rather than leaving a placeholder on the card', () => {
    const rows = recordRows({ filed: 4, filedTotal: 5, caught: 11, minutesLost: 220, loudest: 'lift', ending: 'disputed' });
    for (const row of rows) {
      expect(row.figure, row.id).not.toContain('{');
      expect(row.label, row.id).not.toContain('{');
    }
    expect(rows[1].figure).toBe(fill(STRINGS['end.record.caught.many'], { n: 11 }));
  });
});

/* ------------------------------------------------------------------ the HUD */

/** The minimal DOM the Hud needs, the same shape tests/night-timer.test.js uses. */
function makeDom() {
  class El {
    constructor(id) {
      this.id = id;
      this.textContent = '';
      this.className = '';
      this.style = {};
      this.dataset = {};
      this.children = [];
      this.handlers = {};
      const classes = new Set();
      this.classList = {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      };
    }
    appendChild(child) { this.children.push(child); return child; }
    addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
    setAttribute() {}
    focus() {}
  }
  const initialClasses = new Map();
  for (const m of html.matchAll(/<[^>]*id="([^"]+)"[^>]*>/g)) {
    const cls = /class="([^"]*)"/.exec(m[0]);
    initialClasses.set(m[1], cls ? cls[1].split(/\s+/).filter(Boolean) : []);
  }
  const els = new Map();
  const byId = (id) => {
    if (!els.has(id)) {
      const el = new El(id);
      for (const c of initialClasses.get(id) ?? []) el.classList.add(c);
      els.set(id, el);
    }
    return els.get(id);
  };
  const document = {
    getElementById: byId,
    querySelector: (sel) => byId(`selector:${sel}`),
    createElement: (tag) => new El(tag),
  };
  const window = { addEventListener() {} };
  return { byId, document, window };
}

describe('Q20: the ending screen prints the record', () => {
  let dom;
  let Hud;

  beforeEach(async () => {
    dom = makeDom();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    ({ Hud } = await import('../src/ui/Hud.js'));
  });

  it('writes five rows, each a label and a figure, under the ending card', () => {
    const hud = new Hud();
    hud.showEnding('left', {
      filedTasks: ['printer', 'file', 'stamp'],
      timeMinutes: 160,
      record: { filed: 3, filedTotal: 5, caught: 2, minutesLost: 40, loudest: 'sprint', peakNoise: 12, ending: 'left' },
    });

    expect(dom.byId('ending-record-label').textContent).toBe(STRINGS['end.record.label']);
    const items = dom.byId('ending-record').children;
    expect(items).toHaveLength(5);
    const line = (li) => `${li.children[0].textContent} ${li.children[1].textContent}`;
    expect(items.map((li) => li.className)).toEqual(Array(5).fill('ending-record-row'));
    expect(items.map(line)).toEqual([
      'Fields filed 3 / 5',
      'Caught 2 times',
      'Minutes lost 40',
      'Loudest a sprint',
      'Ending left early',
    ]);
    // the label and the figure are their own elements, so the figure can be
    // right-aligned under the label
    expect(items[0].children[0].className).toBe('ending-record-label');
    expect(items[0].children[1].className).toBe('ending-record-figure');
  });

  it('shows the record on all four endings, each with its own ending line', () => {
    for (const kind of ENDING_KEYS) {
      const d = makeDom();
      globalThis.document = d.document;
      globalThis.window = d.window;
      const hud = new Hud();
      hud.showEnding(kind, {
        filedTasks: kind === 'left' ? [] : [...TASK_KEYS],
        record: {
          filed: kind === 'left' ? 0 : 5,
          filedTotal: 5,
          caught: 0,
          minutesLost: 0,
          loudest: NO_LOUD_CAUSE,
          peakNoise: 0,
          ending: kind,
        },
      });
      const items = d.byId('ending-record').children;
      expect(items, kind).toHaveLength(5);
      expect(items[4].children[1].textContent, kind).toBe(STRINGS[`end.record.ending.${kind}`]);
      expect(items[1].children[1].textContent, kind).toBe('0 times');
    }
  });

  it('an ending with no record on it still reads the run\'s zeros, not a guess', () => {
    const hud = new Hud();
    hud.showEnding('filed', { filedTasks: ['printer'] });
    const items = dom.byId('ending-record').children;
    expect(items).toHaveLength(5);
    // what the HUD can know for itself: the filed list it was handed
    expect(items[0].children[1].textContent).toBe('1 / 5');
    // and the rest, honestly zero
    expect(items[1].children[1].textContent).toBe('0 times');
    expect(items[2].children[1].textContent).toBe('0');
    expect(items[3].children[1].textContent).toBe(STRINGS['end.record.loud.none']);
    expect(items[4].children[1].textContent).toBe(STRINGS['end.record.ending.filed']);
  });

  it('a second ending on the same HUD rewrites the list rather than piling it up', () => {
    const hud = new Hud();
    hud.showEnding('left', { record: { filed: 1, filedTotal: 5, caught: 1, minutesLost: 20, loudest: 'walk', ending: 'left' } });
    hud.showRecord({ filed: 5, filedTotal: 5, caught: 0, minutesLost: 0, loudest: 'phone', ending: 'filed' });
    const items = dom.byId('ending-record').children;
    // the fake DOM's textContent = '' does not clear children, so count the
    // rows the last call wrote: the first row must be the second record's
    expect(items[items.length - 5].children[1].textContent).toBe('5 / 5');
    expect(items[items.length - 1].children[1].textContent).toBe(STRINGS['end.record.ending.filed']);
  });

  it('leaves the rest of the ending card alone', () => {
    const hud = new Hud();
    hud.showEnding('disputed', {
      filedTasks: [...TASK_KEYS],
      timeMinutes: 166,
      runSeconds: 754,
      bestSeconds: 662,
      record: { filed: 5, filedTotal: 5, caught: 1, minutesLost: 20, loudest: 'printer', ending: 'disputed' },
    });
    expect(dom.byId('ending-title').textContent).toBe(STRINGS['end.title.disputed']);
    expect(dom.byId('ending-para').textContent).toBe(STRINGS['end.para.disputed']);
    expect(dom.byId('ending-time').textContent).toBe('Time taken: 2 h 46 m');
    expect(dom.byId('ending-night-time').textContent).toBe('Night time 12:34');
    expect(dom.byId('ending-tasks').children).toHaveLength(TASK_KEYS.length);
    expect(dom.byId('ending-restart').textContent).toBe(STRINGS['end.restart']);
  });
});

/* -------------------------------------------------------- the markup and CSS */

describe('Q20: the record is in the ending card in index.html', () => {
  it('carries the list and its label, empty and unfilled in the markup', () => {
    expect(html).toMatch(/<ul class="ending-record" id="ending-record"><\/ul>/);
    expect(html).toMatch(/<h2 class="ending-label" id="ending-record-label"><\/h2>/);
  });

  it('sits under the run-time row and above the restart button, inside the card', () => {
    const card = /<div class="ending-card">[\s\S]*?<\/div>\s*<\/div>/.exec(html);
    expect(card, 'the ending card').toBeTruthy();
    const order = ['id="ending-para"', 'id="ending-tasks"', 'id="ending-run"', 'id="ending-record"', 'id="ending-restart"']
      .map((id) => card[0].indexOf(id));
    expect(order.every((i) => i >= 0), 'all five elements are in the ending card').toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('no record string is written into the markup', () => {
    for (const key of Object.keys(STRINGS).filter((k) => k.startsWith('end.record.'))) {
      expect(html, key).not.toContain(`>${STRINGS[key]}<`);
    }
  });

  it('is styled as a two-column list: label left, figure right, 13 px', () => {
    const rule = (selector) => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const m = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
      expect(m, `a rule for ${selector}`).toBeTruthy();
      return m[1];
    };
    expect(rule('#ending .ending-record')).toContain('list-style: none');
    const row = rule('#ending .ending-record-row');
    expect(row).toContain('display: grid');
    expect(row).toContain('grid-template-columns: 1fr auto');
    expect(row).toContain('font-size: 13px');
    const figure = rule('#ending .ending-record-figure');
    expect(figure).toContain('text-align: right');
    expect(figure).toContain('font-variant-numeric: tabular-nums');
  });

  it('holds 4.5:1 on the ending card, in the same two inks as the run-time row', () => {
    const srgb = (c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const luminance = ([r, g, b]) => 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
    const ratio = (a, b) => {
      const la = luminance(a);
      const lb = luminance(b);
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    };
    const hex = (h) => {
      const s = h.replace('#', '');
      return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
    };
    const rule = (selector) => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)[1];
    };
    // the card over the ending backdrop over the brightest lit ceiling: the
    // same two layers tests/ui-strings.test.js measures the paragraph against
    const over = (body, background) => {
      const m = /rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/.exec(body);
      const alpha = Number(m[4]);
      return [1, 2, 3].map((i) => alpha * Number(m[i]) + (1 - alpha) * background[i - 1]);
    };
    const behind = over(
      rule('#ending .ending-card'),
      over(rule('#ending'), hex('#f0eadf')),
    );
    const colourOf = (body) => hex(/color:\s*(#[0-9a-fA-F]{3,6})/.exec(body)[1]);
    expect(ratio(colourOf(rule('#ending .ending-record-row')), behind)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(colourOf(rule('#ending .ending-record-figure')), behind)).toBeGreaterThanOrEqual(4.5);
  });

  it('fits the 360 px card: the longest label and figure stay on one line', () => {
    // 92vw of 360 px, less the phone padding (20px 18px) and the 2px border
    const content = 0.92 * 360 - 2 * 18 - 2;
    const longest = (keys) => Math.max(...keys.map((k) => STRINGS[k].length));
    const labels = ['end.record.filed', 'end.record.caught', 'end.record.minutes', 'end.record.loudest', 'end.record.ending'];
    const figures = Object.keys(STRINGS).filter((k) => k.startsWith('end.record.loud.') || k.startsWith('end.record.ending.'));
    // 13 px proportional text: a character is at most ~7.8 px (the monospace
    // figure the note card is measured with), plus the 12 px column gap
    const widest = (longest(labels) + Math.max(longest(figures), 5)) * 7.8 + 12;
    expect(content).toBeGreaterThan(widest);
    // and every one of them is one line: no record string carries a newline
    for (const key of Object.keys(STRINGS).filter((k) => k.startsWith('end.record.'))) {
      expect(STRINGS[key], key).not.toContain('\n');
    }
  });
});

/* ----------------------------------------------------------------- the pins */

describe('Q20: the old pins still hold', () => {
  it('the three source pins the earlier items set on Game\'s noise lines are intact', () => {
    expect(gameSrc).toContain('this.noise.emit(PHONE_NOISE_RADIUS, at.x, at.z)');
    expect(gameSrc).toContain('this.noise.emit(CONFIG.task.replyNoiseRadius, at.x, at.z)');
    expect(gameSrc).toContain('this.noise.emit(event.radius, event.x, event.z, event.floor)');
  });

  it('the ending picks still read the same four fields', () => {
    expect(gameSrc).toContain('const kind = pickEnding({');
    expect(gameSrc).toContain('filed: this.filedTasks.length,');
    expect(gameSrc).toContain('flags: this.flags,');
    expect(gameSrc).toContain('floorNumber: this.floorNumber,');
    expect(gameSrc).toContain('corner: inCornerOffice(this.player.position),');
  });

  it('the ending card still carries the title, paragraph, tasks, time, run row and restart', () => {
    for (const id of ['ending-title', 'ending-night', 'ending-line', 'ending-para',
      'ending-tasks-label', 'ending-tasks', 'ending-time', 'ending-run',
      'ending-night-time', 'ending-best', 'ending-restart']) {
      expect(html, id).toContain(`id="${id}"`);
    }
  });

  it('the run time and the best still read as they did', () => {
    expect(STRINGS['end.nightTime']).toBe('Night time {time}');
    expect(STRINGS['end.best']).toBe('Best {time}');
    expect(STRINGS['end.time']).toBe('Time taken: {time}');
    expect(STRINGS['end.restart']).toBe('Start a new night');
  });

  it('the record\'s own strings are the only new ones, and they all start end.record.', () => {
    const keys = Object.keys(STRINGS).filter((k) => k.startsWith('end.record.'));
    expect(keys.length).toBeGreaterThan(20);
    for (const key of keys) {
      expect(STRINGS[key], key).toBeTypeOf('string');
      expect(STRINGS[key].trim(), key).not.toBe('');
      expect(STRINGS[key], key).not.toContain('!');   // the voice never shouts
    }
  });

  it('no record string is hardcoded in the HUD', () => {
    const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const key of Object.keys(STRINGS).filter((k) => k.startsWith('end.record.'))) {
      const literal = new RegExp(`(['"\`])${escape(STRINGS[key])}['"\`]`);
      expect(hudSrc, key).not.toMatch(literal);
    }
  });

  it('the record is filled from the string table, never from a literal in the HUD', () => {
    expect(hudSrc).toContain("STRINGS['end.record.label']");
    expect(hudSrc).toContain("STRINGS['end.record.filed']");
    expect(hudSrc).toContain("STRINGS['end.record.caught']");
    expect(hudSrc).toContain("STRINGS['end.record.minutes']");
    expect(hudSrc).toContain("STRINGS['end.record.loudest']");
    expect(hudSrc).toContain("STRINGS['end.record.ending']");
  });
});
