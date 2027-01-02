/**
 * Q18 — the first minute.
 *
 * The title screen drops into the seat: the camera comes down from above and
 * behind the desk to the player's eye in one smooth move, the clock lands on
 * 8:14 pm as the move ends, the first email arrives with it (the chime and the
 * unread badge, Q15), and one ceiling panel goes out inside the first minute.
 *
 * What is checked here:
 *   1. the timeline: the move's length, the clock held at 8:14 pm until it
 *      lands, the email at the landing, the first panel inside the minute
 *   2. the camera path: an ease from above/behind to the eye, no cut, no
 *      overshoot, the yaw on the short arc
 *   3. the skippable path: a movement key lands it at once, reduce motion is a
 *      cut, and the night is playable from the frame it lands
 *   4. the first panel: Lighting.planFirstPanel moves one death and leaves Q11's
 *      schedule - the count, the survivors, every other minute - exactly as it
 *      was
 *   5. the old pins: the title overlay still goes down the way the Q9/A-09/Q15
 *      tests read it, and the eleven-effect EFFECT_LIST is untouched
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import { CONFIG } from '../src/config.js';
import { Game } from '../src/core/Game.js';
import { Lighting, shutdownSchedule, panelStateAt } from '../src/systems/Lighting.js';
import { FLOORS } from '../src/world/World.js';
import {
  easeInOutCubic,
  yawDelta,
  openingStart,
  openingPose,
  openingPath,
} from '../src/vfx/openMove.js';
import { EFFECT_LIST } from '../src/vfx/effects.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const css = readFileSync(root('../src/styles.css'), 'utf8');
const html = readFileSync(root('../index.html'), 'utf8');

const START = CONFIG.clock.startMinutes; // 8:14 pm = 1214
const END = CONFIG.clock.endMinutes;
const INTRO = CONFIG.intro;
const SHUT = CONFIG.lighting.shutdown;

/* ------------------------------------------------------------- the fakes */

/** A camera-shaped double: the three fields the opening move writes. */
function fakeCamera(x = 2, y = CONFIG.player.eyeHeight, z = 3) {
  return {
    position: {
      x, y, z,
      set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; },
    },
    rotation: { x: 0, y: Math.PI, z: 0, order: 'YXZ' },
  };
}

/**
 * A Game-shaped object carrying only what the opening move reads. The methods
 * are Game.prototype's own, so what is tested is the real code.
 */
function fakeGame(over = {}) {
  const camera = over.camera ?? fakeCamera();
  const calls = { sound: [], unread: [], events: [] };
  const lighting = new Lighting(new THREE.Scene());
  const { intensity, distance, decay } = CONFIG.render.lamps;
  for (let i = 0; i < 3; i++) lighting.addLamp(i * 20, 0, intensity, distance, decay);
  lighting.planShutdown(3);

  const game = {
    player: {
      camera,
      yaw: Math.PI,
      pitch: 0,
      hidden: false,
      crouching: false,
      bobOffset: 0,
      position: { x: camera.position.x, y: 0, z: camera.position.z },
    },
    reduceMotion: false,
    intro: null,
    firstPanelBeat: null,
    clock: { minutes: START, minutesPerSecond: CONFIG.clock.minutesPerSecond, startMinutes: START, endMinutes: END, tick(dt) { this.minutes += dt * this.minutesPerSecond; } },
    lighting,
    tasks: { emailKey: 'printer' },
    input: { moveAxis: { forward: 0, strafe: 0 } },
    sound: { play(name) { calls.sound.push(name); return { stop() {} }; } },
    hud: { setUnread(n) { calls.unread.push(n); return n; } },
    email: { key: 'printer', receive(key) { this.key = key; return this; } },
    events: { emit(name, payload) { calls.events.push([name, payload]); } },
    calls,
    ...over,
  };
  game.beginOpeningMove = () => Game.prototype.beginOpeningMove.call(game);
  game.updateOpeningMove = (dt) => Game.prototype.updateOpeningMove.call(game, dt);
  game.finishOpeningMove = () => Game.prototype.finishOpeningMove.call(game);
  game.openingMoveSkipped = () => Game.prototype.openingMoveSkipped.call(game);
  game.armFirstPanel = () => Game.prototype.armFirstPanel.call(game);
  game.eyePose = () => Game.prototype.eyePose.call(game);
  game.deliverEmail = (key, opts) => Game.prototype.deliverEmail.call(game, key, opts);
  return game;
}

