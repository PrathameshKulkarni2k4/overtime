import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  STRINGS,
  TASK_KEYS,
  ENDING_KEYS,
  CAUGHT_LINE_COUNT,
  OBJECTIVE_MAX_LENGTH,
  fill,
} from '../src/ui/strings.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const hudSrc = readFileSync(root('../src/ui/Hud.js'), 'utf8');
const panelSrc = readFileSync(root('../src/ui/EmailPanel.js'), 'utf8');
const guideSrc = readFileSync(root('../src/ui/GuideCard.js'), 'utf8');
const html = readFileSync(root('../index.html'), 'utf8');
const uiSrc = `${hudSrc}\n${panelSrc}\n${guideSrc}`;

/** Every literal key the UI asks the string table for: STRINGS['x'], STRINGS["x"]. */
function literalKeys(src) {
  const keys = new Set();
  for (const m of src.matchAll(/STRINGS\[\s*['"]([^'"]+)['"]\s*\]/g)) keys.add(m[1]);
  return [...keys];
}

/** The dynamic key families the UI builds with a template literal. */
const TEMPLATE_VALUES = {
  state: ['patrol', 'investigate', 'chase'],
  n: Array.from({ length: CAUGHT_LINE_COUNT }, (_, i) => i + 1),
  ending: ENDING_KEYS,
  kind: ENDING_KEYS,
  task: TASK_KEYS,
  key: TASK_KEYS,
  'this.key': TASK_KEYS,
};

