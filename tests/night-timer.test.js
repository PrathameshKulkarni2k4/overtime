/**
 * Q5 (1): the night's real duration on the ending screen, and the best time on
 * this device.
 *
 * The number is wall-clock seconds from the moment the title overlay goes down
 * (Game.startNight) to the moment the ending screen comes up (Game.endNight).
 * It is NOT the building's clock in Clock.minutes, which jumps 40 minutes when
 * a task is filed.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  BEST_TIME_STORAGE_KEY,
  NightTimer,
  formatRunTime,
  readBestSeconds,
  writeBestSeconds,
  recordBestTime,
  Clock,
} from '../src/systems/Clock.js';
import { CONFIG } from '../src/config.js';
import { STRINGS, ENDING_KEYS } from '../src/ui/strings.js';
import { Game } from '../src/core/Game.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const html = readFileSync(root('../index.html'), 'utf8');

/** A localStorage stand-in. `fail` makes every call throw, like a full store. */
function makeStorage(seed = {}, { fail = false } = {}) {
  const data = { ...seed };
  return {
    data,
    getItem(k) {
      if (fail) throw new Error('storage refused');
      return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null;
    },
    setItem(k, v) {
      if (fail) throw new Error('storage refused');
      data[k] = String(v);
    },
  };
}

/** A hand-driven clock: now() returns milliseconds the test chooses. */
function makeClock() {
  let ms = 100000;
  return {
    now: () => ms,
    advance: (seconds) => { ms += seconds * 1000; },
    jump: (milliseconds) => { ms += milliseconds; },
  };
}

/* ------------------------------------------------------------ the stopwatch */

describe('Q5: NightTimer measures wall-clock seconds, not game minutes', () => {
  it('is not running and reports nothing before the night starts', () => {
    const clock = makeClock();
    const timer = new NightTimer({ now: clock.now });
    expect(timer.running).toBe(false);
    expect(timer.elapsedSeconds).toBe(0);
    // a night that never started has no run time at all
    expect(timer.stop()).toBeNull();
  });

  it('counts the seconds between start() and stop()', () => {
    const clock = makeClock();
    const timer = new NightTimer({ now: clock.now });
    timer.start();
    clock.advance(754);            // 12 min 34 s
    expect(timer.running).toBe(true);
    expect(timer.elapsedSeconds).toBe(754);
    const run = timer.stop();
    expect(run).toBe(754);
    expect(timer.running).toBe(false);

    // time after the ending does not move the run
    clock.advance(300);
    expect(timer.elapsedSeconds).toBe(754);
  });

  it('start() twice keeps the first start, and stop() twice keeps the first stop', () => {
    const clock = makeClock();
    const timer = new NightTimer({ now: clock.now });
    timer.start();
    clock.advance(60);
    timer.start();                 // a second click on the title overlay
    clock.advance(60);
    expect(timer.elapsedSeconds).toBe(120);
    const first = timer.stop();
    clock.advance(100);
    expect(timer.stop()).toBe(first);
    expect(first).toBe(120);
  });

  it('reset() puts it back to not-started, for a fresh night', () => {
    const clock = makeClock();
    const timer = new NightTimer({ now: clock.now });
    timer.start();
    clock.advance(10);
    timer.stop();
    timer.reset();
    expect(timer.running).toBe(false);
    expect(timer.stop()).toBeNull();
  });

  it('never goes negative when the clock steps backwards', () => {
    const timer = new NightTimer({ now: () => 5000 });
    timer.start();
    const backwards = new NightTimer({ now: (() => { let t = 1000; return () => (t -= 100); })() });
    backwards.start();
    expect(backwards.elapsedSeconds).toBe(0);
    expect(timer.elapsedSeconds).toBe(0);
  });
});

/* ------------------------------------------------------------- the readout */

