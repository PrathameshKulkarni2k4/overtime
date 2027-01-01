import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../src/config.js';
import {
  ENDING_ORDER,
  cornerOfficeCentre,
  inCornerOffice,
  pickEnding,
} from '../src/systems/Endings.js';
import { FLOOR_5_META } from '../src/world/layouts/floor5.js';
import { STRINGS } from '../src/ui/strings.js';
import { Game } from '../src/core/Game.js';
import { Clock } from '../src/systems/Clock.js';

const CELL = CONFIG.cell;
const OFFICE = cornerOfficeCentre(CONFIG);

/** A memory localStorage, for the second-night line endNight() writes. */
function makeStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    get length() { return data.size; },
    key: (i) => [...data.keys()][i] ?? null,
    _data: data,
  };
}

/**
 * The game's endNight() over a fake HUD: everything the ending touches, and
 * nothing that needs a renderer. What comes back is the kind the HUD was
 * handed - the value that becomes data-ending.
 */
function runEndNight({ filed = 0, flags = {}, floorNumber = 1, position = { x: 0, z: 0 } } = {}) {
  const game = Object.create(Game.prototype);
  game.ended = false;
  game.guideMarker = { setVisible() {} };
  game.shown = null;
  game.hud = {
    showEnding(kind, view) { game.shown = { kind, view }; },
    hideNote() {},
  };
  game.flags = { seenNotice: false, readRecord: false, replied: false, ...flags };
  game.filedTasks = ['printer', 'file', 'stamp', 'server', 'signature'].slice(0, filed);
  game.floorNumber = floorNumber;
  game.player = { position };
  game.clock = new Clock();
  game.remember = { nights: 0, ending: null, floor: null, filed: [] };
  game.storage = makeStorage();
  game.events = { emit() {} };
  Game.prototype.endNight.call(game);
  return game;
}

const ALL_FIVE = { filed: 5 };
const IN_OFFICE = { x: OFFICE.x, z: OFFICE.z };

describe('the four endings — the ordered pick', () => {
  it('evaluates the four rows in order, first match wins', () => {
    expect(ENDING_ORDER).toEqual(['left', 'appointed', 'disputed', 'filed']);
    expect(ENDING_ORDER).toHaveLength(4);
  });

  it('row 1 — left: fewer than five fields filed', () => {
    expect(pickEnding({ filed: 0, flags: {}, floorNumber: 5, corner: true })).toBe('left');
    expect(pickEnding({ filed: 4, flags: { readRecord: true, replied: true }, floorNumber: 5, corner: true }))
      .toBe('left');
  });

  it('row 2 — appointed: five filed, the record read, on floor 5 in the corner office', () => {
    const flags = { readRecord: true, replied: false };
    expect(pickEnding({ filed: 5, flags, floorNumber: 5, corner: true })).toBe('appointed');
  });

  it('five filed with readRecord but the player at the doors is filed, not appointed', () => {
    const flags = { readRecord: true, replied: false };
    expect(pickEnding({ filed: 5, flags, floorNumber: 5, corner: false })).toBe('filed');
    expect(pickEnding({ filed: 5, flags, floorNumber: 1, corner: true })).toBe('filed');
  });

  it('row 3 — disputed: five filed and the reply sent, and not in the office with the record read', () => {
    expect(pickEnding({ filed: 5, flags: { replied: true }, floorNumber: 1, corner: false })).toBe('disputed');
    expect(pickEnding({ filed: 5, flags: { replied: true, readRecord: true }, floorNumber: 5, corner: false }))
      .toBe('disputed');
  });

  it('replied plus readRecord plus the corner office is appointed: row 2 beats row 3', () => {
    const flags = { readRecord: true, replied: true };
    expect(pickEnding({ filed: 5, flags, floorNumber: 5, corner: true })).toBe('appointed');
    expect(pickEnding({ filed: 5, flags, floorNumber: 5, corner: false })).toBe('disputed');
  });

  it('row 4 — filed: five filed and nothing else applies', () => {
    expect(pickEnding({ filed: 5, flags: {}, floorNumber: 3, corner: false })).toBe('filed');
    expect(pickEnding({ filed: 5 })).toBe('filed');
  });
});

