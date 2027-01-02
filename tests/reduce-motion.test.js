/**
 * Q5 (2): one setting that turns the night's motion off - the caught cut and the
 * respawn fade - wired the way reduceFlicker already is: a checkbox in
 * SETTINGS_SPEC, a row in index.html, a branch in Game.applySetting, and a read
 * at boot.
 *
 * The two vfx triggers are the ones the effects layer has (src/vfx/effects.js).
 * This build has no camera shake to switch off; MOTION_VFX in Game.js is the
 * list a shake would join.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../src/config.js';
import { STRINGS } from '../src/ui/strings.js';
import {
  SETTINGS_SPEC,
  SETTING_KEYS,
  createSettings,
  coerceSetting,
  formatSettingValue,
  settings as defaultSettings,
} from '../src/ui/Settings.js';
import { Game } from '../src/core/Game.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const html = readFileSync(root('../index.html'), 'utf8');

/* ------------------------------------------------------------ the option */

describe('Q5: reduce motion is a checkbox of its own, beside reduce flicker', () => {
  it('sits right after reduceFlicker in the option table, off by default', () => {
    expect(SETTINGS_SPEC.reduceMotion).toBeTruthy();
    expect(SETTINGS_SPEC.reduceMotion.kind).toBe('checkbox');
    expect(SETTINGS_SPEC.reduceMotion.default).toBe(false);
    expect(SETTINGS_SPEC.reduceMotion.labelKey).toBe('options.reduceMotion.label');
    expect(SETTINGS_SPEC.reduceMotion.onKey).toBe('options.on');
    expect(SETTINGS_SPEC.reduceMotion.offKey).toBe('options.off');

    const order = SETTING_KEYS;
    expect(order.indexOf('reduceMotion')).toBe(order.indexOf('reduceFlicker') + 1);
  });

  it('is a separate switch from reduceFlicker: the two never move each other', () => {
    const store = createSettings({ storage: null });
    store.set('reduceFlicker', true);
    expect(store.get('reduceMotion')).toBe(false);
    store.set('reduceMotion', true);
    expect(store.get('reduceFlicker')).toBe(true);
    store.set('reduceFlicker', false);
    expect(store.get('reduceMotion')).toBe(true);
  });

  it('coerces a bad saved value to off, the way every checkbox does', () => {
    for (const junk of ['maybe', '', 'yes', {}, [], null, undefined]) {
      expect(coerceSetting('reduceMotion', junk)).toBe(false);
    }
    expect(coerceSetting('reduceMotion', 'true')).toBe(true);
    expect(coerceSetting('reduceMotion', 'on')).toBe(true);
    expect(coerceSetting('reduceMotion', 1)).toBe(true);
    expect(coerceSetting('reduceMotion', 'false')).toBe(false);
  });

  it('reads out as On and Off from the string table', () => {
    expect(formatSettingValue('reduceMotion', true)).toBe('On');
    expect(formatSettingValue('reduceMotion', false)).toBe('Off');
    expect(STRINGS['options.reduceMotion.label']).toBe('Reduce motion');
  });

  it('persists to localStorage with the rest of the options', () => {
    const data = {};
    const storage = {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
      setItem: (k, v) => { data[k] = String(v); },
    };
    const store = createSettings({ storage });
    store.set('reduceMotion', true);
    const reloaded = createSettings({ storage });
    expect(reloaded.get('reduceMotion')).toBe(true);
  });

  it('the markup has the row, with a checkbox, a label and a readout', () => {
    const row = /<div class="option" data-setting="reduceMotion">[\s\S]*?<\/div>/.exec(html);
    expect(row, 'the reduceMotion row is in index.html').toBeTruthy();
    expect(row[0]).toContain('id="label-reduceMotion"');
    expect(row[0]).toMatch(/<input[^>]*id="opt-reduceMotion"[^>]*type="checkbox"/);
    expect(row[0]).toContain('id="value-reduceMotion"');
    // the label text itself is never written into the markup
    expect(html).not.toContain('>Reduce motion<');
  });
});

/* ----------------------------------------------------------- the Game side */

/** A Game-shaped object: only what caught() and recoverFromCaught() touch. */
function makeGame({ reduceMotion = false } = {}) {
  const game = Object.create(Game.prototype);
  game.reduceMotion = reduceMotion;
  game.vfx = {
    raised: [],
    trigger(name, opts) { this.raised.push({ name, opts }); return true; },
  };
  game.sound = { play() {} };
  game.noise = { clear() {} };
  game.clock = { minutes: CONFIG.clock.startMinutes, advance(n) { this.minutes += n; } };
  game.caughtTimer = 0;
  game.caughtLine = 0;
  game.caughtLineEl = { textContent: '' };
  game.caughtEl = { classList: { added: [], removed: [], add(c) { this.added.push(c); }, remove(c) { this.removed.push(c); } } };
  game.player = { respawn() {} };
  game.manager = { startGrace() {} };
  game.events = { emit() {} };
  return game;
}

