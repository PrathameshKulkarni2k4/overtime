/**
 * S2 — Something random in the desks.
 *
 * "a drawer loot table per run, seeded so it can be tested: a spare battery, a
 * keycard upgrade, a note — and sometimes a desk phone that rings and gives you
 * away. Acceptance: the table is seeded per run; two seeds differ; the phone's
 * noise goes through the noise field like any other."
 *
 * The describes are named for what they prove:
 *   1. the table is seeded: the same seed always lays out the same drawers;
 *   2. two seeds differ;
 *   3. a drawer that holds a phone rings through the noise field at the scripted
 *      phone's own 18 m, so the Manager hears it by the ordinary rule;
 *   4. the seed comes from the run, and a drawer stands clear of every job the
 *      player already holds E on.
 */
import { describe, it, expect } from 'vitest';
import { CONFIG } from '../src/config.js';
import { Game, PHONE_NOISE_RADIUS } from '../src/core/Game.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { STRINGS } from '../src/ui/strings.js';
import {
  DRAWER_KINDS,
  DRAWER_WEIGHTS,
  drawerIndex,
  drawerLoot,
  drawerTable,
  runSeed,
} from '../src/systems/DrawerLoot.js';

/* --------------------------------------------------- 1. the table is seeded */

describe('S2: the drawer table is seeded - the same seed always lays out the same drawers', () => {
  it('one seed, one table: the same seed and index give the same entry every time', () => {
    const seed = runSeed({ night: 1, run: 0 });
    for (let i = 0; i < 40; i++) {
      expect(drawerLoot(seed, i)).toEqual(drawerLoot(seed, i));
    }
    // and a floor's whole row is the same row twice
    expect(drawerTable(seed, 1, 8)).toEqual(drawerTable(seed, 1, 8));
  });

  it('every drawer holds one of the four things, and its card is a key in the one string table', () => {
    const seed = runSeed({ night: 2, run: 3 });
    for (let i = 0; i < 200; i++) {
      const loot = drawerLoot(seed, i);
      expect(DRAWER_KINDS).toContain(loot.kind);
      expect(loot.labelKey).toBe(`loot.${loot.kind}`);
      expect(typeof STRINGS[loot.labelKey]).toBe('string');
      expect(STRINGS[loot.labelKey].length).toBeGreaterThan(0);
      expect(loot.id).toBe(`drawer:${i}`);
    }
  });

  it('all four entries turn up across a night\'s drawers: a battery, a keycard, a note and a phone', () => {
    const seen = new Set();
    for (let run = 0; run < 8; run++) {
      const seed = runSeed({ night: 1, run });
      for (const loot of drawerTable(seed, 2, 30)) seen.add(loot.kind);
    }
    for (const kind of DRAWER_KINDS) expect(seen, kind).toContain(kind);
    // the weights add to 100, and the phone - the one that gives you away - is
    // the rare one
    const total = DRAWER_KINDS.reduce((sum, k) => sum + DRAWER_WEIGHTS[k], 0);
    expect(total).toBe(100);
    expect(DRAWER_WEIGHTS.phone).toBeLessThan(DRAWER_WEIGHTS.note);
    expect(DRAWER_WEIGHTS.phone).toBeLessThan(DRAWER_WEIGHTS.battery);
    expect(DRAWER_WEIGHTS.phone).toBeLessThan(DRAWER_WEIGHTS.keycard);
  });

  it('the seed is the run\'s: the night and the night count the save holds give the seeds', () => {
    expect(runSeed({ night: 1, run: 0 })).toBe(runSeed({ night: 1, run: 0 }));
    expect(runSeed({ night: 1, run: 0 })).not.toBe(runSeed({ night: 2, run: 0 }));
    expect(runSeed({ night: 1, run: 0 })).not.toBe(runSeed({ night: 1, run: 1 }));
    for (const seed of [runSeed({ night: 1, run: 0 }), runSeed({ night: 2, run: 5 })]) {
      expect(Number.isInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThanOrEqual(0);
    }
  });

  it('a floor\'s drawers are their own row: floor 1\'s index never collides with floor 2\'s', () => {
    expect(drawerIndex(1, 0)).toBe(1000);
    expect(drawerIndex(2, 0)).toBe(2000);
    expect(drawerIndex(1, 7)).not.toBe(drawerIndex(2, 0));
    // and the row really is drawn from the table: the same index, the same entry
    const seed = runSeed({ night: 1, run: 0 });
    expect(drawerTable(seed, 3, 4)[2]).toEqual(drawerLoot(seed, drawerIndex(3, 2)));
  });
});

/* ------------------------------------------------------ 2. two seeds differ */

describe('S2: two seeds differ - a different run lays out different drawers', () => {
  it('two seeds give two different tables over the same drawers', () => {
    const a = runSeed({ night: 1, run: 0 });
    const b = runSeed({ night: 1, run: 1 });
    const tableA = drawerTable(a, 1, 12);
    const tableB = drawerTable(b, 1, 12);
    expect(tableA.map((e) => e.kind)).not.toEqual(tableB.map((e) => e.kind));
  });

  it('the two nights differ too, over a long row of drawers', () => {
    const night1 = drawerTable(runSeed({ night: 1, run: 0 }), 1, 40).map((e) => e.kind);
    const night2 = drawerTable(runSeed({ night: 2, run: 0 }), 1, 40).map((e) => e.kind);
    expect(night1).not.toEqual(night2);
    // not one lucky difference: a good share of the row moves
    const moved = night1.filter((kind, i) => kind !== night2[i]).length;
    expect(moved).toBeGreaterThan(10);
  });
});

/* -------------------------------------------- 3. the phone rings, and is heard */

describe('S2: a drawer phone rings through the noise field at the scripted phone\'s own 18 m', () => {
  it('the drawer phone uses the scripted ring\'s radius, and it is 18 m', () => {
    expect(PHONE_NOISE_RADIUS).toBe(18);
    expect(CONFIG.drawer.holdSeconds).toBe(0.5);
  });

  it('opening a drawer that holds a phone emits 18 m into the noise field, and the Manager hears it', () => {
    const seed = runSeed({ night: 1, run: 0 });
    const index = firstDrawer(seed, 'phone');
    const game = makeGame({ drawerSeed: seed });
    game.noise.setFloor(1);
    const at = { x: 6, z: 9 };
    const loot = game.onInteract(drawerItem(index, at));

    expect(loot.kind).toBe('phone');
    // the ring is on the noise field, at the drawer, 18 m wide
    expect(game.noise.levelOn(1)).toBe(PHONE_NOISE_RADIUS);
    expect(game.noise.originOn(1)).toEqual(at);
    // the ordinary rule: heard at 17 m, not at 19 m
    expect(game.noise.heardAt(at.x + 17, at.z, 1)).toBe(true);
    expect(game.noise.heardAt(at.x + 19, at.z, 1)).toBe(false);
    // and it is the same positional ring the scripted phone plays
    expect(game.sound.played).toContain('phone_ring');
    expect(game.sound.lastPosition).toEqual(at);
    // the night's record notes it as the phone's noise, the way the scripted ring does
    expect(game.noted).toEqual([[PHONE_NOISE_RADIUS, 'phone']]);
  });

  it('the scripted phone and a drawer phone go through the one ring path', () => {
    const seed = runSeed({ night: 1, run: 0 });
    const game = makeGame({ drawerSeed: seed });
    game.noise.setFloor(1);
    game.world = { propPlacements: [{ type: 'phone', x: 30, z: 30 }] };
    game.player = { position: { x: 30, z: 30 } };
    game.ringPhone();
    expect(game.noise.levelOn(1)).toBe(PHONE_NOISE_RADIUS);
    expect(game.noise.originOn(1)).toEqual({ x: 30, z: 30 });
  });

  it('a drawer that holds no phone makes no noise at all', () => {
    const seed = runSeed({ night: 1, run: 0 });
    const index = firstDrawer(seed, 'note');
    const game = makeGame({ drawerSeed: seed });
    game.noise.setFloor(1);
    const loot = game.onInteract(drawerItem(index, { x: 6, z: 9 }));
    expect(loot.kind).toBe('note');
    expect(game.noise.levelOn(1)).toBe(0);
    expect(game.sound.played).toEqual([]);
    // the note is a card on the HUD, read from the string table
    expect(game.shownNotes).toEqual([STRINGS['loot.note']]);
  });
});

/* ------------------------------------------- 4. the drawer in the world */

describe('S2: a drawer is a desk or a filing cabinet in the world, and it stands clear of the jobs', () => {
  it('is a short quiet hold: 0.5 s, no noise of its own, no warm-up', () => {
    expect(CONFIG.drawer.holdSeconds).toBe(0.5);
    expect(CONFIG.drawer.noiseRadius).toBe(0);
    expect(CONFIG.drawer.warmupSeconds).toBe(0);
    expect(CONFIG.drawer.pickupNoise).toBe(0);
    expect(CONFIG.drawer.clearance).toBeGreaterThan(CONFIG.interact.range);
  });

  it('a battery is one more torch spare, and the card is the string table\'s', () => {
    const seed = runSeed({ night: 1, run: 0 });
    const game = makeGame({ drawerSeed: seed });
    game.noise.setFloor(1);
    const before = game.torch.spares;
    const loot = game.onInteract(drawerItem(firstDrawer(seed, 'battery'), { x: 4, z: 4 }));
    expect(loot.kind).toBe('battery');
    expect(game.torch.spares).toBe(before + 1);
    expect(game.shownNotes).toEqual([STRINGS['loot.battery']]);
  });

  it('a keycard upgrade is one level on, capped at the top level, and the HUD is told', () => {
    const seed = runSeed({ night: 1, run: 0 });
    const game = makeGame({ drawerSeed: seed });
    game.noise.setFloor(1);
    game.keycardLevel = CONFIG.keycard.startLevel;
    const loot = game.onInteract(drawerItem(firstDrawer(seed, 'keycard'), { x: 4, z: 4 }));
    expect(loot.kind).toBe('keycard');
    expect(game.keycardLevel).toBe(CONFIG.keycard.startLevel + 1);
    expect(game.hud.keycard).toBe(game.keycardLevel);

    const top = makeGame({ drawerSeed: seed });
    top.noise.setFloor(1);
    top.keycardLevel = CONFIG.keycard.maxLevel;
    top.onInteract(drawerItem(firstDrawer(seed, 'keycard'), { x: 4, z: 4 }));
    expect(top.keycardLevel).toBe(CONFIG.keycard.maxLevel);
  });

  it('the same drawer always holds the same thing: opening it twice on one seed gives the same entry', () => {
    const seed = runSeed({ night: 1, run: 4 });
    const game = makeGame({ drawerSeed: seed });
    game.noise.setFloor(1);
    const first = game.onInteract(drawerItem(17, { x: 4, z: 4 }));
    const second = game.onInteract(drawerItem(17, { x: 4, z: 4 }));
    expect(second).toEqual(first);
  });

  it('the run\'s seed is the night and the night count: refreshDrawerSeed() reads them', () => {
    const game = makeGame({ night: 2, remember: { nights: 3 } });
    expect(game.refreshDrawerSeed()).toBe(runSeed({ night: 2, run: 3 }));
    expect(game.drawerSeed).toBe(runSeed({ night: 2, run: 3 }));
    // and a different night count is a different table
    const other = makeGame({ night: 2, remember: { nights: 4 } });
    expect(other.refreshDrawerSeed()).not.toBe(game.drawerSeed);
  });

  it('a drawer on a job\'s own cell is skipped, and one clear of every job is kept', () => {
    const game = makeGame({ floorNumber: 2 });
    game.world = {
      propPlacements: [
        { type: 'desk', x: 10, z: 10 },          // on the task object: skipped
        { type: 'filingCabinet', x: 10.5, z: 10 }, // still inside the clearance: skipped
        { type: 'desk', x: 20, z: 10 },          // clear: kept
        { type: 'monitor', x: 30, z: 10 },       // not a drawer prop: never a drawer
      ],
    };
    const taken = [{ id: 'file', x: 10, z: 10 }];
    const drawers = game.drawerInteractables({ task: { cx: 5, cz: 5 } }, taken);
    expect(drawers).toHaveLength(1);
    expect(drawers[0].x).toBe(20);
    // the index is the floor's own row, and the item carries the drawer's hold
    expect(drawers[0].index).toBe(drawerIndex(2, 0));
    expect(drawers[0].id).toBe(`drawer:${drawerIndex(2, 0)}`);
    expect(drawers[0].holdSeconds).toBe(CONFIG.drawer.holdSeconds);
    expect(drawers[0].dropSeconds).toBe(CONFIG.drawer.holdSeconds);
    expect(drawers[0].noiseRadius).toBe(0);
  });

  it('a floor with no prop placements has no drawers, and nothing throws', () => {
    const game = makeGame({ floorNumber: 1 });
    expect(game.drawerInteractables({}, [])).toEqual([]);
  });
});

/* -------------------------------------------------------------- helpers */

/** A Game-shaped object: no renderer, no scene, no DOM. */
function makeGame(over = {}) {
  const game = Object.create(Game.prototype);
  game.night = 1;
  game.remember = { nights: 0 };
  game.floorNumber = 1;
  game.noise = new NoiseField(CONFIG.noise.decayPerSecond, 1);
  game.sound = {
    played: [],
    lastPosition: null,
    play(name, opts = {}) {
      this.played.push(name);
      this.lastPosition = opts.position ?? null;
      return { stop() {} };
    },
  };
  game.hud = {
    keycard: CONFIG.keycard.startLevel,
    setKeycard(level) { this.keycard = level; },
    showNote() { return true; },
  };
  game.shownNotes = [];
  game.showNoteText = function showNoteText(text) {
    game.shownNotes.push(text);
    return true;
  };
  game.torch = { spares: CONFIG.torch.spareBatteries };
  game.keycardLevel = CONFIG.keycard.startLevel;
  game.noted = [];
  game.noteNoise = function noteNoise(radius, cause) { game.noted.push([radius, cause]); return radius; };
  game.events = { names: [], emit(name) { this.names.push(name); } };
  game.interact = { items: [] };
  game.saveNight = () => null;
  game.drawerSeed = runSeed({ night: 1, run: 0 });
  return Object.assign(game, over);
}

/** The drawer interactable a floor hands the interact system. */
function drawerItem(index, at) {
  return {
    id: `drawer:${index}`,
    index,
    x: at.x,
    z: at.z,
    holdSeconds: CONFIG.drawer.holdSeconds,
    noiseRadius: CONFIG.drawer.noiseRadius,
    warmupSeconds: CONFIG.drawer.warmupSeconds,
    dropSeconds: CONFIG.drawer.holdSeconds,
    pickupNoise: CONFIG.drawer.pickupNoise,
  };
}

/** The first drawer index on this seed that holds `kind`. */
function firstDrawer(seed, kind) {
  for (let i = 0; i < 400; i++) {
    if (drawerLoot(seed, i).kind === kind) return i;
  }
  throw new Error(`no drawer holds a ${kind} on this run`);
}
