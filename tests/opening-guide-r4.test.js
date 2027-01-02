/**
 * R4 — the arrow out of the opening move.
 *
 * Q18 dropped the camera from above the desk to the seat over 1.8 s, and the
 * guide marker (the glowing arrow that points at the objective) was already on
 * screen for the whole drop: the gate that hides it on the title, the pause
 * screen, the caught sheet and the ending did not know about the move. The
 * arrow floated in the opening shot, pointing at a job the player had not been
 * given yet.
 *
 * What is checked here:
 *   1. the reproduction: run the opening move and read the marker every frame -
 *      it must be off for the whole move and on from the landing frame
 *   2. the flag: `opening` is true from beginOpeningMove() to
 *      finishOpeningMove(), and a skipped move / a reduce-motion cut ends it at
 *      once, so the arrow is back on that same frame
 *   3. the guide's own rules still hold after the landing: it hides on the
 *      screens that stop the night and still points at the objective
 *   4. the two pinned lines in Game.update() the queue named are the ones this
 *      test reads, and Q18's timeline is untouched
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import { CONFIG } from '../src/config.js';
import { Game } from '../src/core/Game.js';
import { guideVisible, guideAim, GUIDE_GOAL } from '../src/systems/Guide.js';
import { buildGuideMarker } from '../src/vfx/GuideMarker.js';
import { Lighting } from '../src/systems/Lighting.js';
import { TASK_STATE, createTaskSystem } from '../src/systems/TaskSystem.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');

const START = CONFIG.clock.startMinutes;

/* ------------------------------------------------------------- the fakes */

/** A camera-shaped double: the fields the opening move writes. */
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
 * A Game-shaped object carrying what the opening move and the guide read, with
 * the REAL marker (src/vfx/GuideMarker.js) and Game.prototype's own methods, so
 * what is stepped here is the shipped code.
 */
function fakeGame(over = {}) {
  const camera = over.camera ?? fakeCamera();
  const lighting = new Lighting(new THREE.Scene());
  const { intensity, distance, decay } = CONFIG.render.lamps;
  for (let i = 0; i < 3; i++) lighting.addLamp(i * 20, 0, intensity, distance, decay);
  lighting.planShutdown(3);

  const task = createTaskSystem(CONFIG).tasks[0]; // 'printer', floor 2
  const game = {
    // the guide's rules: the night is running and nothing has stopped it
    started: true,
    ended: false,
    paused: false,
    hud: {
      paused: false,
      setUnread() { return 0; },
      mailArrived() { return 1; },
    },
    caughtTimer: 0,
    // the guide itself
    guideMarker: buildGuideMarker(CONFIG.guide),
    guide: null,
    floorNumber: task.floor,
    tasks: { state: TASK_STATE.AVAILABLE, task, emailKey: 'printer' },
    world: { liftButton: { x: 22.75, z: 14.94 } },
    interact: { items: [{ id: CONFIG.task.terminalId, x: 21, z: 27 }] },
    // the opening move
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
    opening: false,             // what the constructor sets
    firstPanelBeat: null,
    clock: {
      minutes: START,
      minutesPerSecond: CONFIG.clock.minutesPerSecond,
      startMinutes: START,
      endMinutes: CONFIG.clock.endMinutes,
      tick(dt) { this.minutes += dt * this.minutesPerSecond; },
    },
    lighting,
    input: { moveAxis: { forward: 0, strafe: 0 } },
    sound: { play() { return { stop() {} }; } },
    email: { key: 'printer', receive(key) { this.key = key; return this; } },
    events: { emit() {} },
    ...over,
  };
  for (const name of [
    'beginOpeningMove', 'updateOpeningMove', 'finishOpeningMove',
    'openingMoveSkipped', 'armFirstPanel', 'eyePose', 'deliverEmail', 'updateGuide',
  ]) {
    game[name] = (...args) => Game.prototype[name].apply(game, args);
  }
  return game;
}