/** Step the move at 60 fps until it lands. Returns the frames it took. */
function runMove(game, dt = 1 / 60, limit = 600) {
  let frames = 0;
  while (game.intro && frames < limit) {
    game.updateOpeningMove(dt);
    frames += 1;
  }
  return frames;
}

/* ---------------------------------------------------------- 1. the timeline */

describe('Q18: the timeline of the first minute', () => {
  it('takes between 1.5 and 2 seconds to come down - an ease, not a cut', () => {
    expect(INTRO.seconds).toBeGreaterThanOrEqual(1.5);
    expect(INTRO.seconds).toBeLessThanOrEqual(2);
  });

  it('the move is running for its whole length and lands exactly on the last frame', () => {
    const game = fakeGame();
    game.beginOpeningMove();
    // A whole second of frames: still inside the move every one of them.
    for (let i = 0; i < 60; i++) {
      expect(game.updateOpeningMove(1 / 60), `frame ${i} is inside the move`).toBe(true);
      expect(game.intro, `frame ${i}`).not.toBeNull();
    }
    // 1.8 s at 60 fps: the landing is on the 108th or 109th frame (float sum),
    // never later and never before the move's length has gone by.
    let frames = 60;
    while (game.intro) {
      game.updateOpeningMove(1 / 60);
      frames += 1;
    }
    expect(frames).toBeGreaterThanOrEqual(Math.round(INTRO.seconds * 60));
    expect(frames).toBeLessThanOrEqual(Math.round(INTRO.seconds * 60) + 1);
    expect(game.intro).toBeNull();
  });

  it('holds the clock at 8:14 pm until the move lands, and the rule is in update()', () => {
    // The one line in update() that holds the clock: it ticks only when the
    // move is not running.
    expect(gameSrc).toContain('if (!opening) this.clock.tick(dt);');
    expect(gameSrc).toMatch(/const opening = this\.updateOpeningMove\(dt\);/);

    // The clock itself starts the night at 8:14 pm and nothing moves it during
    // the move: the move's return value is what gates the tick.
    const game = fakeGame();
    game.beginOpeningMove();
    for (let i = 0; i < 60; i++) {
      const opening = game.updateOpeningMove(1 / 60);
      if (!opening) game.clock.tick(1 / 60);
    }
    expect(game.clock.minutes).toBeCloseTo(START, 10); // still 8:14 pm, mid-move
    while (game.intro) game.updateOpeningMove(1 / 60);
    expect(game.clock.minutes).toBeCloseTo(START, 10); // landed on 8:14 pm
    // ...and from there it runs.
    game.clock.tick(1);
    expect(game.clock.minutes).toBeGreaterThan(START);
  });

  it('the first email arrives at the end of the move: the chime and the badge', () => {
    const game = fakeGame();
    game.beginOpeningMove();
    // Nothing has rung or counted while the camera is still coming down.
    expect(game.calls.sound).toEqual([]);
    expect(game.calls.unread).toEqual([0]); // the badge is held down on the title
    while (game.intro) game.updateOpeningMove(1 / 60);
    // The landing: one chime, the mail in the panel, the badge up.
    expect(game.calls.sound).toEqual(['new_mail']);
    expect(game.email.key).toBe('printer');
    expect(game.calls.events.filter(([n]) => n === 'opening')).toHaveLength(1);
  });

  it('the arrival happens once, however many frames follow', () => {
    const game = fakeGame();
    game.beginOpeningMove();
    runMove(game);
    for (let i = 0; i < 30; i++) game.updateOpeningMove(1 / 60);
    expect(game.calls.sound.filter((n) => n === 'new_mail')).toHaveLength(1);
    expect(game.finishOpeningMove()).toBe(false); // a second landing is a no-op
    expect(game.calls.sound.filter((n) => n === 'new_mail')).toHaveLength(1);
  });

  it('the first panel goes out inside the first minute, and only once', () => {
    // The number is in real seconds, so the minute is the player's minute.
    expect(INTRO.firstPanelSeconds).toBeGreaterThan(0);
    expect(INTRO.firstPanelSeconds).toBeLessThan(60);

    const game = fakeGame();
    game.beginOpeningMove();
    runMove(game);
    expect(game.firstPanelBeat).toBeTruthy();
    expect(game.firstPanelBeat.fired).toBe(false);
    const minute = game.firstPanelBeat.minute;
    // The clock minute it dies at, as a real delay from the landing.
    const seconds = (minute - game.clock.minutes) / game.clock.minutesPerSecond;
    expect(seconds).toBeCloseTo(INTRO.firstPanelSeconds, 6);
    expect(minute - START).toBeLessThan(60 * CONFIG.clock.minutesPerSecond);
    // It is the beat the lighting was handed.
    expect(game.lighting.lamps[game.lighting.firstPanelIndex].deathAt).toBeCloseTo(minute, 9);
  });
});

