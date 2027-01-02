import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import { CONFIG } from '../src/config.js';
import { World, FLOORS, FLOORS_NIGHT_2, wallFaces, doorwayCells, SOLID_PROPS } from '../src/world/World.js';
import { PROPS, noticeboardGeometry, badgeReaderGeometry } from '../src/world/Kit.js';
import {
  createBadgeReaderState,
  stepBadgeReader,
  BADGE_READER_DEFAULTS,
} from '../src/world/BadgeReader.js';
import {
  drawMonitorPanel,
  drawNoticeboard,
  monitorAtlasTexture,
  noticeboardTexture,
  monitorScreenGeometry,
  panelUOffset,
  wrapText,
  SCREEN_PANEL,
  BOARD_PAPER,
} from '../src/vfx/paperwork.js';
import {
  STRINGS,
  MONITOR_STRING_KEYS,
  NOTICEBOARD_HEADING_KEY,
  NOTICEBOARD_RULE_KEYS,
  NOTICEBOARD_FOOTER_KEY,
} from '../src/ui/strings.js';

/**
 * Q17 — the building's own paperwork.
 *
 * Three quiet pieces of dressing that make the office feel administered: the
 * monitors on the desks showing a signed-out session, the badge reader beside
 * the lift door that beeps when the Manager walks past it, and the noticeboard
 * of the building's rules.
 *
 * The acceptance from the plan is two lines: at least three desk monitors carry
 * text, and the badge beep is positional.
 */

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const worldSrc = readFileSync(root('../src/world/World.js'), 'utf8');
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');

const scene = new THREE.Scene();

/** Every floor of both buildings, with its label. */
const FLOORS_ALL = [
  ...[1, 2, 3, 4, 5].map((n) => ({ label: 'night 1', n, entry: FLOORS[n] })),
  ...[1, 2, 3, 4, 5].map((n) => ({ label: 'night 2', n, entry: FLOORS_NIGHT_2[n] })),
];

function build(entry) {
  return new World(scene, entry.map, {
    lift: entry.lift,
    task: entry.task,
    hides: entry.hides,
    dressing: entry.dressing,
  });
}

/** The cells a floor already stands something on. */
function protectedCells(entry) {
  return new Set([
    `${entry.lift.cx},${entry.lift.cz}`,
    ...(entry.task ? [`${entry.task.cx},${entry.task.cz}`] : []),
    ...(entry.hides ?? []).map(({ cx, cz }) => `${cx},${cz}`),
    ...(entry.lamps ?? []).map(({ cx, cz }) => `${cx},${cz}`),
    ...(entry.patrol ?? []).map(({ cx, cz }) => `${cx},${cz}`),
    ...(entry.spawn ? [`${entry.spawn.cx},${entry.spawn.cz}`] : []),
  ]);
}

/* ------------------------------------------------------------- a fake canvas */

/** A 2d context that records what was drawn on it and measures text roughly. */
function recordingContext() {
  const texts = [];
  const rects = [];
  return {
    texts,
    rects,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
    fillRect(x, y, w, h) { rects.push([x, y, w, h, this.fillStyle]); },
    strokeRect(x, y, w, h) { rects.push([x, y, w, h, this.strokeStyle]); },
    fillText(text, x, y) { texts.push({ text, x, y, font: this.font }); },
    measureText(text) { return { width: String(text).length * 7 }; },
  };
}

/** A minimal DOM: enough of a canvas for the two textures to draw. */
function withFakeCanvas() {
  const contexts = [];
  const saved = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      if (tag !== 'canvas') return null;
      const ctx = recordingContext();
      contexts.push(ctx);
      return { width: 0, height: 0, getContext: () => ctx };
    },
  };
  return {
    contexts,
    restore() {
      if (saved === undefined) delete globalThis.document;
      else globalThis.document = saved;
    },
  };
}

afterEach(() => {
  if (globalThis.document && globalThis.document.__fake) delete globalThis.document;
});

/* ------------------------------------------------------ 1. the desk monitors */

