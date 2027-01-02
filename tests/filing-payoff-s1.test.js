/**
 * S1 — Pay off every field filed.
 *
 * "Today filing gives a tick and a shorter clock; the building does not react.
 * Make filing the win state of the loop: the floor's lights step down, a new
 * email lands, the Manager's behaviour changes - the reward is that the night
 * gets worse. Acceptance: filing a task visibly changes the building within a
 * couple of seconds, and a test names each change."
 *
 * The three changes, and the three describes below, are named for what changed:
 *   1. filing steps the floor's lights down one step per field, clamped;
 *   2. filing lands a new email (text from the one string table);
 *   3. filing puts the Manager into a short, reversible faster-and-wider shift.
 *
 * Every one of them is reached through Game.fileTask() / Game.applyFilingPayoff()
 * on the frame the field is filed - no timers to wait for.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Game } from '../src/core/Game.js';
import { Lighting, filingDimFactor } from '../src/systems/Lighting.js';
import { Manager, filedHearingBonus, filedPatrolScale } from '../src/entities/Manager.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';
import { STRINGS, FILED_EMAIL_KEYS, filedEmailKey } from '../src/ui/strings.js';
import { EmailPanel } from '../src/ui/EmailPanel.js';

const gameSrc = readFileSync(fileURLToPath(new URL('../src/core/Game.js', import.meta.url)), 'utf8');

const LIGHT = CONFIG.lighting.filing;
const FILING = CONFIG.manager.filing;

/** A Game-shaped object: no renderer, no scene, no DOM. */
function makeGame(over = {}) {
  const game = Object.create(Game.prototype);
  game.filedTasks = [];
  game.tasks = { taskId: 'printer', clockJump: 0 };
  game.clock = { advanced: 0, advance(m) { this.advanced += m; } };
  game.sound = { played: [], play(n) { this.played.push(n); } };
  game.keycardLevel = 0;
  game.rebuildPatrol = () => {};
  game.saveNight = () => {};
  game.events = { names: [], emit(name) { this.names.push(name); } };
  game.email = { keys: [], receive(key) { this.keys.push(key); } };
  game.hud = { unread: 0, mailArrived() { this.unread += 1; return this.unread; } };
  game.lighting = null;
  game.manager = null;
  return Object.assign(game, over);
}

/** A floor's lighting, at the floor's own numbers. */
function lightingWith(count = 3) {
  const lighting = new Lighting(new THREE.Scene());
  const { intensity, distance, decay } = CONFIG.render.lamps;
  for (let i = 0; i < count; i++) lighting.addLamp(i * 20, 0, intensity, distance, decay);
  lighting.planShutdown(count);
  return lighting;
}

/** The Manager on floor 1's first patrol leg. */
function makeManager() {
  const waypoints = [new THREE.Vector3(5, 0, 19), new THREE.Vector3(41, 0, 19)];
  return new Manager(new THREE.Scene(), waypoints, FLOOR_1);
}

/* ------------------------------------------ 1. the floor's lights step down */