describe('Q5: the run time reads like a stopwatch', () => {
  it('formats mm:ss under an hour, and h:mm:ss past one', () => {
    expect(formatRunTime(0)).toBe('0:00');
    expect(formatRunTime(9)).toBe('0:09');
    expect(formatRunTime(62)).toBe('1:02');
    expect(formatRunTime(662)).toBe('11:02');     // the brief's "Best 11:02"
    expect(formatRunTime(754)).toBe('12:34');     // the brief's "Night time 12:34"
    expect(formatRunTime(3599)).toBe('59:59');
    expect(formatRunTime(3600)).toBe('1:00:00');
    expect(formatRunTime(3725)).toBe('1:02:05');
  });

  it('rounds down to the whole second and survives rubbish', () => {
    expect(formatRunTime(12.9)).toBe('0:12');
    expect(formatRunTime(-5)).toBe('0:00');
    expect(formatRunTime(NaN)).toBe('0:00');
    expect(formatRunTime(undefined)).toBe('0:00');
    expect(formatRunTime('754')).toBe('12:34');
  });

  it('the two ending strings are the brief\'s, word for word', () => {
    expect(STRINGS['end.nightTime']).toBe('Night time {time}');
    expect(STRINGS['end.best']).toBe('Best {time}');
  });
});

/* -------------------------------------------------------------- the best */

describe('Q5: the best time on this device', () => {
  it('reads as no best when the key is missing', () => {
    expect(readBestSeconds(makeStorage())).toBeNull();
    expect(readBestSeconds(null)).toBeNull();
    expect(readBestSeconds(undefined)).toBeNull();
  });

  it('round-trips a saved best', () => {
    const storage = makeStorage();
    expect(writeBestSeconds(storage, 662)).toBe(662);
    expect(readBestSeconds(storage)).toBe(662);
    expect(JSON.parse(storage.data[BEST_TIME_STORAGE_KEY]).seconds).toBe(662);
  });

  it('a corrupt entry reads as no best, never as a number', () => {
    for (const junk of ['{', 'not json', '[]', '"12:34"', '{"seconds":"abc"}', '{"seconds":-3}',
      '{"seconds":0}', '{"seconds":null}', 'null', 'true', '']) {
      expect(readBestSeconds(makeStorage({ [BEST_TIME_STORAGE_KEY]: junk })), junk).toBeNull();
    }
  });

  it('a storage that throws reads as no best, and a write that throws is dropped', () => {
    const storage = makeStorage({}, { fail: true });
    expect(readBestSeconds(storage)).toBeNull();
    expect(writeBestSeconds(storage, 100)).toBeNull();
    // Nothing could be read, so the run that just ended is the only time there
    // is: it is what the ending screen shows. Nothing was saved, so the next
    // night starts with no best again.
    expect(recordBestTime(storage, 100)).toEqual({ best: 100, improved: true });
    expect(readBestSeconds(storage)).toBeNull();
  });

  it('refuses to write a time that is not a positive number', () => {
    const storage = makeStorage();
    for (const bad of [0, -1, NaN, null, undefined, 'x']) {
      expect(writeBestSeconds(storage, bad), String(bad)).toBeNull();
    }
    expect(storage.data[BEST_TIME_STORAGE_KEY]).toBeUndefined();
  });

  it('the first run becomes the best', () => {
    const storage = makeStorage();
    expect(recordBestTime(storage, 754)).toEqual({ best: 754, improved: true });
    expect(readBestSeconds(storage)).toBe(754);
  });

  it('a faster run replaces the best; a slower one leaves it alone', () => {
    const storage = makeStorage();
    recordBestTime(storage, 754);
    expect(recordBestTime(storage, 800)).toEqual({ best: 754, improved: false });
    expect(readBestSeconds(storage)).toBe(754);
    expect(recordBestTime(storage, 662)).toEqual({ best: 662, improved: true });
    expect(readBestSeconds(storage)).toBe(662);
  });

  it('a corrupt best is replaced by the next finished run', () => {
    const storage = makeStorage({ [BEST_TIME_STORAGE_KEY]: '{{{' });
    expect(recordBestTime(storage, 754)).toEqual({ best: 754, improved: true });
    expect(readBestSeconds(storage)).toBe(754);
  });

  it('a run with no time leaves the best as it was', () => {
    const storage = makeStorage();
    recordBestTime(storage, 662);
    expect(recordBestTime(storage, null)).toEqual({ best: 662, improved: false });
    expect(recordBestTime(storage, 0)).toEqual({ best: 662, improved: false });
    expect(readBestSeconds(storage)).toBe(662);
  });
});

/* -------------------------------------------------------- the Game wiring */

/**
 * The game's startNight() and endNight() over fakes: no renderer, no three.js
 * scene. endNight() is the shipped one, called on a Game-shaped object.
 */