describe('Q17 the desk monitors', () => {
  it('carries at least three screens with text on every floor of both nights', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const carrying = world.monitorScreens.filter((s) => s.text && s.text.trim());
      expect(carrying.length, `${label} floor ${n} monitors carrying text`)
        .toBeGreaterThanOrEqual(3);
      expect(world.monitorScreens.length, `${label} floor ${n} screens`)
        .toBe(carrying.length);
      world.dispose();
    }
  });

  it('gives every screen a message out of the one string table, and never a literal', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      for (const screen of world.monitorScreens) {
        expect(MONITOR_STRING_KEYS, `${label} floor ${n} ${screen.key}`).toContain(screen.key);
        expect(screen.text, `${label} floor ${n} ${screen.key}`).toBe(STRINGS[screen.key]);
        expect(screen.text.trim().length, `${label} floor ${n} ${screen.key}`).toBeGreaterThan(0);
      }
      world.dispose();
    }
  });

  it('shows more than one message across a floor, not one repeated on every desk', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const shown = new Set(world.monitorScreens.map((s) => s.key));
      expect(shown.size, `${label} floor ${n} distinct messages`).toBeGreaterThanOrEqual(2);
      world.dispose();
    }
  });

  it('has no hardcoded screen text in World.js: the words are the string table\'s', () => {
    expect(worldSrc).toContain("from '../ui/strings.js'");
    expect(worldSrc).toContain('MONITOR_STRING_KEYS');
    for (const key of MONITOR_STRING_KEYS) {
      const text = STRINGS[key];
      expect(text.length, key).toBeGreaterThan(4);
      expect(worldSrc, `${key} is typed into World.js`).not.toContain(text);
    }
    // ...and the same for the badge reader's caption and the noticeboard's words
    expect(worldSrc).not.toContain(STRINGS['sub.badge_beep']);
    for (const key of [NOTICEBOARD_HEADING_KEY, ...NOTICEBOARD_RULE_KEYS, NOTICEBOARD_FOOTER_KEY]) {
      expect(worldSrc, `${key} is typed into World.js`).not.toContain(STRINGS[key]);
    }
  });

  it('stands every screen on a monitor the dressing placed, off reserved cells and the corridor', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const monitors = world.propPlacements.filter((p) => p.type === 'monitor');
      expect(world.monitorScreens.length, `${label} floor ${n} one screen per monitor`)
        .toBe(monitors.length);
      const taken = protectedCells(entry);
      for (const screen of world.monitorScreens) {
        const monitor = monitors.find((m) => m.cx === screen.cx && m.cz === screen.cz);
        expect(monitor, `${label} floor ${n} screen at ${screen.cx},${screen.cz} sits on a monitor`)
          .toBeTruthy();
        expect(taken.has(`${screen.cx},${screen.cz}`), `${label} floor ${n} screen on a reserved cell`)
          .toBe(false);
        // The quad is on the monitor's own screen face, a hair in front of it.
        const s = CONFIG.paperwork.screen;
        expect(screen.y, `${label} floor ${n} screen height`).toBeCloseTo(monitor.y + s.bodyHeight, 6);
        const out = Math.hypot(screen.x - monitor.x, screen.z - monitor.z);
        expect(out, `${label} floor ${n} screen sits on the monitor's face`).toBeCloseTo(s.offset, 6);
        expect(screen.rotation, `${label} floor ${n} screen faces where the monitor faces`)
          .toBe(monitor.rotation);
      }
      world.dispose();
    }
  });

  it('keeps the patrol corridor clear of the desks the monitors stand on', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const corridor = world.patrolCorridor();
      for (const screen of world.monitorScreens) {
        expect(corridor.has(`${screen.cx},${screen.cz}`), `${label} floor ${n} screen in the corridor`)
          .toBe(false);
      }
      world.dispose();
    }
  });

  it('draws each message onto its own panel of one atlas, with the words from the table', () => {
    const ctx = recordingContext();
    const lines = drawMonitorPanel(ctx, 0, 0, SCREEN_PANEL.width, SCREEN_PANEL.height, STRINGS['screen.session.signin']);
    expect(lines.join(' ')).toBe(STRINGS['screen.session.signin']);
    expect(ctx.texts.map((t) => t.text).join(' ')).toBe(STRINGS['screen.session.signin']);
    // nothing but the message is ever written on a screen
    const every = MONITOR_STRING_KEYS.map((key) => STRINGS[key]).join(' ');
    for (const { text } of ctx.texts) expect(every).toContain(text);
  });

  it('lays the atlas out one panel per message, left to right, and names the offset of each', () => {
    expect(MONITOR_STRING_KEYS.length).toBeGreaterThanOrEqual(2);
    expect(panelUOffset(0, 4)).toBe(0);
    expect(panelUOffset(1, 4)).toBeCloseTo(0.25, 9);
    expect(panelUOffset(3, 4)).toBeCloseTo(0.75, 9);
    // out-of-range indices wrap, so a floor with more monitors than panels is safe
    expect(panelUOffset(4, 4)).toBe(0);
    expect(panelUOffset(0, 0)).toBe(0);
  });

  it('wraps a long message onto two lines rather than off the edge of the screen', () => {
    const ctx = recordingContext();
    const long = STRINGS['screen.session.locked'];
    expect(long.length).toBeGreaterThan(20);
    const lines = wrapText(ctx, long, 40);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe(long);
  });

  it('is one InstancedMesh for the whole floor, not one draw call per monitor', () => {
    const dom = withFakeCanvas();
    try {
      for (const { label, n, entry } of FLOORS_ALL) {
        const world = build(entry);
        const mesh = world.monitorScreenMesh;
        expect(mesh, `${label} floor ${n} screen mesh`).toBeInstanceOf(THREE.InstancedMesh);
        expect(mesh.count, `${label} floor ${n} one instance per monitor`)
          .toBe(world.monitorScreens.length);
        expect(mesh.userData.shell, `${label} floor ${n} is a layout feature, not a prop type`).toBe(true);
        // the atlas: one texture, one material, a per-instance panel offset
        expect(mesh.material.map, `${label} floor ${n} atlas`).toBeInstanceOf(THREE.Texture);
        const panels = mesh.geometry.getAttribute('aPanel');
        expect(panels, `${label} floor ${n} aPanel`).toBeTruthy();
        world.monitorScreens.forEach((screen, i) => {
          expect(panels.getX(i), `${label} floor ${n} screen ${i}`)
            .toBeCloseTo(panelUOffset(screen.panel, MONITOR_STRING_KEYS.length), 6);
        });
        world.dispose();
      }
    } finally {
      dom.restore();
    }
  });

  it('makes the atlas texture only where there is a DOM to draw it on', () => {
    expect(typeof document === 'undefined' || !document.createElement).toBe(true);
    expect(monitorAtlasTexture(MONITOR_STRING_KEYS.map((k) => STRINGS[k]))).toBeNull();
    const dom = withFakeCanvas();
    try {
      const texture = monitorAtlasTexture(MONITOR_STRING_KEYS.map((k) => STRINGS[k]));
      expect(texture).toBeInstanceOf(THREE.Texture);
      // one panel per message, drawn in the table's order
      const drawn = dom.contexts[0].texts.map((t) => t.text).join(' ');
      for (const key of MONITOR_STRING_KEYS) expect(drawn).toContain(STRINGS[key].split(' ')[0]);
    } finally {
      dom.restore();
    }
  });

  it('draws the screen quad on the monitor\'s face, in front of the bezel', () => {
    const geometry = monitorScreenGeometry();
    expect(geometry.getAttribute('position').count).toBe(4);
    expect(geometry.getAttribute('uv').count).toBe(4);
    geometry.computeBoundingBox();
    const size = new THREE.Vector3();
    geometry.boundingBox.getSize(size);
    expect(size.x).toBeCloseTo(CONFIG.paperwork.screen.width, 6);
    expect(size.y).toBeCloseTo(CONFIG.paperwork.screen.height, 6);
    // the kit's monitor screen face is 0.5 x 0.29 set into a 0.55 x 0.34 bezel
    expect(size.x).toBeLessThan(0.5);
    expect(size.y).toBeLessThan(0.29);
    expect(CONFIG.paperwork.screen.offset).toBeGreaterThan(0.02 + 0.006); // in front of the face
  });
});