/**
 * One frame of Game.update(), in the order update() runs it: the guide's gate
 * at the top (before the early returns, so the fade-out still runs on the
 * frames the night is stopped), then the opening move steps, then the guide at
 * the bottom, once the player has been stepped and the arrow can be aimed.
 * The two lines this mirrors are pinned to the source in the last describe.
 * @returns {{top:boolean, bottom:boolean}} what the gate said at each end
 */
function frame(game, dt = 1 / 60) {
  const top = CONFIG.guide.enabled && guideVisible(game);
  if (!top) {
    game.guideMarker.setVisible(false);
    game.guideMarker.update(dt, null, 0);
  }
  const opening = game.updateOpeningMove(dt);
  const bottom = CONFIG.guide.enabled && guideVisible(game);
  if (bottom) game.updateGuide(dt);
  return { top, bottom, opening };
}

/** Step the move at 60 fps until it lands, reading the marker every frame. */
function runMove(game, dt = 1 / 60, limit = 600) {
  const seen = [];
  let frames = 0;
  while (game.intro && frames < limit) {
    const r = frame(game, dt);
    seen.push({ frame: frames, opening: r.opening, visible: game.guideMarker.visible, bottom: r.bottom });
    frames += 1;
  }
  return seen;
}

/* --------------------------------------------------- 1. the reproduction */

describe('R4: the guide marker during the opening move', () => {
  it('is off for the whole move - the arrow is not in the opening shot', () => {
    const game = fakeGame();
    game.beginOpeningMove();

    const seen = runMove(game);
    expect(seen.length).toBeGreaterThan(100);              // ~1.8 s at 60 fps
    // Every frame the move is still running, the marker is off screen.
    const midMove = seen.filter((s) => s.opening);
    expect(midMove.length).toBeGreaterThan(100);
    for (const s of midMove) {
      expect(s.visible, `frame ${s.frame}: no arrow while the camera is coming down`).toBe(false);
      expect(s.bottom, `frame ${s.frame}: the guide is not aimed during the move`).toBe(false);
    }
  });

  it('shows on the landing frame, and stays on after it', () => {
    const game = fakeGame();
    game.beginOpeningMove();
    const seen = runMove(game);
    // The frame that lands the move: `opening` is false, the marker is on.
    const landing = seen.at(-1);
    expect(landing.opening).toBe(false);
    expect(landing.bottom).toBe(true);
    expect(game.guideMarker.visible).toBe(true);
    expect(game.guideMarker.strength).toBeGreaterThan(0);
    // ...and every plain frame after it keeps it on.
    for (let i = 0; i < 60; i++) {
      frame(game, 1 / 60);
      expect(game.guideMarker.visible, `frame after the landing, ${i}`).toBe(true);
    }
    expect(game.guideMarker.strength).toBeGreaterThan(0.99);   // faded fully in
  });

  it('the marker is never on screen at any point of the move, at any frame rate', () => {
    for (const dt of [1 / 30, 1 / 60, 1 / 144, 0.05]) {
      const game = fakeGame();
      game.beginOpeningMove();
      let frames = 0;
      while (game.intro && frames < 2000) {
        const before = game.intro !== null;
        const r = frame(game, dt);
        if (r.opening) expect(game.guideMarker.visible, `dt ${dt}, frame ${frames}`).toBe(false);
        expect(before).toBe(true);
        frames += 1;
      }
      expect(game.guideMarker.visible, `dt ${dt}: on at the landing`).toBe(true);
    }
  });
});

/* ----------------------------------------------------------- 2. the flag */