function makeGame({ storage = makeStorage(), timer = null } = {}) {
  const game = Object.create(Game.prototype);
  game.ended = false;
  game.started = false;
  game.overlay = { classList: { contains: () => false, add() {} } };
  game.input = { requestLock() {} };
  game.sound = { play() {}, unlock() {} };
  game.benchSecondsFromUrl = () => 0;
  game.nightTimer = timer ?? new NightTimer({ now: () => 0 });
  game.clock = new Clock();
  game.flags = { seenNotice: false, readRecord: false, replied: false };
  game.filedTasks = [];
  game.floorNumber = 1;
  game.player = {
    position: { x: 0, z: 0 },
    // Q18: startNight() begins the opening move, which reads the player's eye
    // off the camera and its look off the player.
    camera: { position: { x: 0, y: 1.6, z: 0, set() {} }, rotation: { x: 0, y: Math.PI } },
    yaw: Math.PI,
    pitch: 0,
    hidden: false,
    crouching: false,
    bobOffset: 0,
  };
  game.guideMarker = { setVisible() {} };
  game.remember = { nights: 0, ending: null, floor: null, filed: [] };
  game.storage = storage;
  game.events = { emit() {} };
  game.shown = null;
  game.hud = {
    showEnding(kind, view) { game.shown = { kind, view }; },
    hideNote() {},
  };
  return game;
}

describe('Q5: the night is timed from startNight() to endNight()', () => {
  it('startNight() starts the timer', () => {
    const clock = makeClock();
    const game = makeGame({ timer: new NightTimer({ now: clock.now }) });
    expect(game.nightTimer.running).toBe(false);
    expect(game.startNight()).toBe(true);
    expect(game.nightTimer.running).toBe(true);
  });

  it('endNight() hands the HUD the wall-clock run and the best, and saves the best', () => {
    const clock = makeClock();
    const storage = makeStorage();
    const game = makeGame({ storage, timer: new NightTimer({ now: clock.now }) });
    game.startNight();
    clock.advance(754);            // 12:34 of real time
    // filing a task jumps the building's clock 40 minutes; the run time does not move
    game.clock.advance(CONFIG.clock.taskJump);
    Game.prototype.endNight.call(game);

    expect(game.shown.view.runSeconds).toBe(754);
    expect(game.shown.view.bestSeconds).toBe(754);
    expect(readBestSeconds(storage)).toBe(754);
  });

  it('the run time is not the in-game clock: 12 h 46 m of game time is still 12:34 real', () => {
    const clock = makeClock();
    const game = makeGame({ timer: new NightTimer({ now: clock.now }) });
    game.startNight();
    clock.advance(754);
    game.clock.minutes = CONFIG.clock.endMinutes;   // 9:00 am
    Game.prototype.endNight.call(game);
    expect(game.shown.view.timeMinutes).toBe(766);  // the in-game night, unchanged
    expect(game.shown.view.runSeconds).toBe(754);   // the real one
  });

  it('a second, faster night keeps the faster best', () => {
    const clock = makeClock();
    const storage = makeStorage();

    const first = makeGame({ storage, timer: new NightTimer({ now: clock.now }) });
    first.startNight();
    clock.advance(800);
    Game.prototype.endNight.call(first);
    expect(first.shown.view.bestSeconds).toBe(800);

    const second = makeGame({ storage, timer: new NightTimer({ now: clock.now }) });
    second.startNight();
    clock.advance(662);
    Game.prototype.endNight.call(second);
    expect(second.shown.view.runSeconds).toBe(662);
    expect(second.shown.view.bestSeconds).toBe(662);
    expect(readBestSeconds(storage)).toBe(662);

    const third = makeGame({ storage, timer: new NightTimer({ now: clock.now }) });
    third.startNight();
    clock.advance(900);
    Game.prototype.endNight.call(third);
    expect(third.shown.view.bestSeconds).toBe(662);
  });

  it('a night that never started hands no run time and leaves the best alone', () => {
    const storage = makeStorage({ [BEST_TIME_STORAGE_KEY]: '{"seconds":662}' });
    const game = makeGame({ storage });
    Game.prototype.endNight.call(game);
    expect(game.shown.view.runSeconds).toBeNull();
    expect(game.shown.view.bestSeconds).toBe(662);
    expect(readBestSeconds(storage)).toBe(662);
  });

  it('a game object with no timer at all still ends: no run time, no throw', () => {
    const game = makeGame({ storage: makeStorage() });
    game.nightTimer = undefined;
    Game.prototype.endNight.call(game);
    expect(game.shown.view.runSeconds).toBeNull();
    expect(game.shown.view.bestSeconds).toBeNull();
  });

  it('a corrupt best in storage falls back to no best, and this run becomes it', () => {
    const clock = makeClock();
    const storage = makeStorage({ [BEST_TIME_STORAGE_KEY]: 'garbage' });
    const game = makeGame({ storage, timer: new NightTimer({ now: clock.now }) });
    game.startNight();
    clock.advance(754);
    Game.prototype.endNight.call(game);
    expect(game.shown.view.bestSeconds).toBe(754);
  });

  it('the wiring is in Game.js, at the three points it has to be', () => {
    expect(gameSrc).toContain('this.nightTimer = new NightTimer()');
    expect(gameSrc).toContain('if (this.nightTimer) this.nightTimer.start()');
    expect(gameSrc).toContain('const runSeconds = this.nightTimer ? this.nightTimer.stop() : null');
    expect(gameSrc).toContain('const best = recordBestTime(this.storage, runSeconds)');
    expect(gameSrc).toContain('runSeconds,');
    expect(gameSrc).toContain('bestSeconds: best.best,');
  });
});