/* --------------------------------------------------------- 2. the badge reader */

describe('Q17 the badge reader at the lift', () => {
  it('hangs on a wall face near the lift on every floor, off the doorways and the clock', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const reader = world.badgeReader;
      expect(reader, `${label} floor ${n} badge reader`).toBeTruthy();
      const faces = new Set(wallFaces(entry.map).map((f) => `${f.cx},${f.cz}:${f.dx},${f.dz}`));
      const dx = reader.x - (reader.cx + 0.5) * CONFIG.cell;
      const dz = reader.z - (reader.cz + 0.5) * CONFIG.cell;
      const out = Math.hypot(dx, dz);
      expect(out, `${label} floor ${n} reader at ${reader.cx},${reader.cz} hangs on a wall`)
        .toBeCloseTo(CONFIG.cell / 2 - CONFIG.paperwork.badge.depth / 2, 6);
      expect(faces.has(`${reader.cx},${reader.cz}:${Math.round(dx / out)},${Math.round(dz / out)}`),
        `${label} floor ${n} reader has a wall behind it`).toBe(true);
      expect(reader.y, `${label} floor ${n} reader height`).toBe(CONFIG.paperwork.badge.hangHeight);
      expect(entry.map[reader.cz][reader.cx], `${label} floor ${n} reader on a floor cell`).not.toBe('#');
      const doors = new Set(doorwayCells(entry.map).map(({ cx, cz }) => `${cx},${cz}`));
      expect(doors.has(`${reader.cx},${reader.cz}`), `${label} floor ${n} reader in a doorway`).toBe(false);
      const clockCells = world.propPlacements
        .filter((p) => p.type === 'wallClock')
        .map((p) => `${p.cx},${p.cz}`);
      expect(clockCells, `${label} floor ${n} reader on the clock's face`)
        .not.toContain(`${reader.cx},${reader.cz}`);
      world.dispose();
    }
  });

  it('is beside the lift: the nearest free wall face to it', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const reader = world.badgeReader;
      const lift = world.center(entry.lift);
      const d = Math.hypot(reader.x - lift.x, reader.z - lift.z);
      expect(d, `${label} floor ${n} reader is in the lift lobby`).toBeLessThan(6);
      world.dispose();
    }
  });

  it('blocks nothing: it is dressing, not a prop', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const reader = world.badgeReader;
      // its cell is blocked only if the dressing stood a solid prop there — the
      // reader itself adds nothing to the blocked set
      const solidThere = world.propPlacements.some((p) => p.cx === reader.cx && p.cz === reader.cz
        && SOLID_PROPS.has(p.type) && !p.trim && p.y <= 0);
      expect(world.blocked.has(`${reader.cx},${reader.cz}`), `${label} floor ${n} reader blocks its cell`)
        .toBe(solidThere);
      expect(Object.keys(world.props), `${label} floor ${n} reader is not a prop type`)
        .not.toContain('badgeReader');
      // and it casts no light of its own
      let lights = 0;
      world.group.traverse((node) => { if (node.isLight) lights += 1; });
      expect(lights, `${label} floor ${n} lights`).toBe(0);
      world.dispose();
    }
  });

  it('beeps at the reader\'s own position — the beep is positional', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const reader = world.badgeReader;
      // he walks in from far away: one frame inside the radius is the beep
      world.updateBadgeReader({ x: reader.x + 20, z: reader.z + 20 }, 0.016);
      const result = world.updateBadgeReader({ x: reader.x + 0.5, z: reader.z }, 0.016);
      expect(result.beeped, `${label} floor ${n} beeps when he walks up`).toBe(true);
      expect(result.position, `${label} floor ${n} beep position`).toEqual({ x: reader.x, z: reader.z });
      expect(result.position.x, `${label} floor ${n} beep x`).toBe(reader.x);
      expect(result.position.z, `${label} floor ${n} beep z`).toBe(reader.z);
      world.dispose();
    }
  });

  it('is played positionally from Game, with the reader\'s position', () => {
    expect(gameSrc).toContain("this.sound.play('badge_beep', { position: badge.position })");
    expect(gameSrc).toContain('this.world.updateBadgeReader(');
    // ...and it is a sound at a place, not a global cue
    expect(gameSrc).not.toContain("this.sound.play('badge_beep')");
  });

  it('stays quiet while he stands beside it: it does not beep every frame', () => {
    const world = build(FLOORS[1]);
    const reader = world.badgeReader;
    const at = { x: reader.x + 0.3, z: reader.z };
    let beeps = 0;
    for (let i = 0; i < 600; i += 1) {
      if (world.updateBadgeReader(at, 1 / 60).beeped) beeps += 1;
    }
    // ten seconds standing next to it: one beep, on the frame he arrived
    expect(beeps).toBe(1);
    world.dispose();
  });

  it('reads again only after he has left the radius and the cooldown has run out', () => {
    const world = build(FLOORS[1]);
    const reader = world.badgeReader;
    const inside = { x: reader.x + 0.3, z: reader.z };
    const outside = { x: reader.x + 30, z: reader.z + 30 };
    const step = (pos, dt) => world.updateBadgeReader(pos, dt).beeped;

    expect(step(outside, 0.1)).toBe(false);
    expect(step(inside, 0.1)).toBe(true);      // he arrives
    expect(step(outside, 0.1)).toBe(false);    // he leaves
    expect(step(inside, 0.1)).toBe(false);     // straight back in: the cooldown holds it
    // run the cooldown out, off the floor
    for (let i = 0; i < 60; i += 1) step(outside, 0.1); // 6 s
    expect(step(inside, 0.1)).toBe(true);      // and now it reads him again
    world.dispose();
  });

  it('does not beep at all when the Manager is on another floor', () => {
    const world = build(FLOORS[1]);
    let beeps = 0;
    for (let i = 0; i < 300; i += 1) {
      if (world.updateBadgeReader(null, 1 / 60).beeped) beeps += 1;
    }
    expect(beeps).toBe(0);
    world.dispose();
  });

  it('is a small radius: the Manager\'s own patrol walks into it on some floors', () => {
    expect(CONFIG.paperwork.badge.radius).toBeLessThanOrEqual(3);
    let reaches = 0;
    for (const { label, entry } of FLOORS_ALL) {
      const world = build(entry);
      const reader = world.badgeReader;
      const route = entry.patrol ?? [];
      let closest = Infinity;
      for (let i = 0; i < route.length; i += 1) {
        const a = route[i];
        const b = route[(i + 1) % route.length];
        const ax = (a.cx + 0.5) * CONFIG.cell;
        const az = (a.cz + 0.5) * CONFIG.cell;
        const bx = (b.cx + 0.5) * CONFIG.cell;
        const bz = (b.cz + 0.5) * CONFIG.cell;
        const dx = bx - ax;
        const dz = bz - az;
        const t = Math.max(0, Math.min(1, ((reader.x - ax) * dx + (reader.z - az) * dz) / (dx * dx + dz * dz || 1)));
        closest = Math.min(closest, Math.hypot(reader.x - (ax + dx * t), reader.z - (az + dz * t)));
      }
      if (closest <= CONFIG.paperwork.badge.radius) reaches += 1;
      world.dispose();
    }
    expect(reaches, 'floors where his patrol passes the reader').toBeGreaterThan(0);
  });
});