describe('R4: the opening flag', () => {
  it('is true from beginOpeningMove to finishOpeningMove and false after', () => {
    const game = fakeGame();
    expect(game.opening).toBe(false);          // before the title click
    game.beginOpeningMove();
    expect(game.opening).toBe(true);
    while (game.intro) game.updateOpeningMove(1 / 60);
    expect(game.opening).toBe(false);
    expect(game.intro).toBeNull();
  });

  it('a skipped move counts as ended: the arrow is on that same frame', () => {
    const game = fakeGame();
    game.beginOpeningMove();
    for (let i = 0; i < 30; i++) frame(game, 1 / 60);
    expect(game.guideMarker.visible).toBe(false);       // mid-move, still off

    // A movement key lands the move at once.
    game.input.moveAxis = { forward: 1, strafe: 0 };
    const r = frame(game, 1 / 60);
    expect(r.opening).toBe(false);                      // the move is over
    expect(game.opening).toBe(false);
    expect(game.intro).toBeNull();
    expect(r.bottom).toBe(true);
    expect(game.guideMarker.visible).toBe(true);        // ...and the guide is back
  });

  it('a reduce-motion cut ends the move on the first frame, and the guide is back', () => {
    const game = fakeGame({ reduceMotion: true });
    game.beginOpeningMove();
    expect(game.intro.seconds).toBe(0);
    const r = frame(game, 1 / 60);
    expect(r.opening).toBe(false);
    expect(game.opening).toBe(false);
    expect(game.guideMarker.visible).toBe(true);
  });

  it('no camera, no opening: the guide is never held back', () => {
    const game = fakeGame();
    game.player = { ...game.player, camera: null };
    expect(game.beginOpeningMove()).toBeNull();
    expect(game.opening).toBe(false);
    expect(guideVisible(game)).toBe(true);
    frame(game, 1 / 60);
    expect(game.guideMarker.visible).toBe(true);
  });

  it('guideVisible says so: the opening move is one of the rules', () => {
    const playing = { started: true, ended: false, paused: false, hud: { paused: false }, caughtTimer: 0 };
    expect(guideVisible({ ...playing, opening: true })).toBe(false);
    expect(guideVisible({ ...playing, opening: false })).toBe(true);
    expect(guideVisible(playing)).toBe(true);          // no flag at all: as before
  });
});

/* ------------------------------------------- 3. the guide's own rules */

describe('R4: the guide still behaves after the landing', () => {
  it('still points at the objective', () => {
    const game = fakeGame();
    game.beginOpeningMove();
    runMove(game);
    expect(game.guide, 'the guide is aimed').toBeTruthy();
    expect(game.guide.goal.kind).toBe(GUIDE_GOAL.TASK);
    expect(game.guide.goal.id).toBe('printer');
    // The aim is the real one: the marker's heading is the bearing to the goal.
    const goal = game.guide.goal;
    const player = { x: game.player.position.x, z: game.player.position.z, yaw: game.player.yaw };
    expect(game.guide.turn).toBeCloseTo(guideAim(player, goal).turn, 12);
    expect(game.guide.distance).toBeCloseTo(guideAim(player, goal).distance, 12);
    // ...and its nose is on the goal, wherever the player is facing: aiming
    // from the player at the marker's own heading is a zero turn.
    expect(guideAim({ ...player, yaw: game.guideMarker.object.rotation.y }, goal).turn).toBeCloseTo(0, 9);
  });

  it('still hides on every screen that stops the night, after the landing', () => {
    const game = fakeGame();
    game.beginOpeningMove();
    runMove(game);
    expect(game.guideMarker.visible).toBe(true);

    for (const [name, patch] of [
      ['paused', { paused: true }],
      ['the pause dialog', { hud: { paused: true } }],
      ['the ending', { ended: true }],
      ['the caught sheet', { caughtTimer: 2 }],
      ['the title', { started: false }],
    ]) {
      const g = fakeGame();
      g.beginOpeningMove();
      runMove(g);
      Object.assign(g, patch);
      for (let i = 0; i < 60; i++) frame(g, 1 / 60);
      expect(g.guideMarker.visible, name).toBe(false);
      expect(g.guideMarker.strength, name).toBe(0);
    }
  });

  it('the guide is not aimed at all while the move runs: nothing is left pointing', () => {
    const game = fakeGame();
    game.beginOpeningMove();
    for (let i = 0; i < 30; i++) frame(game, 1 / 60);
    expect(game.guide).toBeNull();          // no goal chosen, no arrow placed
    expect(game.guideMarker.object.position.y).toBe(0);
  });
});