/* ------------------------------------------------------- 2. the camera path */

describe('Q18: the camera path', () => {
  const EYE = { x: 2, y: 1.62, z: 3, yaw: Math.PI, pitch: 0 };

  it('starts above and behind the desk, looking down at it', () => {
    const from = openingStart(EYE, EYE.yaw, INTRO);
    expect(from.y).toBeCloseTo(EYE.y + INTRO.above, 9);
    expect(from.y).toBeGreaterThan(EYE.y);
    // Behind: on the far side of the eye from the way the player faces.
    const facing = { x: -Math.sin(EYE.yaw), z: -Math.cos(EYE.yaw) };
    const offset = { x: from.x - EYE.x, z: from.z - EYE.z };
    expect(Math.hypot(offset.x, offset.z)).toBeCloseTo(INTRO.behind, 9);
    expect(offset.x * facing.x + offset.z * facing.z).toBeCloseTo(-INTRO.behind, 9);
    expect(from.pitch).toBeLessThan(0); // looking down
    expect(from.yaw).toBe(EYE.yaw);
  });

  it('is the start pose at t = 0 and exactly the eye pose at t = 1', () => {
    const from = openingStart(EYE, EYE.yaw, INTRO);
    const first = openingPose(0, from, EYE);
    for (const key of ['x', 'y', 'z', 'yaw', 'pitch']) expect(first[key]).toBeCloseTo(from[key], 12);
    const last = openingPose(1, from, EYE);
    for (const key of ['x', 'y', 'z', 'yaw', 'pitch']) expect(last[key]).toBeCloseTo(EYE[key], 12);
  });

  it('comes down without ever overshooting the eye or the start', () => {
    const from = openingStart(EYE, EYE.yaw, INTRO);
    const path = openingPath(from, EYE, { seconds: INTRO.seconds, step: 1 / 60 });
    let lastY = Infinity;
    for (const pose of path) {
      expect(pose.y).toBeLessThanOrEqual(lastY + 1e-12); // never rises
      expect(pose.y).toBeGreaterThanOrEqual(EYE.y - 1e-9); // never below the eye
      expect(pose.y).toBeLessThanOrEqual(from.y + 1e-9); // never above the start
      // A straight line from the start to the eye: no sideways drift.
      expect(pose.x).toBeGreaterThanOrEqual(Math.min(from.x, EYE.x) - 1e-9);
      expect(pose.x).toBeLessThanOrEqual(Math.max(from.x, EYE.x) + 1e-9);
      expect(pose.z).toBeGreaterThanOrEqual(Math.min(from.z, EYE.z) - 1e-9);
      expect(pose.z).toBeLessThanOrEqual(Math.max(from.z, EYE.z) + 1e-9);
      lastY = pose.y;
    }
    expect(path[0].y).toBeCloseTo(from.y, 12);
    expect(path.at(-1).y).toBeCloseTo(EYE.y, 12);
  });

  it('eases: slow at the title, fastest in the middle, landing with no velocity', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 12);
    // A cut would be linear; this is not.
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
    expect(easeInOutCubic(0.75)).toBeGreaterThan(0.75);
    // Monotonic.
    let last = -1;
    for (let i = 0; i <= 100; i++) {
      const v = easeInOutCubic(i / 100);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
    // The per-frame descent: small at both ends, biggest in the middle.
    const from = openingStart(EYE, EYE.yaw, INTRO);
    const path = openingPath(from, EYE, { seconds: INTRO.seconds, step: 1 / 60 });
    const drops = path.slice(1).map((pose, i) => path[i].y - pose.y);
    const mid = drops[Math.floor(drops.length / 2)];
    expect(drops[0]).toBeLessThan(mid * 0.5);
    expect(drops.at(-1)).toBeLessThan(mid * 0.5);
    expect(Math.max(...drops)).toBeCloseTo(mid, 1);
  });

  it('turns the yaw the short way round and never spins', () => {
    expect(yawDelta(0, 0.1)).toBeCloseTo(0.1, 12);
    expect(yawDelta(Math.PI - 0.05, -Math.PI + 0.05)).toBeCloseTo(0.1, 9);
    const from = openingStart(EYE, Math.PI, INTRO);
    const turned = { ...EYE, yaw: Math.PI - 0.3, pitch: 0.2 };
    const path = openingPath(from, turned, { seconds: INTRO.seconds, step: 1 / 60 });
    for (const pose of path) {
      expect(Math.abs(pose.yaw - Math.PI)).toBeLessThanOrEqual(0.3 + 1e-9);
      expect(pose.pitch).toBeLessThanOrEqual(0.2 + 1e-9);
      expect(pose.pitch).toBeGreaterThanOrEqual(INTRO.pitch - 1e-9);
    }
  });

  it('writes the pose onto the camera, frame by frame, and lands on the eye', () => {
    const game = fakeGame();
    const camera = game.player.camera;
    const eye = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    game.beginOpeningMove();
    game.updateOpeningMove(1 / 60);
    // The first frame is already off the eye, above it, and looking down.
    expect(camera.position.y).toBeGreaterThan(eye.y);
    expect(camera.rotation.x).toBeLessThan(0);
    // Walk the rest of it: the camera comes down to the eye and stays there.
    let last = camera.position.y;
    while (game.intro) {
      game.updateOpeningMove(1 / 60);
      expect(camera.position.y).toBeLessThanOrEqual(last + 1e-12);
      last = camera.position.y;
    }
    expect(camera.position.y).toBeCloseTo(eye.y, 9);
    expect(camera.rotation.x).toBeCloseTo(0, 9);
    expect(camera.rotation.y).toBeCloseTo(game.player.yaw, 9);
    // The move is over: nothing writes the camera any more.
    game.updateOpeningMove(1 / 60);
    expect(camera.position.y).toBeCloseTo(eye.y, 9);
  });

  it('the destination is the Player\'s own eye, not the camera the move is writing', async () => {
    // eyePose() mirrors Player.syncCamera(): standing, crouching, hiding and
    // the head bob. A real Player is the check that the mirror is exact - if
    // the Player's eye rule ever moves, this fails and the move is re-pointed.
    const { Player } = await import('../src/player/Player.js');
    const player = new Player(new THREE.Scene(), { x: 1, z: 2 });
    const game = { player };

    const cases = [
      () => { player.hidden = false; player.crouching = false; player.bobOffset = 0; },
      () => { player.crouching = true; },
      () => { player.crouching = false; player.hidden = true; },
      () => { player.hidden = false; player.bobOffset = 0.03; },
    ];
    for (const set of cases) {
      set();
      player.syncCamera();
      const eye = Game.prototype.eyePose.call(game);
      expect(eye.x).toBeCloseTo(player.camera.position.x, 12);
      expect(eye.y).toBeCloseTo(player.camera.position.y, 12);
      expect(eye.z).toBeCloseTo(player.camera.position.z, 12);
      expect(eye.yaw).toBeCloseTo(player.camera.rotation.y, 12);
      expect(eye.pitch).toBeCloseTo(player.camera.rotation.x, 12);
    }
  });

  it('follows the player: the pose eases to wherever the eye is this frame', () => {
    const game = fakeGame();
    const camera = game.player.camera;
    game.beginOpeningMove();
    // Halfway in, the player has walked a metre and turned.
    for (let i = 0; i < 54; i++) game.updateOpeningMove(1 / 60);
    game.player.position.x += 1;
    game.player.yaw = Math.PI - 0.4;
    camera.position.x += 1;
    camera.rotation.y = Math.PI - 0.4;
    game.updateOpeningMove(1 / 60);
    // Still above the eye, and heading for the new one.
    expect(camera.position.y).toBeGreaterThan(1.62);
    while (game.intro) game.updateOpeningMove(1 / 60);
    expect(camera.position.x).toBeCloseTo(3, 9);
    expect(camera.rotation.y).toBeCloseTo(Math.PI - 0.4, 9);
  });
});

