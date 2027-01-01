/**
 * The guide: which floor you are on, where the job is, and the how-to-play card.
 *
 * Covers the string table (the new keys, and that every objective line says
 * what to do and which floor), the Hud's floor label and lift hint, the
 * first-run card (shown once, dismissible, reopened from the pause screen), the
 * markup and styles it needs, and the contrast of every colour it adds.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  STRINGS,
  TASK_KEYS,
  OBJECTIVE_MAX_LENGTH,
  OBJECTIVE_FLOORS,
  GUIDE_STEPS,
  floorOfObjective,
} from '../src/ui/strings.js';
import { GUIDE_STORAGE_KEY } from '../src/ui/GuideCard.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(root('../index.html'), 'utf8');
const css = readFileSync(root('../src/styles.css'), 'utf8');
const hudSrc = readFileSync(root('../src/ui/Hud.js'), 'utf8');
const guideSrc = readFileSync(root('../src/ui/GuideCard.js'), 'utf8');
const pauseSrc = readFileSync(root('../src/ui/PauseScreen.js'), 'utf8');

/* ------------------------------------------------------------- the fake DOM */

function makeDom({ storage = null } = {}) {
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
    fire(type, event = {}) {
      const e = {
        target: this,
        defaultPrevented: false,
        stopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {},
        stopImmediatePropagation() { this.stopped = true; },
        ...event,
      };
      for (const fn of this.handlers[type] ?? []) fn(e);
      return e;
    }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    getAttribute(name) { return this.attrs[name]; }
    focus() { document.activeElement = this; }
    contains(target) { return target === this || this.children.includes(target); }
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

  const winHandlers = [];
  const document = {
    getElementById: byId,
    querySelector: (sel) => byId(`selector:${sel}`),
    createElement: (tag) => new El(tag),
    body: byId('body'),
    activeElement: null,
    addEventListener: () => {},
  };
  const window = {
    addEventListener: (type, fn, capture) => {
      winHandlers.push({ type, fn, capture: !!capture });
    },
  };
  /** Fire a window event, capture listeners first, like the browser does. */
  const fireWindow = (type, event = {}) => {
    const e = {
      type,
      target: byId('body'),
      defaultPrevented: false,
      stopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      stopImmediatePropagation() { this.stopped = true; },
      ...event,
    };
    const listeners = winHandlers.filter((h) => h.type === type);
    for (const h of [...listeners.filter((h) => h.capture), ...listeners.filter((h) => !h.capture)]) {
      h.fn(e);
      if (e.stopped) break;
    }
    return e;
  };

  return { byId, document, window, fireWindow, storage };
}

/** A storage double: one string in, one string out, exactly like localStorage. */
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

/**
 * Build a Hud over a fresh fake DOM. `storage` is put where localStorage lives
 * before the Hud is built, because that is where GuideCard looks for the flag.
 */
async function makeHud(storage = makeStorage()) {
  const dom = makeDom();
  globalThis.document = dom.document;
  globalThis.window = dom.window;
  globalThis.localStorage = storage;
  const { Hud } = await import('../src/ui/Hud.js');
  const hud = new Hud();
  return { dom, hud, storage, fireWindow: dom.fireWindow };
}

/* ---------------------------------------------------- reading the stylesheet */