const names = (game) => game.vfx.raised.map((r) => r.name);

describe('Q5: with reduce motion off, the cut and the fade play as before', () => {
  it('being caught raises the caught cut', () => {
    const game = makeGame();
    Game.prototype.caught.call(game);
    expect(names(game)).toEqual(['caughtCut']);
  });

  it('waking at the lift raises the respawn fade', () => {
    const game = makeGame();
    Game.prototype.recoverFromCaught.call(game);
    expect(names(game)).toEqual(['respawnFade']);
  });
});

describe('Q5: with reduce motion on, neither is raised', () => {
  it('the caught cut is not raised, and the caught screen still comes up', () => {
    const game = makeGame({ reduceMotion: true });
    Game.prototype.caught.call(game);
    expect(names(game)).toEqual([]);
    // the mechanic is not the motion: the black sheet, the line and the 20 minutes stay
    expect(game.caughtEl.classList.removed).toContain('hidden');   // the sheet comes up
    expect(game.caughtEl.classList.added).toEqual([]);
    expect(game.caughtLineEl.textContent).toBe(STRINGS['caught.1']);
    expect(game.caughtTimer).toBe(CONFIG.caught.screenSeconds);
    expect(game.clock.minutes).toBe(CONFIG.clock.startMinutes + CONFIG.clock.caughtPenalty);
  });

  it('the respawn fade is not raised, and the player still wakes at the lift', () => {
    const game = makeGame({ reduceMotion: true });
    let respawned = false;
    let grace = null;
    game.player = { respawn() { respawned = true; } };
    game.manager = { startGrace(s) { grace = s; } };
    Game.prototype.recoverFromCaught.call(game);
    expect(names(game)).toEqual([]);
    expect(respawned).toBe(true);
    expect(grace).toBe(CONFIG.manager.caughtGrace);
    expect(game.caughtEl.classList.added).toContain('hidden');
  });

  it('one switch turns both off together: a caught-and-recovered cycle raises nothing', () => {
    const game = makeGame({ reduceMotion: true });
    Game.prototype.caught.call(game);
    Game.prototype.recoverFromCaught.call(game);
    expect(names(game)).toEqual([]);
    // and with the switch off the same cycle raises both, in order
    const loud = makeGame({ reduceMotion: false });
    Game.prototype.caught.call(loud);
    Game.prototype.recoverFromCaught.call(loud);
    expect(names(loud)).toEqual(['caughtCut', 'respawnFade']);
  });

  it('leaves every other effect alone: only the motion triggers are gated', () => {
    const game = makeGame({ reduceMotion: true });
    for (const name of ['noiseRipple', 'paperPickup', 'liftDoors', 'rearrange', 'fog']) {
      expect(game.triggerVfx(name, { x: 1, z: 2 }), name).toBe(true);
    }
    expect(names(game)).toEqual(['noiseRipple', 'paperPickup', 'liftDoors', 'rearrange', 'fog']);
    expect(game.triggerVfx('caughtCut')).toBe(false);
    expect(game.triggerVfx('respawnFade')).toBe(false);
    expect(names(game)).toHaveLength(5);
  });

  it('can be switched on and off while the night runs', () => {
    const game = makeGame({ reduceMotion: false });
    Game.prototype.caught.call(game);
    game.setReduceMotion(true);
    Game.prototype.recoverFromCaught.call(game);
    game.setReduceMotion(false);
    Game.prototype.caught.call(game);
    expect(names(game)).toEqual(['caughtCut', 'caughtCut']);
    expect(game.reduceMotion).toBe(false);
  });
});

/* ------------------------------------------------------- the settings wiring */