/* ----------------------------------------------------- 3. the skippable path */

describe('Q18: the move is skippable and blocks nothing', () => {
  it('a movement key lands it at once - the camera is at the eye, not mid-air', () => {
    const game = fakeGame();
    const camera = game.player.camera;
    const eyeY = camera.position.y;
    game.beginOpeningMove();
    for (let i = 0; i < 30; i++) game.updateOpeningMove(1 / 60);
    expect(camera.position.y).toBeGreaterThan(eyeY); // mid-move

    // W (or the stick, or the pad - all of them are moveAxis) goes down.
    game.input.moveAxis = { forward: 1, strafe: 0 };
    expect(game.updateOpeningMove(1 / 60)).toBe(false);
    expect(game.intro).toBeNull();
    // The landing did the whole landing: clock free, email arrived, panel armed.
    expect(game.calls.sound).toContain('new_mail');
    expect(game.firstPanelBeat).toBeTruthy();
  });

  it('a strafe key skips it too, and a still player does not', () => {
    const game = fakeGame();
    game.beginOpeningMove();
    game.input.moveAxis = { forward: 0, strafe: -1 };
    expect(game.openingMoveSkipped()).toBe(true);
    game.input.moveAxis = { forward: 0, strafe: 0 };
    expect(game.openingMoveSkipped()).toBe(false);
    expect(game.updateOpeningMove(1 / 60)).toBe(true); // still coming down
  });

  it('a skipped move is over for good: the night is playable from that frame', () => {
    const game = fakeGame();
    game.beginOpeningMove();
    game.input.moveAxis = { forward: 1, strafe: 0 };
    game.updateOpeningMove(1 / 60);
    // Every later frame is a plain frame: no move, no camera write.
    for (let i = 0; i < 60; i++) expect(game.updateOpeningMove(1 / 60)).toBe(false);
    expect(game.intro).toBeNull();
    // ...and the clock is free again: update() ticks it when the move is over.
    game.clock.tick(0.5);
    expect(game.clock.minutes).toBeCloseTo(START + 0.5 * game.clock.minutesPerSecond, 9);
  });

  it('reduce motion makes the move a cut: the first frame after the title is the seat', () => {
    const game = fakeGame({ reduceMotion: true });
    const camera = game.player.camera;
    const eyeY = camera.position.y;
    game.beginOpeningMove();
    expect(game.intro.seconds).toBe(0);
    expect(game.updateOpeningMove(1 / 60)).toBe(false);
    expect(game.intro).toBeNull();
    expect(camera.position.y).toBe(eyeY); // never left the eye
    expect(game.calls.sound).toContain('new_mail');
  });

  it('the night is simulated right through the move: nothing returns early', () => {
    // updateOpeningMove only writes the camera; it is called from the middle of
    // update() with no return after it.
    const at = gameSrc.indexOf('const opening = this.updateOpeningMove(dt);');
    expect(at).toBeGreaterThan(0);
    const between = gameSrc.slice(at, gameSrc.indexOf('this.playPlayerFootstep();', at));
    expect(between).not.toMatch(/\breturn\b/);
    // The title is still down for the whole night, and the move is begun from
    // startNight() - the same call the Enter key and a click make.
    expect(gameSrc).toMatch(/this\.beginOpeningMove\(\);\s*\n\s*return true;/);
  });
});