/** Every rule body for an exact selector, in file order. */
function ruleBodies(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`, 'g');
  return [...css.matchAll(re)].map((m) => m[1]);
}

/** The first rule body for a selector. */
function rule(selector) {
  const all = ruleBodies(selector);
  expect(all.length, `a rule for ${selector}`).toBeGreaterThan(0);
  return all[0];
}

/** The first match of a pattern in any rule for that selector, or null. */
function declared(selector, pattern) {
  for (const body of ruleBodies(selector)) {
    const m = pattern.exec(body);
    if (m) return m;
  }
  return null;
}

/* ------------------------------------------------------------------- strings */

describe('the guide strings exist and fit a phone', () => {
  it('has a heading, five lines, a note and a close word', () => {
    expect(STRINGS['guide.heading']).toBeTruthy();
    expect(STRINGS['guide.note']).toBeTruthy();
    expect(STRINGS['guide.close']).toBeTruthy();
    expect(GUIDE_STEPS).toHaveLength(5);
    for (const key of GUIDE_STEPS) expect(STRINGS[key], key).toBeTruthy();
  });

  it('says the five things the card is for, in the card\'s own words', () => {
    const lines = GUIDE_STEPS.map((k) => STRINGS[k]).join(' | ');
    expect(lines).toMatch(/email/i);          // read the email
    expect(lines).toMatch(/Tab/);             // ... with Tab
    expect(lines).toMatch(/Email button/);    // ... or the phone's button
    expect(lines).toMatch(/lift/i);           // take the lift
    expect(lines).toMatch(/Interact/);        // ... with E or the Interact button
    expect(lines).toMatch(/Hold E/);          // hold E on the object
    expect(lines).toMatch(/floor 1/);         // ride back to floor 1
    expect(lines).toMatch(/terminal/i);       // ... and file it there
    expect(lines).toMatch(/quiet/i);          // stay quiet
  });

  it('no guide line is a paragraph: 60 characters or fewer, one line each', () => {
    for (const key of [...GUIDE_STEPS, 'guide.heading', 'guide.note', 'guide.close']) {
      expect(STRINGS[key], key).not.toContain('\n');
      expect(STRINGS[key].length, `${key}: ${STRINGS[key]}`).toBeLessThanOrEqual(60);
    }
  });

  it('the pause screen has its How to play button word', () => {
    expect(STRINGS['pause.guide']).toBe('How to play');
    expect(pauseSrc).toContain("STRINGS['pause.guide']");
    expect(html).toContain('id="pause-guide"');
  });

  it('the floor label and the lift hint have their words', () => {
    expect(STRINGS['hud.floor']).toContain('{number}');
    expect(STRINGS['hud.floor']).toContain('{name}');
    expect(STRINGS['hud.floor.bare']).toContain('{number}');
    expect(STRINGS['hud.lift.hint']).toBe('Take the lift to floor {floor}');
  });
});

describe('the objective lines say what to do and which floor', () => {
  it('every task objective names its floor and a thing to do', () => {
    for (const task of TASK_KEYS) {
      const line = STRINGS[`objective.${task}`];
      const floor = OBJECTIVE_FLOORS[task];
      expect(floor, task).toBeGreaterThanOrEqual(1);
      expect(line, task).toContain(`Floor ${floor}`);
      // a verb the player can act on, not just a room name
      expect(line, task).toMatch(/Hold E|Sign|Read|Take/);
      expect(line.length, `${task}: ${line}`).toBeLessThanOrEqual(OBJECTIVE_MAX_LENGTH);
    }
  });

  it('the filing line sends the player back to the terminal on floor 1', () => {
    expect(STRINGS['objective.filed']).toContain('Floor 1');
    expect(STRINGS['objective.filed']).toMatch(/terminal/);
    expect(OBJECTIVE_FLOORS.filed).toBe(1);
  });

  it('the two end-of-night lines keep their words and name no floor', () => {
    expect(STRINGS['objective.done']).toBe('Task filed - wait for the next email');
    expect(STRINGS['objective.night']).toBe('The doors are unlocked - leave');
    expect(floorOfObjective(STRINGS['objective.done'])).toBe(0);
    expect(floorOfObjective(STRINGS['objective.night'])).toBe(0);
  });

  it('the rendered objective line stays under 60 characters with its prefix', () => {
    for (const task of [...TASK_KEYS, 'filed', 'done', 'night']) {
      const line = STRINGS['hud.objective'].replace('{text}', STRINGS[`objective.${task}`]);
      expect(line.length, `${task}: ${line}`).toBeLessThanOrEqual(60);
    }
  });

  it('floorOfObjective maps every task line to its own floor', () => {
    for (const task of TASK_KEYS) {
      expect(floorOfObjective(STRINGS[`objective.${task}`]), task).toBe(OBJECTIVE_FLOORS[task]);
    }
    expect(floorOfObjective('something the table does not know')).toBe(0);
  });

  it('the objective lines are not hardcoded in the UI or the markup', () => {
    for (const key of Object.keys(STRINGS).filter((k) => k.startsWith('objective.'))) {
      expect(hudSrc, key).not.toContain(STRINGS[key]);
      expect(guideSrc, key).not.toContain(STRINGS[key]);
      expect(html, key).not.toContain(STRINGS[key]);
    }
  });
});

/* -------------------------------------------------------- the floor label */

describe('the HUD shows the floor you are on', () => {
  it('setFloor(number, name) writes FLOOR 2 · HR', async () => {
    const { dom, hud } = await makeHud();
    expect(dom.byId('floor').textContent).toBe(''); // nothing until Game says

    hud.setFloor(2, 'HR');
    expect(dom.byId('floor').textContent).toBe('FLOOR 2 · HR');
    expect(hud.floorNumber).toBe(2);
    expect(hud.floorName).toBe('HR');

    hud.setFloor(5, 'Executive');
    expect(dom.byId('floor').textContent).toBe('FLOOR 5 · Executive');
  });

  it('drops the name when the floor has none, and clears on 0', async () => {
    const { dom, hud } = await makeHud();
    hud.setFloor(3);
    expect(dom.byId('floor').textContent).toBe('FLOOR 3');
    hud.setFloor(0);
    expect(dom.byId('floor').textContent).toBe('');
    expect(hud.floorNumber).toBe(0);
  });

  it('takes the floor from update() too, when Game hands it over with the frame', async () => {
    const { dom, hud } = await makeHud();
    hud.update({
      clock: { label: '9:02 pm' },
      state: 'patrol',
      noise: 0,
      maxNoise: 12,
      objective: STRINGS['objective.printer'],
      keycard: 1,
      floor: { number: 4, name: 'IT' },
    });
    expect(dom.byId('floor').textContent).toBe('FLOOR 4 · IT');
    // the clock and the keycard are still the ones it always wrote
    expect(dom.byId('clock').textContent).toBe('9:02 pm');
    expect(dom.byId('keycard').textContent).toBe('KEYCARD 1');
  });

  it('sits in the top strip with the clock, so it costs the HUD no line of its own', () => {
    const strip = /<div class="hud-top">([\s\S]*?)<\/div>/.exec(html);
    expect(strip, 'the top strip is in the markup').toBeTruthy();
    expect(strip[1]).toContain('id="floor"');
    expect(strip[1]).toContain('id="clock"');
  });
});

/* ------------------------------------------------------------ the lift hint */

describe('the objective line says when the job is on another floor', () => {
  it('says "Take the lift to floor 2" from floor 1, and nothing once there', async () => {
    const { dom, hud } = await makeHud();
    hud.setFloor(1, 'Reception');
    hud.setObjective(STRINGS['objective.file']);
    expect(dom.byId('objective').textContent).toBe(`Objective: ${STRINGS['objective.file']}`);
    expect(dom.byId('objective-hint').textContent).toBe('Take the lift to floor 2');

    hud.setFloor(2, 'HR');
    expect(dom.byId('objective-hint').textContent).toBe('');
  });

  it('names the floor the job is on, not the next one up', async () => {
    const { dom, hud } = await makeHud();
    hud.setFloor(1, 'Reception');
    hud.setObjective(STRINGS['objective.signature']);
    expect(dom.byId('objective-hint').textContent).toBe('Take the lift to floor 5');
  });

  it('gives no hint for the end-of-night lines, or before Game has said the floor', async () => {
    const { dom, hud } = await makeHud();
    hud.setObjective(STRINGS['objective.night']);
    expect(dom.byId('objective-hint').textContent).toBe('');
    hud.setObjective(STRINGS['objective.done']);
    expect(dom.byId('objective-hint').textContent).toBe('');
    // no floor yet: the hint would be a guess, so there is none
    hud.setObjective(STRINGS['objective.stamp']);
    expect(dom.byId('objective-hint').textContent).toBe('');
    hud.setFloor(3, 'Finance');
    expect(dom.byId('objective-hint').textContent).toBe('');
  });

  it('keeps the objective line itself working exactly as before', async () => {
    const { dom, hud } = await makeHud();
    hud.setObjective(STRINGS['objective.printer']);
    expect(dom.byId('objective').textContent).toBe('Objective: Floor 1 · Hold E at the printer');
  });
});

/* --------------------------------------------------------- the how-to-play card */

describe('the how-to-play card shows once and hides', () => {
  it('is up on the first start and lists the five lines', async () => {
    const { dom, hud } = await makeHud();
    expect(hud.guideVisible).toBe(true);
    expect(dom.byId('guide').classList.contains('hidden')).toBe(false);
    expect(dom.byId('guide-heading').textContent).toBe(STRINGS['guide.heading']);
    expect(dom.byId('guide-note').textContent).toBe(STRINGS['guide.note']);
    expect(dom.byId('guide-close').textContent).toBe(STRINGS['guide.close']);
    const steps = dom.byId('guide-steps').children;
    expect(steps).toHaveLength(GUIDE_STEPS.length);
    expect(steps.map((li) => li.textContent)).toEqual(GUIDE_STEPS.map((k) => STRINGS[k]));
  });

  it('the close button dismisses it and writes the localStorage flag', async () => {
    const { dom, hud, storage } = await makeHud();
    expect(storage.getItem(GUIDE_STORAGE_KEY)).toBe(null);
    dom.byId('guide-close').fire('click');
    expect(dom.byId('guide').classList.contains('hidden')).toBe(true);
    expect(hud.guideVisible).toBe(false);
    expect(storage.getItem(GUIDE_STORAGE_KEY)).toBe('seen');
  });

  it('Esc dismisses it as well', async () => {
    const { dom, hud, fireWindow } = await makeHud();
    fireWindow('keydown', { key: 'Escape' });
    expect(hud.guideVisible).toBe(false);
    expect(dom.byId('guide').classList.contains('hidden')).toBe(true);
  });

  it('does not come back on the next start: the flag is read', async () => {
    const storage = makeStorage();
    const first = await makeHud(storage);
    first.dom.byId('guide-close').fire('click');
    expect(storage.getItem(GUIDE_STORAGE_KEY)).toBe('seen');

    const second = await makeHud(storage);
    expect(second.hud.guideVisible).toBe(false);
    expect(second.dom.byId('guide').classList.contains('hidden')).toBe(true);
  });

  it('holds the title\'s Enter and the clicks behind it while it is up', async () => {
    const { dom, hud, fireWindow } = await makeHud();
    const key = fireWindow('keydown', { key: 'Enter' });
    expect(key.defaultPrevented).toBe(true);
    expect(key.stopped).toBe(true);
    const click = fireWindow('click', { target: dom.byId('body') });
    expect(click.defaultPrevented).toBe(true);
    // keyup still gets through, so a held key is released
    expect(fireWindow('keyup', { key: 'Enter' }).defaultPrevented).toBe(false);
    // ... and its own close button is never swallowed
    const own = fireWindow('click', { target: dom.byId('guide-close') });
    expect(own.defaultPrevented).toBe(false);
    expect(hud.guideVisible).toBe(true); // that press was the swallow probe, not a dismiss
    // once the card is down nothing is held any more
    dom.byId('guide-close').fire('click');
    expect(fireWindow('keydown', { key: 'Enter' }).defaultPrevented).toBe(false);
  });

  it('works with no storage at all: it simply shows again next time', async () => {
    const { dom, hud } = await makeHud();
    hud.guide.storage = null;
    expect(hud.guide.seen).toBe(false);
    dom.byId('guide-close').fire('click');
    expect(hud.guideVisible).toBe(false);
    expect(hud.guide.seen).toBe(false);
  });
});

describe('the pause screen can reopen the guide', () => {
  it('has a How to play button that puts the card back up', async () => {
    const { dom, hud, storage } = await makeHud();
    dom.byId('guide-close').fire('click'); // read it on the first start
    expect(hud.guideVisible).toBe(false);

    hud.showPause();
    expect(hud.paused).toBe(true);
    expect(dom.byId('pause-guide').textContent).toBe(STRINGS['pause.guide']);

    dom.byId('pause-guide').fire('click');
    expect(hud.guideVisible).toBe(true);
    expect(dom.byId('guide').classList.contains('hidden')).toBe(false);
    // the pause screen stays up behind the card: closing the card returns to it
    expect(hud.paused).toBe(true);

    dom.byId('guide-close').fire('click');
    expect(hud.guideVisible).toBe(false);
    expect(hud.paused).toBe(true);
    expect(storage.getItem(GUIDE_STORAGE_KEY)).toBe('seen');
  });

  it('the button is a real button in the pause card', () => {
    const tag = /<button[^>]*id="pause-guide"[^>]*>/.exec(html);
    expect(tag, 'pause-guide is in the markup').toBeTruthy();
    expect(tag[0]).toContain('type="button"');
    const pause = /<div id="pause"[\s\S]*?\n    <\/div>/.exec(html);
    expect(pause, '#pause is in the markup').toBeTruthy();
    expect(pause[0]).toContain('id="pause-guide"');
  });
});

/* ------------------------------------------------------------------ markup */

describe('the markup the guide adds', () => {
  it('every id the guide and the HUD look up is in index.html', () => {
    for (const id of ['floor', 'objective-hint', 'guide', 'guide-heading', 'guide-steps', 'guide-note', 'guide-close', 'pause-guide']) {
      expect(html, id).toContain(`id="${id}"`);
    }
    for (const id of ['guide', 'guide-heading', 'guide-steps', 'guide-note', 'guide-close']) {
      expect(guideSrc, id).toContain(`getElementById('${id}')`);
    }
  });

  it('the card ships hidden and empty: every word is filled from the table', () => {
    expect(html).toMatch(/<div id="guide" class="hidden"/);
    for (const key of [...GUIDE_STEPS, 'guide.heading', 'guide.note', 'guide.close', 'pause.guide']) {
      expect(html, key).not.toContain(`>${STRINGS[key]}<`);
    }
  });

  it('is a labelled dialog, and sits below the caught sheet it may never cover', () => {
    expect(html).toMatch(/id="guide"[^>]*role="dialog"/);
    expect(html).toMatch(/id="guide"[^>]*aria-labelledby="guide-heading"/);
    const z = (sel) => Number(new RegExp(`#${sel} \\{[^}]*z-index: (\\d+)`).exec(css)[1]);
    expect(z('guide')).toBeGreaterThan(z('pause'));   // over the pause card
    expect(z('guide')).toBeGreaterThan(z('overlay')); // over the title
    expect(z('guide')).toBeLessThan(z('caught'));     // never over the caught sheet
  });

  it('the stylesheet hides it with the class and gives the button a 48 px target', () => {
    expect(css).toMatch(/#guide\.hidden \{ display: none; \}/);
    const close = /#guide \.guide-close \{([^}]*)\}/.exec(css);
    expect(close, 'a rule for the close button').toBeTruthy();
    expect(Number(/min-height: (\d+)px/.exec(close[1])[1])).toBeGreaterThanOrEqual(48);
  });
});

