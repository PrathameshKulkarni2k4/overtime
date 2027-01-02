/**
 * Q18 — the first minute: the title screen drops into the seat.
 *
 * The plan's acceptance is: pressing Enter plays the move, and the night is
 * playable the moment it ends. So this file checks both halves:
 *
 *   the move      src/vfx/seatIntro.js - one smooth eased camera move of a few
 *                 seconds, the clock ticking to 8:14 pm, the first panel going
 *                 out and the first email arriving, in that order, once, with no
 *                 randomness and no timer of its own, and an offset that is
 *                 exactly zero from the frame it ends on
 *   the wiring    Game.js - Enter starts it once, the clock stands on 8:14 pm
 *                 while it plays and runs after, the first panel's death is
 *                 brought forward into it (Q11's own shutdown), the first email
 *                 arrives through Q15's delivery, and nothing gates the input
 *
 * And it pins the numbers the intro must not move: the 8:14 pm start and the
 * lift's 4 s per floor.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  createSeatIntro,
  easeInOut,
  beatTable,
  SEAT_INTRO,
  SEAT_INTRO_SECONDS,
} from '../src/vfx/seatIntro.js';
import { Game } from '../src/core/Game.js';
import { Clock, formatClockLabel } from '../src/systems/Clock.js';
import { panelStateAt } from '../src/systems/Lighting.js';
import { CONFIG } from '../src/config.js';

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const introSrc = read('../src/vfx/seatIntro.js');
const gameSrc = read('../src/core/Game.js');

/** A frame step small enough that the beats land on separate frames. */
const DT = 1 / 60;

/**
 * Play the whole move out at DT and return every beat that landed, in order.
 * @param {object} intro
 * @returns {string[]}
 */
function play(intro, dt = DT) {
  const beats = [];
  let guard = 0;
  while (intro.active && guard < 100000) {
    beats.push(...intro.update(dt));
    guard += 1;
  }
  return beats;
}

/* ------------------------------------------------------------- the move itself */

describe('Q18: the move is a few seconds of eased camera', () => {
  it('is a few seconds long, and the length is one named constant', () => {
    expect(SEAT_INTRO_SECONDS).toBeGreaterThanOrEqual(3);
    expect(SEAT_INTRO_SECONDS).toBeLessThanOrEqual(5);
    expect(SEAT_INTRO.seconds).toBe(SEAT_INTRO_SECONDS);
    expect(createSeatIntro().seconds).toBe(SEAT_INTRO_SECONDS);
    // the source has the one constant, not a number sprinkled through the file
    expect(introSrc).toContain('export const SEAT_INTRO_SECONDS =');
  });

  it('eases in and out: slow at both ends, quickest in the middle', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBe(0.5);
    expect(easeInOut(0.25)).toBeLessThan(0.25);   // still easing in
    expect(easeInOut(0.75)).toBeGreaterThan(0.75); // already easing out
    let last = -1;
    for (let i = 0; i <= 100; i++) {
      const v = easeInOut(i / 100);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
    // a straight line would not be an ease: the quarter point proves the curve
    expect(easeInOut(0.25)).toBeCloseTo(0.15625, 6);
  });

  it('starts above and behind the seat, and comes down into it', () => {
    const intro = createSeatIntro();
    // at rest before the start: no offset at all
    expect(intro.offset.y).toBe(0);
    intro.start({ yaw: Math.PI });
    // the first frame: the camera is up, back and looking down
    expect(intro.offset.y).toBe(SEAT_INTRO.from.up);
    expect(intro.offset.pitch).toBe(SEAT_INTRO.from.pitch);
    expect(Math.hypot(intro.offset.x, intro.offset.z)).toBeCloseTo(SEAT_INTRO.from.back, 6);
    // it is behind the way the player faces: forward is (-sin yaw, -cos yaw)
    expect(intro.offset.x).toBeCloseTo(Math.sin(Math.PI) * SEAT_INTRO.from.back, 6);
    expect(intro.offset.z).toBeCloseTo(Math.cos(Math.PI) * SEAT_INTRO.from.back, 6);
    // part way down: still up, but lower than the first frame
    for (let i = 0; i < 30; i++) intro.update(DT);
    expect(intro.offset.y).toBeGreaterThan(0);
    expect(intro.offset.y).toBeLessThan(SEAT_INTRO.from.up);
    expect(intro.offset.pitch).toBeGreaterThan(SEAT_INTRO.from.pitch);
  });

  it('is non-zero on every frame of the move and exactly zero on the first frame after it', () => {
    const intro = createSeatIntro();
    intro.start({ yaw: Math.PI });
    let frames = 0;
    let zeroFrames = 0;
    while (intro.active) {
      const moving = Math.abs(intro.offset.x) + Math.abs(intro.offset.y)
        + Math.abs(intro.offset.z) + Math.abs(intro.offset.pitch);
      if (moving === 0) {
        // only the last hair of the eased curve rounds to nothing
        zeroFrames += 1;
        expect(intro.progress, `frame ${frames}`).toBeGreaterThan(0.99);
      } else {
        expect(moving, `frame ${frames}`).toBeGreaterThan(0);
      }
      intro.update(DT);
      frames += 1;
    }
    expect(frames).toBeGreaterThan(1);
    expect(zeroFrames).toBeLessThan(3);
    // exactly zero - not "close enough": toBe() is Object.is, so a -0 fails too
    expect(intro.offset.x).toBe(0);
    expect(intro.offset.y).toBe(0);
    expect(intro.offset.z).toBe(0);
    expect(intro.offset.pitch).toBe(0);
    // and it stays there
    intro.update(DT);
    expect(intro.offset.y).toBe(0);
    expect(intro.offset.pitch).toBe(0);
  });

  it('lands the camera exactly at the seat when the move runs out, whatever the frame size', () => {
    for (const dt of [1 / 120, 1 / 60, 0.1, 0.5, 10]) {
      const intro = createSeatIntro();
      intro.start({ yaw: 1.2 });
      play(intro, dt);
      expect(intro.finished).toBe(true);
      expect(intro.offset.x).toBe(0);
      expect(intro.offset.y).toBe(0);
      expect(intro.offset.z).toBe(0);
      expect(intro.offset.pitch).toBe(0);
      expect(intro.progress).toBe(1);
    }
  });
});