describe('Q5: applySetting carries the option, the way reduceFlicker does', () => {
  it('applySetting("reduceMotion") sets the flag, and a falsy value clears it', () => {
    const game = Object.create(Game.prototype);
    game.reduceMotion = false;
    game.applySetting('reduceMotion', true);
    expect(game.reduceMotion).toBe(true);
    game.applySetting('reduceMotion', false);
    expect(game.reduceMotion).toBe(false);
    game.applySetting('reduceMotion', undefined);
    expect(game.reduceMotion).toBe(false);
  });

  it('Game reads the option at boot and on every change', () => {
    expect(gameSrc).toContain("this.applySetting('reduceMotion', this.settings.get('reduceMotion'))");
    expect(gameSrc).toContain("if (key === 'reduceMotion') this.setReduceMotion(value)");
  });

  it('the store tells Game: a change to reduceMotion reaches applySetting', () => {
    const store = createSettings({ storage: null });
    const game = Object.create(Game.prototype);
    game.reduceMotion = false;
    store.subscribe((key, value) => game.applySetting(key, value));
    store.set('reduceMotion', true);
    expect(game.reduceMotion).toBe(true);
    store.set('reduceMotion', false);
    expect(game.reduceMotion).toBe(false);
  });

  it('the motion list is the two triggers the effects layer has', () => {
    const motion = /const MOTION_VFX = new Set\(\[([^\]]*)\]\)/.exec(gameSrc);
    expect(motion, 'MOTION_VFX is a set in Game.js').toBeTruthy();
    expect(motion[1]).toContain("'caughtCut'");
    expect(motion[1]).toContain("'respawnFade'");
    // the two call sites go through the gate, not straight at vfx.trigger
    expect(gameSrc).not.toContain("this.vfx.trigger('caughtCut')");
    expect(gameSrc).not.toContain("this.vfx.trigger('respawnFade')");
    expect(gameSrc).toContain("this.triggerVfx('caughtCut')");
    expect(gameSrc).toContain("this.triggerVfx('respawnFade')");
  });

  it('reduce flicker is untouched: it is still its own option with its own read', () => {
    expect(SETTINGS_SPEC.reduceFlicker.kind).toBe('checkbox');
    expect(SETTINGS_SPEC.reduceFlicker.default).toBe(false);
    expect(gameSrc).toContain("this.applySetting('reduceFlicker', this.settings.get('reduceFlicker'))");
    expect(gameSrc).toContain("if (key === 'reduceFlicker' && this.lighting) this.lighting.setReduceFlicker(value)");
    // the two branches are separate lines of applySetting
    const apply = /applySetting\(key, value\) \{[\s\S]*?\n  \}/.exec(gameSrc);
    expect(apply).toBeTruthy();
    expect(apply[0]).toContain("key === 'reduceFlicker'");
    expect(apply[0]).toContain("key === 'reduceMotion'");
  });
});

/* ------------------------------------------------------- the options panel */

function makeDom() {
  class El {
    constructor(id) {
      this.id = id;
      this.textContent = '';
      this.checked = false;
      this.value = '';
      this.style = {};
      this.dataset = {};
      this.children = [];
      this.handlers = {};
    }
    appendChild(child) { this.children.push(child); return child; }
    addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
    fire(type) { for (const fn of this.handlers[type] ?? []) fn({}); }
  }
  const els = new Map();
  const byId = (id) => {
    if (!els.has(id)) els.set(id, new El(id));
    return els.get(id);
  };
  const document = {
    getElementById: byId,
    createElement: (tag) => new El(tag),
    documentElement: { style: { setProperty() {} } },
    body: { dataset: {} },
  };
  return { byId, document, window: { addEventListener() {} } };
}

describe('Q5: the options panel drives the reduce motion checkbox', () => {
  let dom;
  let OptionsPanel;
  let settings;

  beforeEach(async () => {
    dom = makeDom();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    ({ OptionsPanel } = await import('../src/ui/OptionsPanel.js'));
    ({ settings } = await import('../src/ui/Settings.js'));
    settings.reset();
  });

  afterEach(() => {
    settings.reset();
    delete globalThis.document;
    delete globalThis.window;
  });

  it('labels it from the string table and reads it out as Off', () => {
    const panel = new OptionsPanel(settings);
    expect(dom.byId('label-reduceMotion').textContent).toBe('Reduce motion');
    expect(dom.byId('value-reduceMotion').textContent).toBe('Off');
    expect(dom.byId('opt-reduceMotion').checked).toBe(false);
    panel.dispose();
  });

  it('ticking the box writes it into the store, and the store ticks the box', () => {
    const panel = new OptionsPanel(settings);
    const box = dom.byId('opt-reduceMotion');
    box.checked = true;
    box.fire('change');
    expect(settings.get('reduceMotion')).toBe(true);
    expect(dom.byId('value-reduceMotion').textContent).toBe('On');

    settings.set('reduceMotion', false);
    expect(box.checked).toBe(false);
    expect(dom.byId('value-reduceMotion').textContent).toBe('Off');
    panel.dispose();
  });

  it('reset() puts it back to off with the rest', () => {
    const panel = new OptionsPanel(settings);
    settings.set('reduceMotion', true);
    settings.reset();
    expect(settings.get('reduceMotion')).toBe(false);
    expect(dom.byId('opt-reduceMotion').checked).toBe(false);
    panel.dispose();
  });

  it('the shipped store has it off', () => {
    expect(defaultSettings.get('reduceMotion')).toBe(false);
  });
});