/* ------------------------------------------------------------------ contrast */

describe('every colour the guide adds holds 4.5:1 on its own background', () => {
  const srgb = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (rgb) => 0.2126 * srgb(rgb[0]) + 0.7152 * srgb(rgb[1]) + 0.0722 * srgb(rgb[2]);
  const ratio = (a, b) => {
    const la = lum(a);
    const lb = lum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };
  const hex = (h) => { const s = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)); };
  const over = (alpha, rgb, bg) => rgb.map((c, i) => alpha * c + (1 - alpha) * bg[i]);
  /** An rgba() out of a rule body, as {rgb, alpha}. */
  const rgba = (body) => {
    const m = /rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/.exec(body);
    expect(m, `an rgba() in: ${body.slice(0, 60)}`).toBeTruthy();
    return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: Number(m[4]) };
  };
  /** The colour a selector's rules give its text (the first rule that states one). */
  const colourOf = (selector) => {
    const m = declared(selector, /(?:^|[;\s])color: (#[0-9a-fA-F]{3,6})/);
    expect(m, `${selector} states a colour in styles.css`).toBeTruthy();
    return hex(m[1]);
  };

  // the brightest pixel the audit sampled from a rendered frame
  const CEILING = hex('#f0eadf');

  it('the floor label and the lift hint hold on the HUD plate', () => {
    const plate = rgba(rule('#hud'));
    const behind = over(plate.alpha, plate.rgb, CEILING);
    for (const selector of ['#floor', '#objective-hint', '#objective']) {
      const value = ratio(colourOf(selector), behind);
      expect(value, selector).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the floor label is as bright as the clock, not the dim one', () => {
    expect(rule('#floor')).toMatch(/color: #d8dee9/);
  });

  it('the card holds on its own background over the brightest frame', () => {
    const backdrop = rgba(rule('#guide'));
    const card = rgba(rule('#guide .guide-card'));
    const behind = over(card.alpha, card.rgb, over(backdrop.alpha, backdrop.rgb, CEILING));
    for (const selector of ['#guide .guide-heading', '#guide .guide-step', '#guide .guide-note']) {
      const value = ratio(colourOf(selector), behind);
      expect(value, selector).toBeGreaterThanOrEqual(4.5);
    }
    // the close button: dark ink on the amber fill
    expect(ratio(colourOf('#guide .guide-close'), hex('#e0a33c'))).toBeGreaterThanOrEqual(4.5);
  });
});

/* --------------------------------------------------------- a 360 px phone */

describe('the HUD still clears the pause backdrop on a phone', () => {
  /**
   * The noise bar's bottom edge, in px, from the numbers the stylesheet states:
   * the HUD's own padding, its gap, one line per child at 1.2 line-height, and
   * the bar's own height and border. The pause backdrop starts at 104 px
   * (tests/ui-a11y-contrast.test.js), so everything above it stays uncovered.
   */
  function noiseBottom() {
    const hud = rule('#hud');
    const base = Number(/font-size: calc\((\d+)px/.exec(hud)[1]);
    const padTop = Number(/padding: calc\((\d+)px \+ env\(safe-area-inset-top\)\)/.exec(hud)[1]);
    const gap = Number(/gap: (\d+)px/.exec(hud)[1]);
    const em = (selector) => {
      const m = declared(selector, /font-size: ([\d.]+)em/);
      return m ? Number(m[1]) : 1;
    };
    const line = (emValue) => base * emValue * 1.2;
    const noise = rule('#noise');
    const bar = Number(/height: (\d+)px/.exec(noise)[1]) + 2 * Number(/border: (\d+)px/.exec(noise)[1]);
    const children = ['.hud-top', '#objective', '#objective-hint', '#noise'].map((sel) => (
      sel === '#noise' ? bar : line(em(sel))
    ));
    // padding, the four children above the noise bar, and the three gaps between
    return padTop + children.reduce((a, b) => a + b, 0) + gap * (children.length - 1);
  }

  it('keeps the noise bar above the 104 px the pause backdrop starts at', () => {
    expect(noiseBottom()).toBeLessThanOrEqual(104);
  });

  it('the hint is one short line, not a second paragraph', () => {
    const m = declared('#objective-hint', /font-size: ([\d.]+)em/);
    expect(Number(m[1])).toBeLessThanOrEqual(1);
    expect(STRINGS['hud.lift.hint'].replace('{floor}', '5').length).toBeLessThanOrEqual(60);
  });

  it('the card fits a 360 px screen and its lines wrap instead of running off it', () => {
    const media = /@media \(max-width: 820px\)[^{]*\{([\s\S]*?)\n\}/.exec(css);
    expect(media, 'the small-screen block').toBeTruthy();
    expect(media[1]).toMatch(/#guide \.guide-card \{[^}]*width: min\(420px, 94vw\)/);
    expect(media[1]).toMatch(/#guide \.guide-step \{[^}]*font-size: 12px/);
    // 94vw of a 360 px screen, with 14 px of padding either side, is still a
    // readable measure: the longest line wraps onto two lines, not into a
    // single character column
    const cardWidth = 0.94 * 360;
    const content = cardWidth - 2 * 14;
    const charWidth = 12 * 0.6; // monospace advance at 12 px
    const longest = Math.max(...GUIDE_STEPS.map((k) => STRINGS[k].length));
    expect(content / charWidth, 'characters per line at 360 px').toBeGreaterThan(longest / 2);
    expect(cardWidth).toBeLessThanOrEqual(360);
  });

  it('the card never scrolls the page: it is a fixed layer, not a page section', () => {
    expect(rule('#guide')).toMatch(/position: fixed/);
    expect(rule('#guide')).toMatch(/inset: 0/);
  });
});