describe('Q18: the three beats of the first minute', () => {
  it('tick the clock, put the first panel out, then deliver the first email - once each', () => {
    const intro = createSeatIntro();
    intro.start({ yaw: Math.PI });
    const beats = play(intro);
    // four clock ticks, then the panel, then the mail
    expect(beats.filter((b) => b === 'clock')).toHaveLength(SEAT_INTRO.ticks);
    expect(beats.filter((b) => b === 'panel')).toHaveLength(1);
    expect(beats.filter((b) => b === 'mail')).toHaveLength(1);
    expect(beats.indexOf('panel')).toBeGreaterThan(beats.lastIndexOf('clock'));
    expect(beats.indexOf('mail')).toBeGreaterThan(beats.indexOf('panel'));
    expect(intro.ticks).toBe(SEAT_INTRO.ticks);
    expect(intro.fired).toEqual({ clock: SEAT_INTRO.ticks, panel: true, mail: true });
  });

  it('places every beat inside the move, in the order of the table', () => {
    const table = beatTable();
    expect(table.ticks).toHaveLength(SEAT_INTRO.ticks);
    for (const t of table.ticks) {
      expect(t).toBeGreaterThan(0);
      expect(t).toBeLessThanOrEqual(SEAT_INTRO.clockBeat);
    }
    // the last tick is the clock landing on 8:14 pm
    expect(table.ticks[table.ticks.length - 1]).toBeCloseTo(SEAT_INTRO.clockBeat, 6);
    expect(table.panel).toBeGreaterThan(SEAT_INTRO.clockBeat);
    expect(table.mail).toBeGreaterThan(table.panel);
    expect(table.mail).toBeLessThan(1);
  });

  it('fires a beat on the frame it is reached, not before', () => {
    const intro = createSeatIntro();
    intro.start();
    // a step well short of the first tick: nothing has landed yet
    intro.update(0.01);
    expect(intro.ticks).toBe(0);
    expect(intro.fired.panel).toBe(false);
    expect(intro.fired.mail).toBe(false);
    // a jump to just past the panel beat: the ticks and the panel land, the mail does not
    const fired = intro.update(SEAT_INTRO.panelBeat * SEAT_INTRO_SECONDS - 0.01 + 0.02);
    expect(fired).toContain('panel');
    expect(fired).not.toContain('mail');
  });

  it('plays once: a second start() is refused, and so is a start after it has finished', () => {
    const intro = createSeatIntro();
    expect(intro.start()).toBe(true);
    expect(intro.start()).toBe(false);
    intro.update(0.5);
    const at = intro.elapsed;
    expect(intro.start()).toBe(false);
    expect(intro.elapsed).toBe(at);   // it did not start over
    play(intro);
    expect(intro.finished).toBe(true);
    expect(intro.start()).toBe(false);   // no replay after it has run out
    expect(intro.finished).toBe(true);
    expect(intro.offset.y).toBe(0);
    expect(intro.update(DT)).toEqual([]);  // and no beat fires a second time
  });

  it('runs the rest out on skip(), beats and all, and leaves no offset behind', () => {
    const intro = createSeatIntro();
    intro.start();
    intro.update(DT);
    const fired = intro.skip();
    expect(fired.filter((b) => b === 'panel')).toHaveLength(1);
    expect(fired.filter((b) => b === 'mail')).toHaveLength(1);
    expect(intro.finished).toBe(true);
    expect(intro.active).toBe(false);
    expect(intro.offset.y).toBe(0);
    expect(intro.offset.pitch).toBe(0);
    // nothing is owed after the skip
    expect(intro.update(DT)).toEqual([]);
    expect(intro.skip()).toEqual([]);
  });

  it('is deterministic: the same move twice, frame for frame, with no Math.random', () => {
    const run = () => {
      const intro = createSeatIntro();
      intro.start({ yaw: 2.1 });
      const trace = [];
      while (intro.active) {
        trace.push([intro.offset.x, intro.offset.y, intro.offset.z, intro.offset.pitch, ...intro.update(DT)]);
      }
      return trace;
    };
    expect(run()).toEqual(run());
    expect(introSrc).not.toMatch(/Math\.random/);
    // and no timer of its own: the frame loop is the only thing that drives it
    expect(introSrc).not.toMatch(/setInterval\s*\(/);
    expect(introSrc).not.toMatch(/setTimeout\s*\(/);
    expect(introSrc).not.toMatch(/requestAnimationFrame\s*\(/);
  });

  it('ignores a nonsense frame time instead of stalling or running backwards', () => {
    const intro = createSeatIntro();
    intro.start();
    expect(intro.update(NaN)).toEqual([]);
    expect(intro.update(-1)).toEqual([]);
    expect(intro.update(undefined)).toEqual([]);
    expect(intro.elapsed).toBe(0);
    expect(intro.active).toBe(true);
    expect(intro.offset.y).toBe(SEAT_INTRO.from.up);
    // and one absurdly long frame finishes the whole move rather than hanging it
    const fired = intro.update(1e6);
    expect(intro.finished).toBe(true);
    expect(fired).toContain('panel');
    expect(fired).toContain('mail');
  });
});

/* ---------------------------------------------------------------- the wiring */

/** The smallest Game a Q18 method needs: no renderer, no three.js scene. */
function makeGame({ lamps = null, yaw = Math.PI } = {}) {
  const game = Object.create(Game.prototype);
  game.clock = new Clock();
  game.seatIntro = createSeatIntro();
  game.player = {
    yaw,
    position: { x: 0, z: 0 },
    pitch: 0,
    camera: {
      position: { x: 0, y: CONFIG.player.eyeHeight, z: 0 },
      rotation: { x: 0, y: yaw },
    },
  };
  game.lighting = {
    lamps: lamps ?? [
      { deathAt: 1367, light: null },
      { deathAt: 1402, light: null },
      { deathAt: 1500, light: null },
    ],
  };
  game.hud = {
    unread: 0,
    mailArrived() { this.unread += 1; return this.unread; },
    clearUnread() { this.unread = 0; return 0; },
  };
  game.email = { key: null, receive(key) { this.key = key; return this; } };
  game.sound = { played: [], play(key) { this.played.push(key); return { stop() {} }; } };
  game.tasks = { emailKey: 'printer' };
  game.events = { emitted: [], emit(name, payload) { this.emitted.push({ name, payload }); } };
  return game;
}

/** One frame of the night's own update, as far as Q18 is concerned. */
function frame(game, dt = DT) {
  // Player.syncCamera() rewrites the camera from the seat every frame, and the
  // intro's offset is added on top of it - so the camera is re-written here too
  const seat = game.player;
  const cam = seat.camera;
  cam.position.x = seat.position.x;
  cam.position.y = CONFIG.player.eyeHeight;
  cam.position.z = seat.position.z;
  cam.rotation.x = seat.pitch;
  cam.rotation.y = seat.yaw;
  // the two lines Game.update() runs for Q18, in the order it runs them: the
  // intro's step (which applies the camera offset) and the clock, held while
  // the move plays and running from the frame it ends on
  Game.prototype.updateSeatIntro.call(game, dt);
  if (!Game.prototype.introHoldsClock.call(game)) game.clock.tick(dt);
}

/** One frame of night, as the clock sees it: 0.1 s is Loop.js's clamped frame. */
const ONE_FRAME_OF_CLOCK = CONFIG.clock.minutesPerSecond * 0.1;

describe('Q18: Enter plays the first minute once', () => {
  it('startNight() starts the move, and a second startNight() does not restart it', () => {
    const game = Object.create(Game.prototype);
    let hidden = false;
    game.overlay = { classList: { contains: () => hidden, add() { hidden = true; } } };
    game.input = { requestLock() {} };
    game.sound = { play() {}, unlock() {} };
    game.benchSecondsFromUrl = () => 0;
    game.started = false;
    game.player = { yaw: Math.PI };
    game.seatIntro = createSeatIntro();

    expect(game.startNight()).toBe(true);
    expect(game.seatIntro.started).toBe(true);
    expect(game.seatIntro.active).toBe(true);
    game.seatIntro.update(0.5);
    const at = game.seatIntro.elapsed;
    // Enter again: the overlay is down, so nothing happens - no replay
    expect(game.startNight()).toBe(false);
    expect(game.seatIntro.elapsed).toBe(at);
    // and the intro itself refuses a second start
    expect(game.seatIntro.start({ yaw: Math.PI })).toBe(false);
  });

  it('the wiring is in Game.js at the three points it has to be', () => {
    expect(gameSrc).toContain("import { createSeatIntro, SEAT_INTRO_SECONDS } from '../vfx/seatIntro.js'");
    expect(gameSrc).toContain('this.seatIntro = createSeatIntro()');
    expect(gameSrc).toContain('this.seatIntro.start({ yaw: this.player ? this.player.yaw : Math.PI })');
    expect(gameSrc).toContain('this.updateSeatIntro(dt);');
    expect(gameSrc).toContain('if (!this.introHoldsClock()) this.clock.tick(dt);');
  });

  it('the intro is the one thing that holds the clock, and nothing else in the game reads it', () => {
    // the definition and the one gate, and no other use
    expect(gameSrc.match(/introHoldsClock\(\)/g)).toHaveLength(2);
    expect(gameSrc).toContain('if (!this.introHoldsClock()) this.clock.tick(dt);');
  });
});

describe('Q18: the camera offset rides on the seat and is gone when the move ends', () => {
  it('adds the offset on top of the eye, and the eye is exact again at the end', () => {
    const game = makeGame();
    game.seatIntro.start({ yaw: Math.PI });
    frame(game);
    const eye = CONFIG.player.eyeHeight;
    expect(game.player.camera.position.y).toBeGreaterThan(eye);
    expect(game.player.camera.rotation.x).toBeLessThan(0);
    // walk the move out
    while (game.seatIntro.active) frame(game);
    expect(game.player.camera.position.x).toBe(0);
    expect(game.player.camera.position.y).toBe(eye);   // exactly the eye, not near it
    expect(game.player.camera.position.z).toBe(0);
    expect(game.player.camera.rotation.x).toBe(0);
    // the frame after it is ordinary play: the offset is still nothing
    frame(game);
    expect(game.player.camera.position.y).toBe(eye);
  });

  it('rides on the seat: the player keeps moving during the move and the camera follows', () => {
    const game = makeGame();
    game.seatIntro.start({ yaw: Math.PI });
    frame(game);
    // the Player moves the seat, the way Player.update() does every frame
    game.player.position.x = 3;
    game.player.pitch = 0.2;
    frame(game);
    // the offset is added to whatever the seat is now, not to where it started
    expect(game.player.camera.position.x).toBe(3 + game.seatIntro.offset.x);
    expect(game.player.camera.position.y).toBe(CONFIG.player.eyeHeight + game.seatIntro.offset.y);
    expect(game.player.camera.rotation.x).toBe(0.2 + game.seatIntro.offset.pitch);
  });

  it('never touches the input: the intro gates the clock and nothing else', () => {
    const game = makeGame();
    game.input = { down: () => true, moveAxis: { forward: 1, strafe: 0 } };
    game.seatIntro.start({ yaw: Math.PI });
    frame(game);
    expect(game.input.down()).toBe(true);
    expect(game.input.moveAxis.forward).toBe(1);
    // Game.update() calls the Player before the intro, with no branch on it
    const playerAt = gameSrc.indexOf('this.player.update(dt, this.input, this.map');
    const introAt = gameSrc.indexOf('this.updateSeatIntro(dt);');
    expect(playerAt).toBeGreaterThan(0);
    expect(introAt).toBeGreaterThan(playerAt);
    expect(introSrc).not.toMatch(/\binput\b/);
  });
});

describe('Q18: the clock ticks to 8:14 pm as the move settles', () => {
  it('the night starts at 8:14 pm', () => {
    expect(CONFIG.clock.startMinutes).toBe(20 * 60 + 14);
    expect(formatClockLabel(CONFIG.clock.startMinutes)).toBe('8:14 pm');
    expect(new Clock().label).toBe('8:14 pm');
  });

  it('reads 8:14 pm on every frame of the move, then runs', () => {
    const game = makeGame();
    expect(game.clock.label).toBe('8:14 pm');
    game.seatIntro.start({ yaw: Math.PI });
    let frames = 0;
    while (game.seatIntro.active) {
      frame(game);
      expect(game.clock.label, `frame ${frames}`).toBe('8:14 pm');
      frames += 1;
    }
    expect(frames).toBeGreaterThan(1);
    expect(Game.prototype.introHoldsClock.call(game)).toBe(false);
    // the clock runs from there: one game minute every 2.5 s of play (150 frames)
    for (let i = 0; i < 200; i++) frame(game);
    expect(game.clock.minutes).toBeGreaterThan(CONFIG.clock.startMinutes);
    expect(game.clock.label).not.toBe('8:14 pm');
  });

  it('counts the ticks the move makes, so the last one is the 8:14 pm the night starts on', () => {
    const game = makeGame();
    game.seatIntro.start({ yaw: Math.PI });
    while (game.seatIntro.active) {
      frame(game);
      // under every one of them the clock is still standing on 8:14 pm
      if (game.seatIntro.active) expect(game.clock.minutes).toBe(CONFIG.clock.startMinutes);
    }
    const ticks = game.events.emitted.filter((e) => e.name === 'clockTick');
    expect(ticks).toHaveLength(SEAT_INTRO.ticks);
    expect(ticks[ticks.length - 1].payload).toBe(SEAT_INTRO.ticks);
    // the frame the move ends on is the first frame of night the clock runs
    expect(game.clock.minutes).toBeGreaterThanOrEqual(CONFIG.clock.startMinutes);
    expect(game.clock.minutes).toBeLessThanOrEqual(CONFIG.clock.startMinutes + ONE_FRAME_OF_CLOCK);
  });
});

describe('Q18: the first panel goes out during the move', () => {
  it('brings the panel that would have died first forward to the minute the night stands at', () => {
    const game = makeGame();
    const before = game.lighting.lamps.map((l) => l.deathAt);
    game.seatIntro.start({ yaw: Math.PI });
    // nothing is dead before the beat
    expect(panelStateAt(game.lighting.lamps[0].deathAt, game.clock.minutes)).toBe('lit');
    while (game.seatIntro.active && !game.seatIntro.fired.panel) frame(game);
    expect(game.seatIntro.fired.panel).toBe(true);
    // the earliest one went, and only it - brought to the 8:14 pm the night stands on
    expect(game.lighting.lamps[0].deathAt).toBe(CONFIG.clock.startMinutes);
    expect(game.lighting.lamps[1].deathAt).toBe(before[1]);
    expect(game.lighting.lamps[2].deathAt).toBe(before[2]);
    // Q11's own rule puts it out: 'dead' at the minute the night stands at
    expect(panelStateAt(game.lighting.lamps[0].deathAt, game.clock.minutes)).toBe('dead');
    expect(panelStateAt(game.lighting.lamps[1].deathAt, game.clock.minutes)).toBe('lit');
    expect(game.events.emitted.some((e) => e.name === 'panelOut')).toBe(true);
  });

  it('is the Q11 schedule that decides which panel goes first, not the intro', () => {
    // the seeded order is the floor's, so the same panel goes first on every run
    const a = makeGame();
    const b = makeGame();
    for (const g of [a, b]) {
      g.seatIntro.start({ yaw: Math.PI });
      while (g.seatIntro.active) frame(g);
    }
    expect(a.lighting.lamps.map((l) => l.deathAt)).toEqual(b.lighting.lamps.map((l) => l.deathAt));
    // a different seeded order puts a different panel out
    const other = makeGame({ lamps: [{ deathAt: 1500 }, { deathAt: 1367 }, { deathAt: 1402 }] });
    other.seatIntro.start();
    while (other.seatIntro.active) frame(other);
    expect(other.lighting.lamps[1].deathAt).toBe(CONFIG.clock.startMinutes);
    expect(other.lighting.lamps[0].deathAt).toBe(1500);
  });

  it('does nothing on a floor with no panels, and never throws', () => {
    const game = makeGame({ lamps: [] });
    expect(Game.prototype.firstPanelOut.call(game)).toBeNull();
    const bare = Object.create(Game.prototype);
    expect(Game.prototype.firstPanelOut.call(bare)).toBeNull();
    Game.prototype.onSeatIntroBeat.call(bare, 'panel');   // no lighting, no events: still no throw
  });
});

describe('Q18: the first email arrives during the move', () => {
  it('goes through the Q15 delivery: the panel takes it, the ping plays, one unread', () => {
    const game = makeGame();
    game.seatIntro.start({ yaw: Math.PI });
    while (game.seatIntro.active && !game.seatIntro.fired.mail) frame(game);
    expect(game.seatIntro.fired.mail).toBe(true);
    expect(game.email.key).toBe('printer');
    expect(game.sound.played).toEqual(['new_mail']);
    expect(game.hud.unread).toBe(1);
  });

  it('counts one unread for the one mail the night boots holding', () => {
    const game = makeGame();
    // the boot mail: delivered silently, counted once (the constructor)
    Game.prototype.deliverEmail.call(game, game.tasks.emailKey, { chime: false });
    expect(game.hud.unread).toBe(1);
    expect(game.sound.played).toEqual([]);
    // the intro's arrival is the same mail: one unread, and now it pings
    expect(Game.prototype.firstEmailArrives.call(game)).toBe(1);
    expect(game.hud.unread).toBe(1);
    expect(game.sound.played).toEqual(['new_mail']);
  });

  it('delivers the mail of the night being played, not a fixed key', () => {
    const game = makeGame();
    game.tasks = { emailKey: 'triage' };
    game.seatIntro.start();
    while (game.seatIntro.active) frame(game);
    expect(game.email.key).toBe('triage');
  });
});

describe('Q18: the numbers the game depends on are untouched', () => {
  it('the night still starts at 8:14 pm and ends at 9:00 am', () => {
    expect(CONFIG.clock.startMinutes).toBe(1214);
    expect(CONFIG.clock.endMinutes).toBe(24 * 60 + 540);
    expect(formatClockLabel(CONFIG.clock.endMinutes)).toBe('9:00 am');
    // the intro is its own number: it moves nothing in the config
    expect(SEAT_INTRO_SECONDS).not.toBe(CONFIG.lift.secondsPerFloor);
    expect(introSrc).not.toMatch(/CONFIG\.clock\.(startMinutes|endMinutes)\s*=/);
  });

  it('the lift still takes 4 s a floor and the panels still die on the same schedule', () => {
    expect(CONFIG.lift.secondsPerFloor).toBe(4);
    expect(CONFIG.lighting.shutdown.firstFraction).toBe(0.2);
    expect(CONFIG.lighting.shutdown.lastFraction).toBe(0.82);
    expect(CONFIG.lighting.shutdown.minLit).toBe(1);
    expect(CONFIG.lighting.shutdown.seed).toBe(11);
    expect(CONFIG.lighting.shutdown.dyingMinutes).toBe(12);
    // the intro only brings a death forward: it never rewrites the schedule
    expect(introSrc).not.toMatch(/shutdownSchedule|planShutdown/);
  });

  it('the eye the camera lands on is the player\'s own', () => {
    expect(CONFIG.player.eyeHeight).toBeGreaterThan(1);
    expect(CONFIG.player.eyeHeight).toBeLessThan(2.5);
    // the intro adds to the eye, it does not replace it
    const game = makeGame();
    game.seatIntro.start();
    while (game.seatIntro.active) frame(game);
    expect(game.player.camera.position.y).toBe(CONFIG.player.eyeHeight);
  });
});