describe('S1: filing steps the floor\'s lights down, one step per filed field, clamped', () => {
  it('is one step of 0.06 per field and stops at 0.70 - the floor never goes pitch black', () => {
    expect(LIGHT.stepPerField).toBe(0.06);
    expect(LIGHT.floor).toBe(0.7);
    const factors = [0, 1, 2, 3, 4, 5].map(filingDimFactor);
    [1, 0.94, 0.88, 0.82, 0.76, 0.7].forEach((want, i) => expect(factors[i]).toBeCloseTo(want, 6));
    // one step per field, and the step is the config's
    expect(factors[0] - factors[1]).toBeCloseTo(LIGHT.stepPerField, 6);
    expect(factors[1] - factors[2]).toBeCloseTo(LIGHT.stepPerField, 6);
    // clamped: the sixth, tenth and hundredth field dim no further
    expect(filingDimFactor(6)).toBeCloseTo(0.7, 6);
    expect(filingDimFactor(99)).toBeCloseTo(0.7, 6);
    expect(filingDimFactor(-3)).toBe(1);
    expect(filingDimFactor(undefined)).toBe(1);
    expect(LIGHT.floor).toBeGreaterThan(0.5); // dim, not dark
  });

  it('steps the lamps, the room light and the panel glow down by that factor', () => {
    const minutes = CONFIG.clock.startMinutes; // 8:14 pm, the clock at its brightest
    const lighting = lightingWith(3);
    const lamp = lighting.lamps[0];

    lighting.update(0, minutes);
    const lampBefore = lamp.light.intensity;
    const roomBefore = lighting.hemi.intensity;

    lighting.setFiledFields(1);
    lighting.update(0, minutes);
    expect(lamp.light.intensity / lampBefore).toBeCloseTo(0.94, 6);
    expect(lighting.hemi.intensity / roomBefore).toBeCloseTo(0.94, 6);
    expect(lamp.glow).toBeCloseTo(0.94 * CONFIG.lighting.flickerBase, 6);

    lighting.setFiledFields(5);
    lighting.update(0, minutes);
    expect(lamp.light.intensity / lampBefore).toBeCloseTo(0.7, 6);
    expect(lighting.ambient.intensity / (CONFIG.lighting.ambientBase * 0.7)).toBeCloseTo(1, 6);
  });

  it('never dims below the floor, however many fields are filed', () => {
    const lighting = lightingWith(1);
    const minutes = CONFIG.clock.startMinutes;
    lighting.setFiledFields(1);
    lighting.update(0, minutes);
    const once = lighting.lamps[0].light.intensity;
    for (const filed of [2, 3, 4, 5, 6, 20]) {
      lighting.setFiledFields(filed);
      lighting.update(0, minutes);
    }
    expect(lighting.lamps[0].light.intensity / once).toBeCloseTo(LIGHT.floor / 0.94, 6);
    expect(lighting.lamps[0].light.intensity).toBeGreaterThan(0);
    expect(lighting.filedFactor).toBe(LIGHT.floor);
  });

  it('steps down on the frame a task is filed (Game.fileTask)', () => {
    const lighting = lightingWith(3);
    const game = makeGame({ lighting });
    game.fileTask();
    expect(lighting.filedFields).toBe(1);
    expect(lighting.filedFactor).toBe(0.94);
    // and the floor keeps that step on the next floor it builds
    expect(gameSrc).toContain('this.lighting.setFiledFields(this.filedTasks?.length ?? 0);');
  });
});

/* ------------------------------------------------ 2. a new email lands */

describe('S1: filing lands a new email in the inbox', () => {
  it('has one filing email per field in the one string table, sender, subject and body', () => {
    expect(FILED_EMAIL_KEYS).toEqual(['filed.1', 'filed.2', 'filed.3', 'filed.4', 'filed.5']);
    for (const key of FILED_EMAIL_KEYS) {
      expect(STRINGS[`email.${key}.from`], key).toBeTruthy();
      expect(STRINGS[`email.${key}.subject`], key).toBeTruthy();
      expect(STRINGS[`email.${key}.body`], key).toBeTruthy();
    }
    // the key is clamped to the five the table holds
    expect(filedEmailKey(1)).toBe('filed.1');
    expect(filedEmailKey(5)).toBe('filed.5');
    expect(filedEmailKey(6)).toBe('filed.5');
    expect(filedEmailKey(0)).toBe('filed.1');
  });

  it('delivers the filed email through deliverEmail, the one place a mail lands', () => {
    const game = makeGame();
    game.fileTask();
    expect(game.email.keys).toEqual(['filed.1']);
    expect(game.hud.unread).toBe(1);
    expect(game.sound.played).toContain('new_mail');

    // the second field lands the second mail
    game.tasks.taskId = 'file';
    game.fileTask();
    expect(game.email.keys).toEqual(['filed.1', 'filed.2']);
    expect(game.hud.unread).toBe(2);

    // and the fifth is the last mail there is
    for (const id of ['stamp', 'server', 'signature']) {
      game.tasks.taskId = id;
      game.fileTask();
    }
    expect(game.email.keys).toEqual(['filed.1', 'filed.2', 'filed.3', 'filed.4', 'filed.5']);
  });

  it('puts the filed mail on the panel with its text from the string table, no UI text', () => {
    const els = {};
    const el = (id) => (els[id] ??= { textContent: '', classList: { toggle() {} } });
    const document = { getElementById: el };
    const previous = globalThis.document;
    globalThis.document = document;
    try {
      const panel = new EmailPanel();
      panel.receive(filedEmailKey(1));
      expect(els['email-from'].textContent).toBe(`From: ${STRINGS['email.filed.1.from']}`);
      expect(els['email-subject'].textContent).toBe(`Subject: ${STRINGS['email.filed.1.subject']}`);
      expect(els['email-body'].textContent).toBe(STRINGS['email.filed.1.body']);
    } finally {
      globalThis.document = previous;
    }
    // the filed mail is text from the table and nothing else: Game writes no
    // literal subject, body or sender of its own
    expect(gameSrc).not.toContain(STRINGS['email.filed.1.body']);
    expect(gameSrc).not.toContain(STRINGS['email.filed.1.subject']);
    expect(gameSrc).toContain('this.deliverEmail(filedEmailKey(filed));');
  });
});