/* -------------------------------------------------------- 4. the first panel */

describe('Q18: the first panel, without touching the Q11 schedule', () => {
  function lightingWith(count) {
    const lighting = new Lighting(new THREE.Scene());
    const { intensity, distance, decay } = CONFIG.render.lamps;
    for (let i = 0; i < count; i++) lighting.addLamp(i * 20, 0, intensity, distance, decay);
    const planned = lighting.planShutdown(count);
    return { lighting, planned };
  }

  it('brings the panel that would have died first forward, and no other', () => {
    const { lighting, planned } = lightingWith(3);
    const deaths = planned.map((d, i) => [i, d]).filter(([, d]) => d != null).sort((a, b) => a[1] - b[1]);
    const earliest = deaths[0][0];
    const minute = START + INTRO.firstPanelSeconds * CONFIG.clock.minutesPerSecond;

    const index = lighting.planFirstPanel(minute);
    expect(index).toBe(earliest);
    expect(lighting.firstPanelIndex).toBe(earliest);
    expect(lighting.lamps[index].deathAt).toBe(minute);
    // Every other panel keeps the minute Q11 gave it, and the survivors still
    // burn all night.
    lighting.lamps.forEach((lamp, i) => {
      if (i === index) return;
      expect(lamp.deathAt, `panel ${i} kept its minute`).toBe(planned[i]);
    });
    expect(lighting.lamps.filter((l) => l.deathAt == null)).toHaveLength(SHUT.minLit);
  });

  it('does not re-plan the night: the same number of panels die, at the same late minutes', () => {
    for (const n of [1, 2, 3, 5]) {
      const { lighting, planned } = lightingWith(n);
      const before = planned.filter((d) => d != null).length;
      lighting.planFirstPanel(START + 4.4);
      const after = lighting.lamps.map((l) => l.deathAt).filter((d) => d != null);
      expect(after, `floor of ${n} panels`).toHaveLength(before);
      // The other deaths are the schedule's own, untouched.
      const kept = after.filter((d) => d !== START + 4.4).sort((a, b) => a - b);
      const late = planned.filter((d) => d != null).sort((a, b) => a - b).slice(1);
      expect(kept).toEqual(late);
    }
    // shutdownSchedule itself is a pure function and never saw the beat.
    expect(shutdownSchedule(3)).toEqual(shutdownSchedule(3));
  });

  it('dies inside the first minute and stays dead for the rest of the night', () => {
    const { lighting } = lightingWith(3);
    const minute = START + INTRO.firstPanelSeconds * CONFIG.clock.minutesPerSecond;
    const index = lighting.planFirstPanel(minute);
    const lamp = lighting.lamps[index];

    lighting.update(1 / 60, START);
    expect(lamp.state, 'it stutters from the start of the night').toBe('flickering');
    expect(lamp.light.intensity).toBeGreaterThan(0);

    lighting.update(1 / 60, minute - 0.01);
    expect(lamp.state).toBe('flickering');

    lighting.update(1 / 60, minute);
    expect(lamp.state).toBe('dead');
    expect(lamp.light.intensity).toBe(0);
    expect(lamp.glow).toBe(0);
    expect(lighting.deadCount).toBe(1);

    for (const later of [minute + 1, END - 60, END]) {
      lighting.update(1 / 60, later);
      expect(lamp.state, `at ${later}`).toBe('dead');
    }
    // The floor still has its burning panels at the end of the night.
    expect(lighting.lamps.filter((l) => l.state !== 'dead').length).toBeGreaterThanOrEqual(SHUT.minLit);
  });

  it('one panel, one death: the beat adds nothing to the schedule', () => {
    const { lighting, planned } = lightingWith(3);
    const minute = START + INTRO.firstPanelSeconds * CONFIG.clock.minutesPerSecond;
    lighting.planFirstPanel(minute);
    // The night still ends with the same number of dead panels Q11 planned.
    lighting.update(1 / 60, END);
    expect(lighting.deadCount).toBe(planned.filter((d) => d != null).length);
  });

  it('has nothing to bring forward on a floor where every panel burns all night', () => {
    const { lighting } = lightingWith(1);
    expect(lighting.planFirstPanel(START + 4.4)).toBeNull();
    expect(lighting.firstPanelIndex).toBeNull();
    expect(lighting.lamps[0].deathAt).toBeNull();
  });

  it('ignores a minute that is not a number', () => {
    const { lighting } = lightingWith(3);
    expect(lighting.planFirstPanel(undefined)).toBeNull();
    expect(lighting.planFirstPanel(NaN)).toBeNull();
    expect(lighting.lamps.filter((l) => l.deathAt != null)).toHaveLength(2);
  });

  it('a fresh planShutdown clears the beat, so a new floor starts from the schedule', () => {
    const { lighting } = lightingWith(3);
    lighting.planFirstPanel(START + 4.4);
    expect(lighting.firstPanelIndex).not.toBeNull();
    lighting.planShutdown(3);
    expect(lighting.firstPanelIndex).toBeNull();
    expect(lighting.lamps.map((l) => l.deathAt)).toEqual(shutdownSchedule(3));
  });

  it('Game arms the beat from the clock it is actually running at', () => {
    const game = fakeGame();
    game.beginOpeningMove();
    runMove(game);
    const minute = game.firstPanelBeat.minute;
    expect(minute).toBeCloseTo(START + INTRO.firstPanelSeconds * CONFIG.clock.minutesPerSecond, 9);
    // Slower clock (assisted difficulty scales it): the same real seconds.
    const slow = fakeGame();
    slow.clock.minutesPerSecond = CONFIG.clock.minutesPerSecond * 0.8;
    slow.beginOpeningMove();
    runMove(slow);
    const seconds = (slow.firstPanelBeat.minute - START) / slow.clock.minutesPerSecond;
    expect(seconds).toBeCloseTo(INTRO.firstPanelSeconds, 9);
  });

  it('a floor change re-arms a beat that has not gone out yet, and never after it has', () => {
    // The re-arm is in applyLamps, after Q11's planShutdown.
    expect(gameSrc).toMatch(/this\.lighting\.planShutdown\(lamps\.length\);[\s\S]{0,600}this\.lighting\.planFirstPanel\(this\.firstPanelBeat\.minute\)/);
    // The beat is spent once its minute is reached, and marked fired in update().
    expect(gameSrc).toMatch(/this\.firstPanelBeat && !this\.firstPanelBeat\.fired && this\.clock\.minutes >= this\.firstPanelBeat\.minute/);

    const { lighting } = (() => {
      const l = new Lighting(new THREE.Scene());
      const { intensity, distance, decay } = CONFIG.render.lamps;
      for (let i = 0; i < 3; i++) l.addLamp(i * 20, 0, intensity, distance, decay);
      l.planShutdown(3);
      return { lighting: l };
    })();
    const beat = { minute: START + 4.4, fired: false };
    lighting.planFirstPanel(beat.minute);           // armed on floor 1
    lighting.planShutdown(3);                       // the player takes the lift
    expect(lighting.firstPanelIndex).toBeNull();
    lighting.planFirstPanel(beat.minute);           // ...and it is put back
    expect(lighting.lamps.filter((l) => l.deathAt === beat.minute)).toHaveLength(1);
    lighting.update(1 / 60, END);
    beat.fired = true;
    lighting.planShutdown(3);                       // a later floor: no beat
    expect(lighting.lamps.filter((l) => l.deathAt === beat.minute)).toHaveLength(0);
  });

  it('the beat reads as dead at its minute through panelStateAt too', () => {
    const minute = START + INTRO.firstPanelSeconds * CONFIG.clock.minutesPerSecond;
    expect(panelStateAt(minute, minute - 1)).toBe('flickering');
    expect(panelStateAt(minute, minute)).toBe('dead');
  });
});