/* ---------------------------------------------------------------- the HUD */

/** The minimal DOM the Hud needs, the same shape tests/ui-strings.test.js uses. */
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

describe('Q5: the ending screen shows the run time and the best beside it', () => {
  let dom;
  let Hud;

  beforeEach(async () => {
    dom = makeDom();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    ({ Hud } = await import('../src/ui/Hud.js'));
  });

  it('writes "Night time 12:34" and "Best 11:02" into the ending card', () => {
    const hud = new Hud();
    hud.showEnding('filed', {
      filedTasks: ['printer', 'file', 'stamp', 'server', 'signature'],
      timeMinutes: 160,
      runSeconds: 754,
      bestSeconds: 662,
    });
    expect(dom.byId('ending-night-time').textContent).toBe('Night time 12:34');
    expect(dom.byId('ending-best').textContent).toBe('Best 11:02');
    // the row is shown, and the in-game "Time taken" line is untouched
    expect(dom.byId('ending-run').classList.contains('hidden')).toBe(false);
    expect(dom.byId('ending-time').textContent).toBe('Time taken: 2 h 40 m');
  });

  it('shows the same run time and best on all four endings', () => {
    for (const kind of ENDING_KEYS) {
      const hud = new Hud();
      hud.showEnding(kind, { runSeconds: 62, bestSeconds: 62 });
      expect(dom.byId('ending-night-time').textContent, kind).toBe('Night time 1:02');
      expect(dom.byId('ending-best').textContent, kind).toBe('Best 1:02');
    }
  });

  it('hides the row when a night has no run time', () => {
    const hud = new Hud();
    hud.showEnding('filed', { runSeconds: null, bestSeconds: null });
    expect(dom.byId('ending-night-time').textContent).toBe('');
    expect(dom.byId('ending-best').textContent).toBe('');
    expect(dom.byId('ending-run').classList.contains('hidden')).toBe(true);
  });

  it('shows only the best when there is a best but no run time', () => {
    const hud = new Hud();
    hud.showEnding('filed', { runSeconds: null, bestSeconds: 662 });
    expect(dom.byId('ending-night-time').textContent).toBe('');
    expect(dom.byId('ending-best').textContent).toBe('Best 11:02');
    expect(dom.byId('ending-run').classList.contains('hidden')).toBe(false);
  });

  it('refuses a nonsense duration rather than printing NaN', () => {
    const hud = new Hud();
    hud.showEnding('filed', { runSeconds: NaN, bestSeconds: -4 });
    expect(dom.byId('ending-night-time').textContent).toBe('');
    expect(dom.byId('ending-best').textContent).toBe('');
  });

  it('the two elements are in the ending card, beside each other', () => {
    const card = /<p class="ending-run" id="ending-run">[\s\S]*?<\/p>/.exec(html);
    expect(card, 'the ending-run row is in index.html').toBeTruthy();
    expect(card[0]).toContain('id="ending-night-time"');
    expect(card[0]).toContain('id="ending-best"');
  });
});