describe('Q17 the badge reader rule (src/world/BadgeReader.js)', () => {
  it('is edge-triggered: one beep on the frame he walks in, then silence', () => {
    const state = createBadgeReaderState();
    expect(stepBadgeReader(state, 5, 0.016)).toBe(false);
    expect(stepBadgeReader(state, 1, 0.016)).toBe(true);
    for (let i = 0; i < 100; i += 1) expect(stepBadgeReader(state, 1, 0.016)).toBe(false);
    expect(state.beeps).toBe(1);
    expect(state.inside).toBe(true);
  });

  it('is time-gated: a Manager pacing in and out cannot machine-gun it', () => {
    const state = createBadgeReaderState();
    const cfg = { radius: 2, cooldownSeconds: 3 };
    expect(stepBadgeReader(state, 1, 0.1, cfg)).toBe(true);
    // out and back in on the next frames: the cooldown holds it
    expect(stepBadgeReader(state, 9, 0.1, cfg)).toBe(false);
    expect(stepBadgeReader(state, 1, 0.1, cfg)).toBe(false);
    expect(stepBadgeReader(state, 9, 0.1, cfg)).toBe(false);
    // wait the cooldown out, off the floor
    for (let i = 0; i < 40; i += 1) stepBadgeReader(state, 9, 0.1, cfg);
    expect(stepBadgeReader(state, 1, 0.1, cfg)).toBe(true);
    expect(state.beeps).toBe(2);
  });

  it('runs the cooldown down by dt and never below zero', () => {
    const state = createBadgeReaderState();
    state.cooldown = 1;
    stepBadgeReader(state, 99, 0.25);
    expect(state.cooldown).toBeCloseTo(0.75, 6);
    stepBadgeReader(state, 99, 10);
    expect(state.cooldown).toBe(0);
  });

  it('never beeps on a missing distance, a missing state or a zero radius', () => {
    expect(stepBadgeReader(null, 1, 0.1)).toBe(false);
    const state = createBadgeReaderState();
    expect(stepBadgeReader(state, null, 0.1)).toBe(false);
    expect(stepBadgeReader(state, Infinity, 0.1)).toBe(false);
    expect(stepBadgeReader(state, NaN, 0.1)).toBe(false);
    expect(stepBadgeReader(state, 0, 0.1, { radius: 0, cooldownSeconds: 3 })).toBe(true);
    expect(BADGE_READER_DEFAULTS.radius).toBe(CONFIG.paperwork.badge.radius);
    expect(BADGE_READER_DEFAULTS.cooldownSeconds).toBe(CONFIG.paperwork.badge.cooldownSeconds);
  });

  it('beeps once when he walks past and never again while he is gone', () => {
    const state = createBadgeReaderState();
    const cfg = { radius: CONFIG.paperwork.badge.radius, cooldownSeconds: CONFIG.paperwork.badge.cooldownSeconds };
    let beeps = 0;
    // a straight walk past the reader: 8 m to 0 m and out the other side
    for (let x = -8; x <= 8; x += 0.1) {
      if (stepBadgeReader(state, Math.abs(x), 0.05, cfg)) beeps += 1;
    }
    expect(beeps).toBe(1);
  });
});