/* ------------------------------------------------------------ 5. the old pins */

describe('Q18: the pins the other files read are still true', () => {
  it('the title still goes down from startNight, on the same class', () => {
    const body = /startNight\(\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(body, 'Game.startNight').toBeTruthy();
    expect(body[1]).toContain("classList.add('hidden')");
    expect(body[1]).toContain('requestLock');
    expect(body[1]).toContain('unlock()');
    expect(body[1]).toContain("play('ambient_bed')");
    expect(body[1]).toContain("play('hum')");
    expect(body[1]).toContain('hideNightPicker()');
    // Q18: and it is the one place the move begins.
    expect(body[1]).toContain('this.beginOpeningMove()');
  });

  it('the boot mail is still the silent one, and its badge waits for the arrival', () => {
    expect(gameSrc).toMatch(/this\.deliverEmail\(this\.tasks\.emailKey, \{ chime: false \}\)/);
    // ...and the night's arrival is the chiming one, at the end of the move.
    expect(gameSrc).toMatch(/finishOpeningMove\(\) \{[\s\S]*?this\.deliverEmail\(this\.tasks\.emailKey\);/);
    expect(gameSrc).toMatch(/sound\.play\('new_mail'\)/);
    // The badge is held at zero at boot and on a night change, so nothing is
    // unread on the title.
    expect(gameSrc).toContain('this.hud.setUnread(0);');
  });

  it('the title overlay is still a focusable button in the markup', () => {
    const tag = /<div[^>]*id="overlay"[^>]*>/.exec(html);
    expect(tag).toBeTruthy();
    expect(tag[0]).toContain('role="button"');
    expect(tag[0]).toContain('tabindex="0"');
  });

  it('the title fades out instead of vanishing in one frame', () => {
    // A fade, not a display cut: the hidden state is an opacity transition.
    const hidden = /#overlay\.hidden \{([^}]*)\}/.exec(css);
    expect(hidden, '#overlay.hidden').toBeTruthy();
    expect(hidden[1]).not.toMatch(/display:\s*none/);
    expect(hidden[1]).toMatch(/opacity:\s*0/);
    expect(hidden[1]).toMatch(/pointer-events:\s*none/);
    expect(hidden[1]).toMatch(/visibility:\s*hidden/);
    // The overlay carries the transition, and its length is the config's.
    const rule = /#overlay \{([^}]*)\}/.exec(css);
    expect(rule, '#overlay').toBeTruthy();
    expect(rule[1]).toMatch(/transition:[^;]*opacity/);
    expect(rule[1]).toContain(`--title-fade: ${INTRO.titleFade}s`);
    // The fade is shorter than the move, so the title is gone before the seat.
    expect(INTRO.titleFade).toBeLessThanOrEqual(INTRO.seconds);
    // The picker still paints above the title (the night-picker test's pin).
    const overlayZ = Number(/#overlay \{[^}]*z-index: (\d+)/.exec(css)[1]);
    expect(overlayZ).toBe(12);
  });

  it('the effects registry is untouched: still the eleven Q11/vfx.test.js pins', () => {
    expect(EFFECT_LIST).toHaveLength(11);
    // The opening move is driven from Game, like the guide marker, and is not
    // a twelfth effect: no entry, no draw call, no config key in the vfx block.
    expect(EFFECT_LIST.map((e) => e.name)).not.toContain('openingMove');
    expect(EFFECT_LIST.map((e) => e.name)).not.toContain('opening');
  });

  it('the camera move allocates no three.js object and runs no timer', () => {
    const src = readFileSync(root('../src/vfx/openMove.js'), 'utf8');
    expect(src).not.toMatch(/setInterval\s*\(/);
    expect(src).not.toMatch(/setTimeout\s*\(/);
    expect(src).not.toMatch(/requestAnimationFrame\s*\(/);
    expect(src).not.toMatch(/new THREE\./);
    expect(src).not.toMatch(/Math\.random/);
  });
});
