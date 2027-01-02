/**
 * Q9 — the night picker at the title.
 *
 * Covers: the store the choice persists in (its own key, night 1 by default),
 * the two buildings' floor tables, the markup and styles of the picker, the
 * HUD's labels and aria-checked, the ending screen's line saying which night it
 * was, and the how-to-play card's five lines per night.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../src/config.js';
import {
  STRINGS,
  TASK_KEYS,
  TASK_KEYS_NIGHT_2,
  GUIDE_STEPS,
  GUIDE_STEPS_NIGHT_2,
  guideStepsFor,
  taskKeysFor,
  OBJECTIVE_MAX_LENGTH,
} from '../src/ui/strings.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(root('../index.html'), 'utf8');
const css = readFileSync(root('../src/styles.css'), 'utf8');
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const hudSrc = readFileSync(root('../src/ui/Hud.js'), 'utf8');
const guideSrc = readFileSync(root('../src/ui/GuideCard.js'), 'utf8');

/* ------------------------------------------------------------- the fake DOM */

function makeDom() {
  const els = new Map();

  class El {
    constructor(id) {
      this.id = id;
      this._text = '';
      this.className = '';
      this.style = {};
      this.dataset = {};
      this.attrs = {};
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
    get textContent() { return this._text; }
    set textContent(value) { this._text = String(value); this.children = []; }
    appendChild(child) { this.children.push(child); return child; }
    addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    getAttribute(name) { return this.attrs[name]; }
    focus() { document.activeElement = this; }
  }

  const initialClasses = new Map();
  for (const m of html.matchAll(/<[^>]*id="([^"]+)"[^>]*>/g)) {
    const cls = /class="([^"]*)"/.exec(m[0]);
    initialClasses.set(m[1], cls ? cls[1].split(/\s+/).filter(Boolean) : []);
  }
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
    body: byId('body'),
    activeElement: null,
  };
  const window = { addEventListener: () => {} };
  return { byId, document, window };
}

/** A storage double: one string in, one string out, like localStorage. */
function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

let savedDocument;
let savedWindow;
let savedStorage;

beforeEach(() => {
  savedDocument = globalThis.document;
  savedWindow = globalThis.window;
  savedStorage = globalThis.localStorage;
});