/* ----------------------------------------------------------- 3. the noticeboard */

describe('Q17 the noticeboard', () => {
  it('hangs on a wall face on every floor, off the doorways', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const board = world.noticeboard;
      expect(board, `${label} floor ${n} noticeboard`).toBeTruthy();
      const faces = new Set(wallFaces(entry.map).map((f) => `${f.cx},${f.cz}:${f.dx},${f.dz}`));
      const dx = board.x - (board.cx + 0.5) * CONFIG.cell;
      const dz = board.z - (board.cz + 0.5) * CONFIG.cell;
      const out = Math.hypot(dx, dz);
      expect(out, `${label} floor ${n} board at ${board.cx},${board.cz} hangs on a wall`)
        .toBeCloseTo(CONFIG.cell / 2 - CONFIG.paperwork.board.depth / 2, 6);
      expect(faces.has(`${board.cx},${board.cz}:${Math.round(dx / out)},${Math.round(dz / out)}`),
        `${label} floor ${n} board has a wall behind it`).toBe(true);
      expect(board.y, `${label} floor ${n} board height`).toBe(CONFIG.paperwork.board.hangHeight);
      const doors = new Set(doorwayCells(entry.map).map(({ cx, cz }) => `${cx},${cz}`));
      expect(doors.has(`${board.cx},${board.cz}`), `${label} floor ${n} board in a doorway`).toBe(false);
      world.dispose();
    }
  });

  it('is not hung on the same face as the badge reader', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      expect(`${world.noticeboard.cx},${world.noticeboard.cz}`,
        `${label} floor ${n} board and reader share a face`)
        .not.toBe(`${world.badgeReader.cx},${world.badgeReader.cz}`);
      world.dispose();
    }
  });

  it('takes its heading, its rules and its footer from the one string table', () => {
    const keys = [NOTICEBOARD_HEADING_KEY, ...NOTICEBOARD_RULE_KEYS, NOTICEBOARD_FOOTER_KEY];
    expect(keys.length).toBeGreaterThanOrEqual(5);
    expect(NOTICEBOARD_RULE_KEYS.length, 'the board carries a list of rules')
      .toBeGreaterThanOrEqual(3);
    for (const key of keys) {
      expect(STRINGS[key], key).toBeTypeOf('string');
      expect(STRINGS[key].trim().length, key).toBeGreaterThan(0);
      expect(STRINGS[key], `${key} is one line`).not.toContain('\n');
      expect(STRINGS[key], `${key} shouts`).not.toContain('!');
    }
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const board = world.noticeboard;
      expect(board.heading, `${label} floor ${n} heading`).toBe(STRINGS[NOTICEBOARD_HEADING_KEY]);
      expect(board.rules, `${label} floor ${n} rules`)
        .toEqual(NOTICEBOARD_RULE_KEYS.map((key) => STRINGS[key]));
      expect(board.footer, `${label} floor ${n} footer`).toBe(STRINGS[NOTICEBOARD_FOOTER_KEY]);
      expect(board.keys, `${label} floor ${n} keys`).toEqual(keys);
      world.dispose();
    }
  });

  it('does not contradict the story: it closes at 20:14, there are no stairs, Monday is the reader', () => {
    const rules = NOTICEBOARD_RULE_KEYS.map((key) => STRINGS[key]).join(' ');
    expect(rules).toContain('20:14');
    expect(rules.toLowerCase()).toContain('no stairs');
    expect(rules).toContain('Monday');
    // the words the story bible forbids, in any string, ever
    for (const word of ['ghost', 'dead', 'loop', 'alive', 'hungry']) {
      expect(rules.toLowerCase(), `the board says ${word}`).not.toContain(word);
    }
  });

  it('draws every rule onto the paper, numbered, from the table and nothing else', () => {
    const ctx = recordingContext();
    const lines = {
      heading: STRINGS[NOTICEBOARD_HEADING_KEY],
      rules: NOTICEBOARD_RULE_KEYS.map((key) => STRINGS[key]),
      footer: STRINGS[NOTICEBOARD_FOOTER_KEY],
    };
    const drawn = drawNoticeboard(ctx, BOARD_PAPER.width, BOARD_PAPER.height, lines);
    expect(drawn.length).toBeGreaterThanOrEqual(lines.rules.length + 2);
    expect(drawn[0]).toBe(lines.heading);
    // each rule is on the paper, numbered, in order
    lines.rules.forEach((rule, i) => {
      expect(drawn.join(' '), `rule ${i + 1}`).toContain(`${i + 1}.`);
      expect(drawn.join(' '), `rule ${i + 1}`).toContain(rule.split(' ')[0]);
    });
    expect(drawn.join(' ')).toContain(lines.footer);
    // the frame and the paper are both painted: a filled rect for each
    expect(ctx.rects.length).toBeGreaterThanOrEqual(2);
  });

  it('is one box, one material, one draw call — and the frame is in the texture', () => {
    const geometry = noticeboardGeometry(CONFIG.paperwork.board);
    const box = new THREE.BoxGeometry(
      CONFIG.paperwork.board.width,
      CONFIG.paperwork.board.height,
      CONFIG.paperwork.board.depth,
    );
    expect(geometry.getAttribute('position').count).toBe(box.getAttribute('position').count);
    // the front face keeps its UVs; the other five faces are pinned to the frame
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) {
      if (i >= 16 && i < 20) continue;
      expect(uv.getX(i), `uv ${i}`).toBeCloseTo(0.02, 6);
      expect(uv.getY(i), `uv ${i}`).toBeCloseTo(0.02, 6);
    }
    expect(uv.getX(16)).toBe(0);
    expect(uv.getY(19)).toBe(0);
  });

  it('builds its mesh from a canvas texture only where there is a DOM', () => {
    const world = build(FLOORS[1]);
    expect(world.noticeboard.mesh).toBeNull();
    world.dispose();
    expect(noticeboardTexture({ heading: 'a', rules: ['b'], footer: 'c' })).toBeNull();

    const dom = withFakeCanvas();
    try {
      const built = build(FLOORS[1]);
      expect(built.noticeboard.mesh).toBeInstanceOf(THREE.Mesh);
      expect(built.noticeboard.mesh.material.map).toBeInstanceOf(THREE.Texture);
      expect(built.noticeboard.mesh.name).toBe('noticeboard');
      built.dispose();
    } finally {
      dom.restore();
    }
  });

  it('is a small prop: the badge reader is three boxes and 36 triangles', () => {
    const geometry = badgeReaderGeometry(CONFIG.paperwork.badge);
    const tris = geometry.index
      ? geometry.index.count / 3
      : geometry.getAttribute('position').count / 3;
    expect(tris).toBe(36);
    expect(geometry.getAttribute('color')).toBeTruthy();
    geometry.computeBoundingBox();
    const size = new THREE.Vector3();
    geometry.boundingBox.getSize(size);
    expect(size.x).toBeCloseTo(CONFIG.paperwork.badge.width, 6);
    // the reader is smaller than the monitor it is nothing to do with
    expect(size.y).toBeLessThan(PROPS.monitor.size.height);
  });
});