describe('the corner office — within 3 m of the floor-5 task cell centre', () => {
  it('is the centre of FLOOR_5_META.task, in world metres', () => {
    expect(OFFICE.x).toBe((FLOOR_5_META.task.cx + 0.5) * CELL);
    expect(OFFICE.z).toBe((FLOOR_5_META.task.cz + 0.5) * CELL);
    expect(CONFIG.endings.cornerOfficeRadius).toBe(3);
  });

  it('counts 3 m as inside and 3 m plus a hair as outside', () => {
    expect(inCornerOffice({ x: OFFICE.x + 3, z: OFFICE.z })).toBe(true);
    expect(inCornerOffice({ x: OFFICE.x, z: OFFICE.z - 3 })).toBe(true);
    expect(inCornerOffice({ x: OFFICE.x + 2.9, z: OFFICE.z })).toBe(true);
    expect(inCornerOffice({ x: OFFICE.x + 3.01, z: OFFICE.z })).toBe(false);
    expect(inCornerOffice({ x: OFFICE.x + 2.2, z: OFFICE.z + 2.2 })).toBe(false); // 3.11 m
    expect(inCornerOffice({ x: 0, z: 0 })).toBe(false);
  });

  it('is false with no position at all', () => {
    expect(inCornerOffice(null)).toBe(false);
    expect(inCornerOffice(undefined)).toBe(false);
  });
});

describe('endNight() — the ending the night earns', () => {
  it('hands the HUD each of the four kinds for its own condition row', () => {
    expect(runEndNight({ filed: 4, floorNumber: 1 }).shown.kind).toBe('left');
    expect(runEndNight({ filed: 5, flags: { readRecord: true }, floorNumber: 5, position: IN_OFFICE })
      .shown.kind).toBe('appointed');
    expect(runEndNight({ filed: 5, flags: { replied: true }, floorNumber: 1 }).shown.kind).toBe('disputed');
    expect(runEndNight({ filed: 5, floorNumber: 3 }).shown.kind).toBe('filed');
  });

  it('a player in the corner office without the record read gets filed', () => {
    const game = runEndNight({ filed: 5, floorNumber: 5, position: IN_OFFICE });
    expect(game.shown.kind).toBe('filed');
  });

  it('a player who read the record but is not in the office gets filed', () => {
    const game = runEndNight({
      filed: 5,
      flags: { readRecord: true },
      floorNumber: 5,
      position: { x: OFFICE.x + 5, z: OFFICE.z },
    });
    expect(game.shown.kind).toBe('filed');
  });

  it('still hands the HUD the filed tasks and the minutes the night took', () => {
    const game = runEndNight(ALL_FIVE);
    expect(game.shown.view.filedTasks).toHaveLength(5);
    expect(game.shown.view.timeMinutes).toBe(0);
    expect(game.ended).toBe(true);
  });

  it('keeps the two shipped ending lines word for word', () => {
    expect(STRINGS['end.filed']).toBe('The report is filed. Nobody is in yet.');
    expect(STRINGS['end.left']).toBe('You can leave. It will still be due on Monday.');
    expect(STRINGS['end.title.filed']).toBe('Ending A - the night is over');
    expect(STRINGS['end.title.left']).toBe('Ending B - the night is over');
  });

  it('picks the ending in one place, from the four-row function', () => {
    const gameSrc = readFileSync(new URL('../src/core/Game.js', import.meta.url).pathname, 'utf8');
    expect(gameSrc).toContain('const kind = pickEnding({');
    expect(gameSrc).toContain('filed: this.filedTasks.length,');
    expect(gameSrc).toContain('flags: this.flags,');
    expect(gameSrc).toContain('floorNumber: this.floorNumber,');
    expect(gameSrc).toContain('corner: inCornerOffice(this.player.position),');
  });
});