afterEach(() => {
  globalThis.document = savedDocument;
  globalThis.window = savedWindow;
  if (savedStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = savedStorage;
});

async function makeHud(storage = makeStorage()) {
  const dom = makeDom();
  globalThis.document = dom.document;
  globalThis.window = dom.window;
  globalThis.localStorage = storage;
  const { Hud } = await import('../src/ui/Hud.js');
  const hud = new Hud();
  return { dom, hud, storage };
}

/* ------------------------------------------------------------ the night store */

describe('the picked night is kept under its own key', () => {
  it('is the key and the default CONFIG.night names', () => {
    expect(CONFIG.night.storageKey).toBe('overtime.night.v1');
    expect(CONFIG.night.default).toBe(1);
    expect(CONFIG.night.annexe).toBe(2);
  });

  it('is a key of its own: the remember line keeps its four fields', () => {
    // tests/second-night.test.js pins the remember object to four keys. The
    // night is not one of them, so it is stored under a key of its own.
    expect(CONFIG.night.storageKey).not.toBe(CONFIG.remember.key);
  });

  it('reads as night 1 with no key, no storage, or a storage that throws', async () => {
    const { readNight } = await import('../src/core/Game.js');
    expect(readNight(makeStorage())).toBe(1);
    expect(readNight(null)).toBe(1);
    expect(readNight(undefined)).toBe(1);
    const angry = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
    expect(readNight(angry)).toBe(1);
  });

  it('reads a corrupt or out-of-range value as night 1', async () => {
    const { readNight } = await import('../src/core/Game.js');
    for (const raw of ['not a number', '', '0', '3', '99', '-1', 'NaN', 'null']) {
      expect(readNight(makeStorage({ [CONFIG.night.storageKey]: raw })), raw).toBe(1);
    }
  });

  it('writes the choice down and reads it back on the next boot', async () => {
    const { readNight, writeNight, NIGHT_STORAGE_KEY } = await import('../src/core/Game.js');
    const storage = makeStorage();
    expect(writeNight(storage, 2)).toBe(2);
    expect(storage.getItem(NIGHT_STORAGE_KEY)).toBe('2');
    expect(readNight(storage)).toBe(2);
    expect(writeNight(storage, 1)).toBe(1);
    expect(readNight(storage)).toBe(1);
  });

  it('never throws on a storage that refuses the write', async () => {
    const { writeNight } = await import('../src/core/Game.js');
    const angry = { setItem() { throw new Error('full'); } };
    expect(() => writeNight(angry, 2)).not.toThrow();
    expect(writeNight(angry, 2)).toBe(2);
  });

  it('normalises anything that is not night 2 to night 1', async () => {
    const { normaliseNight } = await import('../src/core/Game.js');
    expect(normaliseNight(2)).toBe(2);
    expect(normaliseNight('2')).toBe(2);
    expect(normaliseNight(1)).toBe(1);
    expect(normaliseNight(0)).toBe(1);
    expect(normaliseNight(3)).toBe(1);
    expect(normaliseNight(undefined)).toBe(1);
    expect(normaliseNight(null)).toBe(1);
  });
});

/* --------------------------------------------------------- the two buildings */

describe('the night picks the building', () => {
  it('floorsFor(2) is the Annexe and floorsFor(1) is the office', async () => {
    const { floorsFor } = await import('../src/core/Game.js');
    const { FLOORS, FLOORS_NIGHT_2 } = await import('../src/world/World.js');
    expect(floorsFor(1)).toBe(FLOORS);
    expect(floorsFor(2)).toBe(FLOORS_NIGHT_2);
    expect(floorsFor(undefined)).toBe(FLOORS);
    expect(floorsFor(9)).toBe(FLOORS);
  });

  it('both tables hold five floors, keyed 1-5, with the same entry shape', async () => {
    const { floorsFor } = await import('../src/core/Game.js');
    for (const night of [1, 2]) {
      const floors = floorsFor(night);
      expect(Object.keys(floors).map(Number).sort(), `night ${night}`).toEqual([1, 2, 3, 4, 5]);
      for (const n of [1, 2, 3, 4, 5]) {
        const entry = floors[n];
        expect(entry.map, `night ${night} floor ${n}`).toBeTruthy();
        expect(entry.lift, `night ${night} floor ${n}`).toBeTruthy();
        expect(Array.isArray(entry.patrol), `night ${night} floor ${n}`).toBe(true);
      }
    }
    expect(floorsFor(2)[1].name).toBe('Triage');
    expect(floorsFor(1)[1].name).toBe('Reception');
  });

  it('night 1\'s floor 1 has no task cell, and the Annexe\'s floor 1 does', async () => {
    const { floorsFor } = await import('../src/core/Game.js');
    // The office's first job is the printer Prop; the Annexe's is a cell on the
    // Triage map, which is why the night-2 chain starts on floor 1.
    expect(floorsFor(1)[1].task).toBe(null);
    expect(floorsFor(2)[1].task).toBeTruthy();
    for (const n of [2, 3, 4, 5]) {
      expect(floorsFor(1)[n].task, `night 1 floor ${n}`).toBeTruthy();
      expect(floorsFor(2)[n].task, `night 2 floor ${n}`).toBeTruthy();
    }
  });
});

/* ---------------------------------------------------------- the title markup */

describe('the night picker in the title', () => {
  it('is a radiogroup with one button per night, labelled from the string table', () => {
    const group = /<div[^>]*id="night-picker"[^>]*>/.exec(html);
    expect(group, 'the picker is in the markup').toBeTruthy();
    expect(group[0]).toContain('role="radiogroup"');
    expect(group[0]).toContain('aria-labelledby="night-picker-label"');
    expect(html).toContain('id="night-picker-label"');
    for (const night of [1, 2]) {
      const tag = new RegExp(`<button[^>]*id="night-choice-${night}"[^>]*>`).exec(html);
      expect(tag, `night-choice-${night}`).toBeTruthy();
      expect(tag[0]).toContain('type="button"');
      expect(tag[0]).toContain('role="radio"');
      expect(tag[0]).toContain('aria-checked=');
      expect(tag[0]).toContain(`data-night="${night}"`);
      // every word comes from strings.js: the button ships empty
      expect(html).toMatch(new RegExp(`id="night-choice-${night}"[^>]*></button>`));
    }
  });

  it('ships the night-1 button checked, because night 1 is the default', () => {
    expect(html).toMatch(/id="night-choice-1"[^>]*aria-checked="true"/);
    expect(html).toMatch(/id="night-choice-2"[^>]*aria-checked="false"/);
  });

  it('is its own layer over the title, not a button inside the title button', () => {
    // #overlay is role="button": a night button inside it would be a nested
    // interactive control, and a press on it would bubble up and start the night.
    const overlay = /<div[^>]*id="overlay"[^>]*>([\s\S]*?)\n    <\/div>/.exec(html);
    expect(overlay).toBeTruthy();
    expect(overlay[1]).not.toContain('night-picker');
    expect(overlay[1]).not.toContain('night-choice');
    expect(css).toMatch(/#night-picker \{[^}]*position: fixed/);
    expect(css).toMatch(/#night-picker \{[^}]*pointer-events: none/);
    // The row is transparent to the pointer, its children are not.
    expect(css).toMatch(/#night-picker > \* \{[^}]*pointer-events: auto/);
  });

  it('paints above the title overlay and has a hidden state', () => {
    const overlayZ = Number(/#overlay \{[^}]*z-index: (\d+)/.exec(css)[1]);
    const pickerZ = Number(/#night-picker \{[^}]*z-index: (\d+)/.exec(css)[1]);
    expect(pickerZ).toBeGreaterThan(overlayZ);
    expect(css).toMatch(/#night-picker\.hidden \{ display: none/);
  });

  it('has a word for each night, and a name for the group', () => {
    expect(STRINGS['title.pick.label']).toBeTruthy();
    expect(STRINGS['title.pick.1']).toMatch(/Night 1/);
    expect(STRINGS['title.pick.2']).toMatch(/Night 2/);
    expect(STRINGS['title.pick.2']).toMatch(/Annexe/);
    for (const key of ['title.pick.label', 'title.pick.1', 'title.pick.2']) {
      expect(STRINGS[key].length, key).toBeLessThanOrEqual(60);
    }
  });
});

/* ------------------------------------------------------- Game wires the picker */

describe('Game picks the night', () => {
  it('wires both buttons from the constructor, and a press never starts the night', () => {
    expect(gameSrc).toMatch(/this\.bindNightPicker\(\);/);
    expect(gameSrc).toMatch(/bindNightPicker\(\) \{/);
    expect(gameSrc).toContain('getElementById(`night-choice-${night}`)');
    expect(gameSrc).toMatch(/stopPropagation\(\)[\s\S]{0,120}this\.setNight\(night\)/);
  });

  it('writes the choice down and rebuilds the night for it', () => {
    const body = /setNight\(night\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(body, 'Game.setNight').toBeTruthy();
    expect(body[1]).toContain('writeNight(this.storage, night)');
    expect(body[1]).toContain('createTaskSystem(CONFIG, { night: this.remember.nights, nightId: value })');
    expect(body[1]).toContain('loadFloor(CONFIG.building.firstFloor');
    expect(body[1]).toContain('this.email.receive(this.tasks.emailKey)');
    expect(body[1]).toContain('this.hud.setNight(value)');
    expect(body[1]).toContain('resetLiftWait()');
  });

  it('takes the picker down with the title', () => {
    const body = /startNight\(\) \{([\s\S]*?)\n  \}/.exec(gameSrc);
    expect(body).toBeTruthy();
    expect(body[1]).toContain('hideNightPicker()');
  });

  it('reads the night once at boot, before the building is built', () => {
    const boot = /constructor\(canvas\) \{([\s\S]*?)this\.renderer = createRenderer/.exec(gameSrc);
    expect(boot, 'the top of the constructor').toBeTruthy();
    expect(boot[1]).toContain('this.storage = defaultStorage();');
    expect(boot[1]).toContain('this.night = readNight(this.storage);');
    expect(gameSrc.match(/readNight\(/g) || []).toHaveLength(2); // the export and the boot
  });

  it('hands the night to the HUD at boot, so the card and the objective read it', () => {
    expect(gameSrc).toContain('this.hud.setNight(this.night)');
  });
});

/* --------------------------------------------------------------- the HUD side */

describe('the HUD fills the picker from the string table', () => {
  it('writes both labels and the group name, and marks the night in force', async () => {
    const { dom, hud } = await makeHud();
    hud.applyStaticText();
    expect(dom.byId('night-picker-label').textContent).toBe(STRINGS['title.pick.label']);
    expect(dom.byId('night-choice-1').textContent).toBe(STRINGS['title.pick.1']);
    expect(dom.byId('night-choice-2').textContent).toBe(STRINGS['title.pick.2']);
    // The HUD is night 1 until Game says otherwise.
    expect(dom.byId('night-choice-1').getAttribute('aria-checked')).toBe('true');
    expect(dom.byId('night-choice-2').getAttribute('aria-checked')).toBe('false');
  });

  it('moves the check to night 2 when Game says so', async () => {
    const { dom, hud } = await makeHud();
    expect(hud.setNight(2)).toBe(2);
    expect(dom.byId('night-choice-2').getAttribute('aria-checked')).toBe('true');
    expect(dom.byId('night-choice-1').getAttribute('aria-checked')).toBe('false');
    expect(hud.setNight(1)).toBe(1);
    expect(dom.byId('night-choice-1').getAttribute('aria-checked')).toBe('true');
  });

  it('takes the picker down when the night starts', async () => {
    const { dom, hud } = await makeHud();
    expect(dom.byId('night-picker').classList.contains('hidden')).toBe(false);
    expect(hud.hideNightPicker()).toBe(false);
    expect(dom.byId('night-picker').classList.contains('hidden')).toBe(true);
  });

  it('every id the HUD looks up for the picker is in the markup', () => {
    for (const id of ['night-picker', 'night-picker-label', 'night-choice-1', 'night-choice-2']) {
      expect(hudSrc).toContain(`getElementById('${id}')`);
      expect(html).toContain(`id="${id}"`);
    }
  });

  it('no word of the picker is hardcoded in the UI or the markup', () => {
    for (const key of ['title.pick.label', 'title.pick.1', 'title.pick.2']) {
      expect(hudSrc).not.toContain(STRINGS[key]);
      expect(html).not.toContain(STRINGS[key]);
    }
  });
});

/* ----------------------------------------------------------- the ending screen */

describe('the ending says which night it was', () => {
  it('has a line under the ending title in the markup', () => {
    const tag = /<p[^>]*id="ending-night"[^>]*><\/p>/.exec(html);
    expect(tag, 'an empty <p> for the night line').toBeTruthy();
    expect(css).toMatch(/#ending \.ending-night \{/);
  });

  it('fills it for night 1 and for night 2', async () => {
    const { dom, hud } = await makeHud();
    hud.showEnding('filed', { filedTasks: TASK_KEYS, timeMinutes: 166, night: 1 });
    expect(dom.byId('ending-night').textContent).toBe('Night 1 - the office');
    hud.showEnding('left', { filedTasks: [], timeMinutes: 12, night: 2 });
    expect(dom.byId('ending-night').textContent).toBe('Night 2 - The Annexe');
  });

  it('falls back to the HUD\'s own night when the view names none', async () => {
    const { dom, hud } = await makeHud();
    hud.setNight(2);
    hud.showEnding('filed', { filedTasks: [], timeMinutes: 0 });
    expect(dom.byId('ending-night').textContent).toBe('Night 2 - The Annexe');
  });

  it('lists the five tasks of the night that was played', async () => {
    const { dom, hud } = await makeHud();
    hud.showEnding('filed', { filedTasks: TASK_KEYS_NIGHT_2, timeMinutes: 60, night: 2 });
    const items = dom.byId('ending-tasks').children;
    expect(items).toHaveLength(TASK_KEYS_NIGHT_2.length);
    for (const [i, task] of TASK_KEYS_NIGHT_2.entries()) {
      expect(items[i].textContent, task).toContain(STRINGS[`end.task.${task}`]);
      expect(items[i].textContent, task).toContain('filed');
    }
    // and night 1 still lists its own five
    hud.showEnding('filed', { filedTasks: TASK_KEYS, timeMinutes: 60, night: 1 });
    expect(dom.byId('ending-tasks').children).toHaveLength(TASK_KEYS.length);
    expect(dom.byId('ending-tasks').children[0].textContent).toContain(STRINGS['end.task.printer']);
  });

  it('Game passes the night it played to the ending', () => {
    const body = /showEnding\(kind, \{([\s\S]*?)\}\);/.exec(gameSrc);
    expect(body, 'Game.endNight calls showEnding').toBeTruthy();
    expect(body[1]).toContain('night: this.night');
  });

  it('the night names and the line exist, and the line is filled, not written', () => {
    expect(STRINGS['night.name.1']).toBe('the office');
    expect(STRINGS['night.name.2']).toBe('The Annexe');
    expect(STRINGS['end.night.line']).toContain('{n}');
    expect(STRINGS['end.night.line']).toContain('{building}');
    expect(hudSrc).not.toContain(STRINGS['end.night.line']);
  });
});

/* -------------------------------------------------------- the how-to-play card */

describe('the how-to-play card has five lines per night', () => {
  it('night 1 is unchanged and night 2 has its own five', () => {
    expect(GUIDE_STEPS).toEqual([
      'guide.step.email', 'guide.step.lift', 'guide.step.work', 'guide.step.file', 'guide.step.quiet',
    ]);
    expect(GUIDE_STEPS_NIGHT_2).toHaveLength(5);
    expect(guideStepsFor(1)).toEqual(GUIDE_STEPS);
    expect(guideStepsFor(2)).toEqual(GUIDE_STEPS_NIGHT_2);
    expect(guideStepsFor(undefined)).toEqual(GUIDE_STEPS);
    // five lines of its own, none of them a night-1 key
    for (const key of GUIDE_STEPS_NIGHT_2) {
      expect(GUIDE_STEPS, key).not.toContain(key);
      expect(STRINGS[key], key).toBeTruthy();
      expect(STRINGS[key].length, `${key}: ${STRINGS[key]}`).toBeLessThanOrEqual(60);
      expect(STRINGS[key], key).not.toContain('\n');
    }
  });

  it('night 2\'s card names its own first job', () => {
    const lines = GUIDE_STEPS_NIGHT_2.map((k) => STRINGS[k]).join(' | ');
    expect(lines).toMatch(/triage desk/i);
    expect(lines).toMatch(/email/i);
    expect(lines).toMatch(/Tab/);
    expect(lines).toMatch(/lift/i);
    expect(lines).toMatch(/Hold E/);
    expect(lines).toMatch(/floor 1/);
    expect(lines).toMatch(/terminal/i);
    expect(lines).toMatch(/quiet/i);
  });

  it('the card shows the night 2 lines once the HUD is told', async () => {
    const { dom, hud } = await makeHud();
    expect(dom.byId('guide-steps').children.map((li) => li.textContent))
      .toEqual(GUIDE_STEPS.map((k) => STRINGS[k]));
    hud.setNight(2);
    expect(dom.byId('guide-steps').children.map((li) => li.textContent))
      .toEqual(GUIDE_STEPS_NIGHT_2.map((k) => STRINGS[k]));
    expect(dom.byId('guide-steps').children).toHaveLength(5);
    hud.setNight(1);
    expect(dom.byId('guide-steps').children.map((li) => li.textContent))
      .toEqual(GUIDE_STEPS.map((k) => STRINGS[k]));
  });

  it('GuideCard.setNight refills in place and reports the keys it now shows', async () => {
    const { dom } = await makeHud();
    const { GuideCard } = await import('../src/ui/GuideCard.js');
    const card = new GuideCard({ storage: null });
    expect(card.steps).toEqual(GUIDE_STEPS);
    expect(card.setNight(2)).toEqual(GUIDE_STEPS_NIGHT_2);
    expect(card.steps).toEqual(GUIDE_STEPS_NIGHT_2);
    expect(dom.byId('guide-steps').children.map((li) => li.textContent))
      .toEqual(GUIDE_STEPS_NIGHT_2.map((k) => STRINGS[k]));
    expect(card.setNight(1)).toEqual(GUIDE_STEPS);
  });

  it('the card reads the list, not a hardcoded five', () => {
    expect(guideSrc).toContain('guideStepsFor(this.night)');
    expect(guideSrc).not.toContain('GUIDE_STEPS[0]');
    expect(guideSrc).toMatch(/setNight\(night\) \{/);
  });
});

/* ------------------------------------------------------------ the night-2 names */

describe('the night-2 names fit where night 1\'s did', () => {
  it('the ending names the five night-2 tasks, one key each', () => {
    for (const task of TASK_KEYS_NIGHT_2) {
      expect(STRINGS[`end.task.${task}`], task).toBeTruthy();
      expect(STRINGS[`end.task.${task}`].length, task).toBeLessThanOrEqual(40);
    }
    expect(taskKeysFor(1)).toEqual(TASK_KEYS);
    expect(taskKeysFor(2)).toEqual(TASK_KEYS_NIGHT_2);
  });

  it('night 2\'s five objective lines are one line each and fit the rendered line', () => {
    const prefix = STRINGS['hud.objective'].replace('{text}', '');
    for (const task of TASK_KEYS_NIGHT_2) {
      const line = STRINGS[`night2.objective.${task}`];
      expect(line, task).toBeTruthy();
      expect(line, task).not.toContain('\n');
      expect(line.length, `${task}: ${line}`).toBeLessThanOrEqual(OBJECTIVE_MAX_LENGTH);
      expect((prefix + line).length, `${task}: ${prefix}${line}`).toBeLessThanOrEqual(OBJECTIVE_MAX_LENGTH);
      expect(line, task).toMatch(/Hold E/);
    }
  });
});