/** Every key built by a STRINGS[`...${x}...`] template in the UI. */
function templateKeys(src) {
  const keys = [];
  for (const m of src.matchAll(/STRINGS\[\s*`([^`]+)`\s*\]/g)) {
    const template = m[1];
    const parts = template.split(/\$\{([^}]+)\}/);
    // parts alternates: text, expr, text, expr, ..., text
    let built = [''];
    for (let i = 0; i < parts.length; i += 1) {
      if (i % 2 === 0) {
        built = built.map((b) => b + parts[i]);
      } else {
        const values = TEMPLATE_VALUES[parts[i].trim()];
        if (!values) throw new Error(`no sample values for template expression \${${parts[i]}} in ${template}`);
        built = built.flatMap((b) => values.map((v) => b + v));
      }
    }
    keys.push(...built);
  }
  return keys;
}

const requestedKeys = [...new Set([...literalKeys(uiSrc), ...templateKeys(uiSrc)])];

// A minimal DOM so the Hud and the EmailPanel can be driven in the node test env.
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
    appendChild(child) {
      this.children.push(child);
      return child;
    }
    addEventListener(type, fn) {
      (this.handlers[type] ??= []).push(fn);
    }
    fire(type, event = {}) {
      const e = { defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() { this.stopped = true; }, ...event };
      for (const fn of this.handlers[type] ?? []) fn(e);
      return e;
    }
  }
  // The markup ships some elements with a class (class="hidden"); seed the fake
  // elements from index.html so the UI starts from the same state as the page.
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
  const created = [];
  const winHandlers = {};
  const document = {
    getElementById: byId,
    querySelector: (sel) => byId(`selector:${sel}`),
    createElement: (tag) => {
      const el = new El(tag);
      created.push(el);
      return el;
    },
  };
  const window = {
    addEventListener: (type, fn, capture) => {
      (winHandlers[type] ??= []).push({ fn, capture: !!capture });
    },
  };
  const fireWindow = (type, event = {}) => {
    const e = { defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; }, stopPropagation() {}, ...event };
    for (const { fn } of winHandlers[type] ?? []) fn(e);
    return e;
  };
  return { byId, created, document, window, fireWindow };
}

describe('ui strings: the table covers everything the UI asks for', () => {
  it('has a value for every key the UI reads, literal or templated', () => {
    const missing = requestedKeys.filter((k) => STRINGS[k] === undefined);
    expect(missing).toEqual([]);
    expect(requestedKeys.length).toBeGreaterThan(20);
  });

  it('has one objective line for each of the five tasks, plus the two task-end lines', () => {
    for (const task of TASK_KEYS) expect(STRINGS[`objective.${task}`], `objective.${task}`).toBeTruthy();
    expect(STRINGS['objective.filed']).toBeTruthy();
    expect(STRINGS['objective.done']).toBeTruthy();
    expect(TASK_KEYS).toEqual(['printer', 'file', 'stamp', 'server', 'signature']);
  });

  it('no string is empty, except the fifth email sender', () => {
    const empty = Object.entries(STRINGS)
      .filter(([, v]) => typeof v !== 'string' || v.trim() === '')
      .map(([k]) => k);
    expect(empty).toEqual(['email.signature.from']);
  });

  it('objective lines are one line each and 60 characters or less', () => {
    const objectives = Object.entries(STRINGS).filter(([k]) => k.startsWith('objective.'));
    expect(objectives.length).toBe(8);
    for (const [key, text] of objectives) {
      expect(text, key).not.toContain('\n');
      expect(text.length, `${key}: ${text}`).toBeLessThanOrEqual(OBJECTIVE_MAX_LENGTH);
      expect(text.length, key).toBeGreaterThan(0);
    }
    expect(OBJECTIVE_MAX_LENGTH).toBe(60);
  });

  it('has the two ending lines, word for word', () => {
    expect(STRINGS['end.filed']).toBe('The report is filed. Nobody is in yet.');
    expect(STRINGS['end.left']).toBe('You can leave. It will still be due on Monday.');
  });

  it('has all four caught lines', () => {
    for (let i = 1; i <= CAUGHT_LINE_COUNT; i += 1) {
      expect(STRINGS[`caught.${i}`], `caught.${i}`).toBeTruthy();
    }
    expect(STRINGS['caught.5']).toBeUndefined();
  });

  it('fills {placeholders} and leaves an unknown one visible', () => {
    expect(fill(STRINGS['hud.keycard'], { level: 2 })).toBe('KEYCARD 2');
    expect(fill(STRINGS['end.time.hours'], { hours: 2, minutes: 5 })).toBe('2 h 5 m');
    expect(fill('{a} {b}', { a: 1 })).toBe('1 {b}');
  });
});

describe('ui strings: the markup and the DOM ids the UI looks up', () => {
  it('every id the UI reads is in index.html', () => {
    const ids = [...uiSrc.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(5);
    for (const id of new Set(ids)) expect(html, id).toContain(`id="${id}"`);
  });

  it('index.html carries the keycard, caught and ending elements, and no minimap', () => {
    expect(html).toContain('id="keycard"');
    expect(html).toContain('id="caught"');
    expect(html).toContain('id="ending"');
    expect(html).toContain('id="ending-tasks"');
    expect(html).toContain('id="ending-time"');
    expect(html).toContain('id="ending-restart"');
    expect(html).toMatch(/id="keycard"[^>]*><\/span>/); // filled from the string table, never hardcoded
    expect(html.toLowerCase()).not.toContain('minimap');
    expect(html.toLowerCase()).not.toContain('inventory');
  });

  it('the strings added this milestone are not hardcoded in the UI or the markup', () => {
    const owned = Object.entries(STRINGS).filter(([k]) =>
      /^(objective\.|end\.|caught\.|hud\.keycard|hud\.floor|hud\.lift|guide\.)/.test(k),
    );
    expect(owned.length).toBeGreaterThan(20);
    for (const [key, text] of owned) {
      if (key === 'end.task.filed' || key === 'end.task.missed') continue; // template shapes
      expect(hudSrc, key).not.toContain(text);
      expect(panelSrc, key).not.toContain(text);
      expect(guideSrc, key).not.toContain(text);
      expect(html, key).not.toContain(text);
    }
  });
});

describe('Hud', () => {
  let dom;
  let Hud;

  beforeEach(async () => {
    dom = makeDom();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    ({ Hud } = await import('../src/ui/Hud.js'));
  });

  it('sets the keycard level with setKeycard()', () => {
    const hud = new Hud();
    expect(dom.byId('keycard').textContent).toBe('KEYCARD 0');
    hud.setKeycard(2);
    expect(dom.byId('keycard').textContent).toBe('KEYCARD 2');
    hud.setKeycard(5);
    expect(dom.byId('keycard').textContent).toBe('KEYCARD 5');
  });

  it('takes the keycard level from update() too, and keeps the four other HUD elements', () => {
    const hud = new Hud();
    hud.update({ clock: { label: '9:02 pm' }, state: 'investigate', noise: 6, maxNoise: 12, objective: STRINGS['objective.file'], keycard: 1 });
    expect(dom.byId('clock').textContent).toBe('9:02 pm');
    expect(dom.byId('state').textContent).toBe('investigate');
    expect(dom.byId('noise-bar').style.width).toBe('50%');
    expect(dom.byId('objective').textContent).toBe(`Objective: ${STRINGS['objective.file']}`);
    expect(dom.byId('keycard').textContent).toBe('KEYCARD 1');
  });

  it('shows the caught overlay with one of the four lines and will not be skipped', () => {
    const hud = new Hud();
    // The first-run how-to-play card is up on a fresh Hud and holds the
    // keyboard itself: dismiss it, so this test measures the caught overlay
    // alone (tests/ui-guide.test.js is where the card's own hold is tested).
    dom.byId('guide-close').fire('click');
    const caught = dom.byId('caught');
    expect(caught.classList.contains('hidden')).toBe(true);

    hud.showCaught(2);
    expect(caught.classList.contains('hidden')).toBe(false);
    expect(dom.byId('caught-line').textContent).toBe(STRINGS['caught.2']);

    // key, mouse and click are swallowed while the overlay is up
    for (const type of ['keydown', 'mousedown', 'pointerdown', 'click', 'contextmenu', 'touchstart']) {
      const e = dom.fireWindow(type);
      expect(e.defaultPrevented, type).toBe(true);
      expect(e.stopped, type).toBe(true);
    }
    // the overlay has no dismiss listener of its own
    expect(dom.byId('caught').fire('click').defaultPrevented).toBe(false);
    expect(caught.classList.contains('hidden')).toBe(false);
    // keyup still reaches the input, so a held key is released
    expect(dom.fireWindow('keyup').defaultPrevented).toBe(false);

    hud.showCaught(5); // wraps back round to line 1
    expect(dom.byId('caught-line').textContent).toBe(STRINGS['caught.1']);

    hud.hideCaught();
    expect(caught.classList.contains('hidden')).toBe(true);
    expect(dom.fireWindow('keydown').defaultPrevented).toBe(false);
  });

  it('shows Ending A with the task list and the time taken', () => {
    const hud = new Hud();
    hud.showEnding('filed', { filedTasks: ['printer', 'file', 'stamp', 'server', 'signature'], timeMinutes: 160 });

    const ending = dom.byId('ending');
    expect(ending.classList.contains('hidden')).toBe(false);
    expect(ending.dataset.ending).toBe('filed');
    expect(dom.byId('ending-line').textContent).toBe(STRINGS['end.filed']);
    expect(dom.byId('ending-title').textContent).toBe(STRINGS['end.title.filed']);
    expect(dom.byId('ending-time').textContent).toBe('Time taken: 2 h 40 m');
    expect(dom.byId('ending-restart').textContent).toBe('Start a new night');

    const items = dom.byId('ending-tasks').children;
    expect(items).toHaveLength(TASK_KEYS.length);
    expect(items.every((li) => li.className.includes('is-filed'))).toBe(true);
    expect(items[0].textContent).toBe('Printer page - filed');
  });

  it('shows Ending B with the missed tasks marked and a short duration', () => {
    const hud = new Hud();
    hud.showEnding('left', { filedTasks: ['printer'], timeMinutes: 45 });
    expect(dom.byId('ending').dataset.ending).toBe('left');
    expect(dom.byId('ending-line').textContent).toBe(STRINGS['end.left']);
    expect(dom.byId('ending-time').textContent).toBe('Time taken: 45 m');
    const items = dom.byId('ending-tasks').children;
    expect(items[0].className).toContain('is-filed');
    expect(items[1].className).toContain('is-missed');
    expect(items[1].textContent).toBe('Your record - not filed');
  });

  it('starts a new night through onNewNight, and reloads when Game sets nothing', () => {
    const hud = new Hud();
    let reloaded = 0;
    globalThis.location = { reload: () => { reloaded += 1; } };
    dom.byId('ending-restart').fire('click');
    expect(reloaded).toBe(1);

    hud.onNewNight = () => 'restarted';
    expect(hud.newNight()).toBe('restarted');
    dom.byId('ending-restart').fire('click');
    expect(reloaded).toBe(1); // the Game handler replaced the reload
    delete globalThis.location;
  });

  it('fills the title overlay and the ending labels from the string table', () => {
    const hud = new Hud();
    hud.applyStaticText();
    expect(dom.byId('selector:#overlay h1').textContent).toBe(STRINGS['title.heading']);
    expect(dom.byId('selector:#overlay p:not(.keys)').textContent).toBe(STRINGS['title.hint']);
    expect(dom.byId('selector:#overlay .keys').textContent).toBe(STRINGS['title.keys']);
    expect(dom.byId('ending-restart').textContent).toBe(STRINGS['end.restart']);
    expect(dom.byId('ending-tasks-label').textContent).toBe(STRINGS['end.tasks.label']);
  });
});

describe('EmailPanel', () => {
  let dom;
  let EmailPanel;

  beforeEach(async () => {
    dom = makeDom();
    globalThis.document = dom.document;
    ({ EmailPanel } = await import('../src/ui/EmailPanel.js'));
  });

  it('shows each of the five task emails by its key', () => {
    const panel = new EmailPanel();
    for (const key of TASK_KEYS) {
      panel.receive(key);
      expect(dom.byId('email-subject').textContent).toBe(`Subject: ${STRINGS[`email.${key}.subject`]}`);
      expect(dom.byId('email-body').textContent).toBe(STRINGS[`email.${key}.body`]);
      expect(dom.byId('email-from').textContent).toBe(`From: ${STRINGS[`email.${key}.from`]}`);
    }
  });

  it('shows the fifth email with an empty sender on purpose', () => {
    const panel = new EmailPanel();
    panel.receive('signature');
    expect(STRINGS['email.signature.from']).toBe('');
    expect(dom.byId('email-from').textContent).toBe('From: ');
    expect(panel.senderLine('signature')).toBe('From: ');
    expect(dom.byId('email-body').textContent).toContain('He is already there.');
  });

  it('still shows a reminder and falls back to the empty state for an unknown key', () => {
    const panel = new EmailPanel();
    panel.receive('reminder.printer');
    expect(dom.byId('email-body').textContent).toBe(STRINGS['reminder.printer']);

    panel.receive('no-such-mail');
    expect(dom.byId('email-body').textContent).toBe(STRINGS['email.empty']);
    expect(dom.byId('email-from').textContent).toBe('');
  });

  it('opens and closes on setVisible without touching the game clock', () => {
    const panel = new EmailPanel();
    const el = dom.byId('email-panel');
    expect(el.classList.contains('hidden')).toBe(true);
    panel.setVisible(true);
    expect(el.classList.contains('hidden')).toBe(false);
    panel.setVisible(false);
    expect(el.classList.contains('hidden')).toBe(true);
  });
});