/* ------------------------------------------------ 4. the pinned lines */

describe('R4: the pins in Game.update()', () => {
  it('the gate at the top of update() is the one this test mirrors', () => {
    expect(gameSrc).toContain('const guideOn = CONFIG.guide.enabled && guideVisible(this);');
    expect(gameSrc).toContain('this.guideMarker.setVisible(false);\n      this.guideMarker.update(dt, null, 0);');
  });

  it('the guide at the bottom of update() asks the rule again, so the landing frame shows it', () => {
    // R4: this line used to be `if (guideOn && guideVisible(this))` - `guideOn`
    // is read at the top of the frame, while the opening move is still running,
    // so it would have kept the arrow off on the frame the move lands. The
    // guide is asked fresh here, after the move has stepped, which is what
    // makes it show on the landing frame itself.
    expect(gameSrc).toContain('if (CONFIG.guide.enabled && guideVisible(this)) this.updateGuide(dt);');
    expect(gameSrc).not.toContain('if (guideOn && guideVisible(this)) this.updateGuide(dt);');
  });

  it('the opening flag is set where the move begins and cleared where it lands', () => {
    const begin = /beginOpeningMove\(\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(begin, 'Game.beginOpeningMove').toBeTruthy();
    expect(begin[1]).toContain('this.opening = true;');
    expect(begin[1]).toContain('this.opening = false;');   // the no-camera path
    const finish = /finishOpeningMove\(\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(finish, 'Game.finishOpeningMove').toBeTruthy();
    expect(finish[1]).toContain('this.opening = false;');
    // The flag is declared with the rest of the opening move's state.
    expect(gameSrc).toMatch(/this\.intro = null;\s*\n\s*this\.opening = false;/);
  });

  it('guideVisible reads the flag: the opening move is a rule of the guide', () => {
    const src = readFileSync(root('../src/systems/Guide.js'), 'utf8');
    expect(src).toContain('if (game.opening) return false;');
  });

  it('Q18 is untouched: the move still holds the clock, and the clock pin is in place', () => {
    expect(gameSrc).toContain('const opening = this.updateOpeningMove(dt);');
    expect(gameSrc).toContain('if (!opening) this.clock.tick(dt);');
    // The move still runs its whole length and lands on the last frame.
    const game = fakeGame();
    game.beginOpeningMove();
    const seen = runMove(game);
    expect(seen.length).toBeGreaterThanOrEqual(Math.round(CONFIG.intro.seconds * 60));
    expect(seen.length).toBeLessThanOrEqual(Math.round(CONFIG.intro.seconds * 60) + 1);
    // The clock is still held at 8:14 pm for the whole move, and free from the
    // landing frame (the landing frame is a play frame: `opening` is false).
    const g2 = fakeGame();
    g2.beginOpeningMove();
    while (g2.intro) {
      const r = frame(g2, 1 / 60);
      if (!r.opening) g2.clock.tick(1 / 60);
      else expect(g2.clock.minutes, 'held at 8:14 pm mid-move').toBeCloseTo(START, 10);
    }
    expect(g2.clock.minutes).toBeCloseTo(START + (1 / 60) * g2.clock.minutesPerSecond, 10);
    g2.clock.tick(1);
    expect(g2.clock.minutes).toBeGreaterThan(START);
  });

  it('the first email still arrives at the landing, with the guide on it', () => {
    const game = fakeGame();
    const played = [];
    game.sound = { play(name) { played.push(name); return { stop() {} }; } };
    game.beginOpeningMove();
    runMove(game);
    expect(played).toEqual(['new_mail']);
    expect(game.firstPanelBeat).toBeTruthy();
    expect(game.guideMarker.visible).toBe(true);
  });
});