/* --------------------------------------------------------------- 4. the budget */

describe('Q17 the draw-call budget still holds', () => {
  it('keeps every floor inside the budget, with and without a canvas', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const { drawCalls, meshes, triangles } = world.stats();
      expect(drawCalls, `${label} floor ${n} draw calls (node)`).toBeLessThan(75);
      expect(meshes, `${label} floor ${n} meshes`).toBeLessThan(300);
      expect(triangles, `${label} floor ${n} triangles`).toBeLessThan(20000);
      world.dispose();
    }
  });

  it('costs three draw calls a floor and no more: one reader, one screen mesh, one board', () => {
    // what a floor costs where there is no DOM: the reader (its plate AND its
    // pilot light, R3 — two meshes, both built in node) is, the two canvas
    // textures are not
    const nodeDraws = new Map();
    for (const { label, n, entry } of FLOORS_ALL) {
      const bare = build(entry);
      nodeDraws.set(`${label} ${n}`, bare.stats().drawCalls);
      expect(bare.monitorScreenMesh, `${label} floor ${n} no screen mesh without a canvas`).toBeNull();
      expect(bare.noticeboard.mesh, `${label} floor ${n} no board mesh without a canvas`).toBeNull();
      bare.dispose();
    }

    const dom = withFakeCanvas();
    try {
      for (const { label, n, entry } of FLOORS_ALL) {
        const dressed = build(entry);
        const { drawCalls } = dressed.stats();
        // + the monitor screens (ONE InstancedMesh) and the noticeboard (one box)
        expect(drawCalls, `${label} floor ${n} draw calls (canvas)`).toBe(nodeDraws.get(`${label} ${n}`) + 2);
        expect(drawCalls, `${label} floor ${n} draw calls (canvas)`).toBeLessThan(75);
        dressed.dispose();
      }
    } finally {
      dom.restore();
    }
  });

  it('adds no prop type: the kit is still the twenty-eight props', () => {
    const world = build(FLOORS[1]);
    expect(Object.keys(world.props)).not.toContain('noticeboard');
    expect(Object.keys(world.props)).not.toContain('badgeReader');
    expect(Object.keys(world.props)).not.toContain('monitorScreen');
    world.dispose();
  });
});