/* ------------------------------------------- 3. the Manager's behaviour */

describe('S1: filing puts the Manager into a short faster, wider-hearing shift, and he leaves it', () => {
  it('scales the shift by the filed count and clamps it', () => {
    expect(FILING.shiftSeconds).toBe(12);
    expect([0, 1, 2, 5, 9].map(filedHearingBonus)).toEqual([0, 0.6, 1.2, 2.4, 2.4]);
    expect([0, 1, 5, 9].map(filedPatrolScale)).toEqual([1, 1.05, 1.25, 1.25]);
  });

  it('walks the patrol faster while the shift runs, and at the config speed again after it', () => {
    const player = { position: new THREE.Vector3(41, 0, 3) };
    const noise = new NoiseField(10);
    // the first frame only turns him round onto the leg (waypoint 0 is where he
    // stands), so the measurement starts from the second one.
    const warmUp = (m) => m.update(1 / 60, player, noise);

    const plain = makeManager();
    warmUp(plain);
    let before = plain.position.x;
    plain.update(0.2, player, noise);
    const plainStep = plain.position.x - before;
    expect(plainStep).toBeCloseTo(CONFIG.manager.patrolSpeed * 0.2, 6);

    const shifted = makeManager();
    warmUp(shifted);
    shifted.startFiledShift(FILING.shiftSeconds, 5);
    before = shifted.position.x;
    shifted.update(0.2, player, noise);
    expect(shifted.position.x - before).toBeCloseTo(plainStep * 1.25, 5);
    expect(shifted.filedShiftActive).toBe(true);

    // the shift runs out: 12 s of 0.2 s frames and he is back at 1x
    for (let i = 0; i < 60; i++) shifted.update(0.2, player, noise);
    expect(shifted.filedShift).toBe(0);
    expect(shifted.filedShiftActive).toBe(false);
    before = shifted.position.x;
    shifted.update(0.2, player, noise);
    expect(shifted.position.x - before).toBeCloseTo(plainStep, 6);
  });

  it('hears a noise past its own radius only while the shift runs', () => {
    const player = { position: new THREE.Vector3(41, 0, 3) };
    // a noise 8 m across the room, from a step 8.4 m away: out of reach at the
    // plain radius, inside it with the shift's 0.6 m bonus for one field
    const noise = new NoiseField(10);
    noise.emit(8, 5, 19);
    expect(noise.heardAt(13.4, 19)).toBe(false);
    expect(noise.heardAt(13.4, 19, 0, 0.6)).toBe(true);

    const manager = makeManager();
    manager.position.set(13.4, 0, 19);
    manager.target.set(13.4, 0, 19);
    manager.waypoints = [new THREE.Vector3(13.4, 0, 19)];
    manager.update(1 / 60, player, noise);
    expect(manager.state).toBe('patrol'); // out of reach: he walks on

    manager.startFiledShift(FILING.shiftSeconds, 1);
    manager.update(1 / 60, player, noise);
    expect(manager.state).toBe('investigate'); // in the shift he hears it
  });

  it('is a state he enters and leaves: Game.fileTask starts it, nothing else about him moves', () => {
    const manager = makeManager();
    const route = manager.waypoints.map((p) => p.clone());
    const game = makeGame({ manager });
    game.fileTask();

    expect(manager.filedShift).toBe(FILING.shiftSeconds);
    expect(manager.filedShiftFields).toBe(1);
    // his route, his grid and his corridor are the ones he had
    expect(manager.waypoints.map((p) => p.clone())).toEqual(route);
    expect(manager.grid).toBe(FLOOR_1);
    expect(CONFIG.manager.patrolSpeed).toBe(1.5); // the config itself did not move
    expect(CONFIG.manager.chaseSpeed).toBe(2.8);
    expect(CONFIG.manager.investigateSpeed).toBe(2.2);
  });

  it('the shift only touches the patrol: a chase runs at the config chase speed', () => {
    const manager = makeManager();
    manager.startFiledShift(FILING.shiftSeconds, 5);
    // the player 3 m in front of him with a noise at his feet: he chases, and
    // he chases at 2.8 m/s, not 2.8 x 1.25
    const player = { position: new THREE.Vector3(8, 0, 19) };
    const noise = new NoiseField(10);
    noise.emit(12, 8, 19);
    const start = manager.position.clone();
    manager.update(0.1, player, noise);
    expect(manager.state).toBe('chase');
    expect(manager.moving).toBe(true);
    expect(manager.position.distanceTo(start)).toBeCloseTo(CONFIG.manager.chaseSpeed * 0.1, 5);
  });
});
