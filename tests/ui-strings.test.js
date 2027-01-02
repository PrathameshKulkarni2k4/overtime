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
import { LOUD_CAUSES, NO_LOUD_CAUSE } from '../src/systems/NightRecord.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const hudSrc = readFileSync(root('../src/ui/Hud.js'), 'utf8');
const panelSrc = readFileSync(root('../src/ui/EmailPanel.js'), 'utf8');
const guideSrc = readFileSync(root('../src/ui/GuideCard.js'), 'utf8');
const html = readFileSync(root('../index.html'), 'utf8');
const css = readFileSync(root('../src/styles.css'), 'utf8');
const uiSrc = `${hudSrc}\n${panelSrc}\n${guideSrc}`;

/** Every literal key the UI asks the string table for: STRINGS['x'], STRINGS["x"]. */
function literalKeys(src) {
  const keys = new Set();
  for (const m of src.matchAll(/STRINGS\[\s*['"]([^'"]+)['"]\s*\]/g)) keys.add(m[1]);
  return [...keys];
}

/** The dynamic key families the UI builds with a template literal. */
const TEMPLATE_VALUES = {
  // 'absent' is the Manager's own state word when he is on another floor
  // (docs/story/twists.md §3 twist 1): Hud.update() reads hud.state.absent.
  state: ['patrol', 'investigate', 'chase', 'absent'],
  n: Array.from({ length: CAUGHT_LINE_COUNT }, (_, i) => i + 1),
  ending: ENDING_KEYS,
  kind: ENDING_KEYS,
  task: TASK_KEYS,
  key: TASK_KEYS,
  'this.key': TASK_KEYS,
  // Q9: the night picker's two labels (title.pick.1, title.pick.2) and the
  // ending's night line (night.name.1, night.name.2).
  night: [1, 2],
  played: [1, 2],
  // Q20: the loudest thing the night's record heard (end.record.loud.<cause>),
  // the causes NightRecord knows plus the honest zero it reads when it heard
  // nothing.
  loudest: [...LOUD_CAUSES, NO_LOUD_CAUSE],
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

  it('has the four ending lines, word for word', () => {
    // Ending A and Ending B are the shipped lines: they are NOT touched.
    expect(STRINGS['end.filed']).toBe('The report is filed. Nobody is in yet.');
    expect(STRINGS['end.left']).toBe('You can leave. It will still be due on Monday.');
    // Ending C and Ending D sit beside them (docs/story/twists.md §4).
    expect(STRINGS['end.disputed']).toBe('The objection is noted. The record is filed.');
    expect(STRINGS['end.appointed']).toBe('You did not leave. The position is filled.');
    expect(ENDING_KEYS).toEqual(['filed', 'left', 'disputed', 'appointed']);

    // every kind has a title and a closing paragraph of its own
    expect(STRINGS['end.title.disputed']).toBe('Ending C - the record stands');
    expect(STRINGS['end.title.appointed']).toBe('Ending D - the seat is filled');
    for (const kind of ENDING_KEYS) {
      expect(STRINGS[`end.title.${kind}`], `end.title.${kind}`).toBeTruthy();
      expect(STRINGS[`end.para.${kind}`], `end.para.${kind}`).toBeTruthy();
    }
  });

  it('has the four closing paragraphs, word for word, with their line breaks', () => {
    expect(STRINGS['end.para.filed']).toBe(
      'The report is on the desk.\nNobody is in to read it.\nIt will be read on Monday, by whoever is.',
    );
    expect(STRINGS['end.para.left']).toBe(
      'You are outside at 9:00 am.\nThe record is still pending.\nThe building closes again at 20:14.',
    );
    expect(STRINGS['end.para.disputed']).toBe(
      'You replied to a message with no sender.\nThe reply was received.\nIt is attached to the record.\nThe record is filed.',
    );
    expect(STRINGS['end.para.appointed']).toBe(
      'The record is signed and the desk is taken.\nYou will read Monday yourself.\nThe building did not keep you.',
    );
    // the line breaks ARE the paragraph: 3, 3, 4 and 3 lines, and the counts the
    // narrative bible quotes in §4.
    expect(STRINGS['end.para.filed'].split('\n')).toHaveLength(3);
    expect(STRINGS['end.para.left'].split('\n')).toHaveLength(3);
    expect(STRINGS['end.para.disputed'].split('\n')).toHaveLength(4);
    expect(STRINGS['end.para.appointed'].split('\n')).toHaveLength(3);
    for (const kind of ENDING_KEYS) {
      expect(STRINGS[`end.para.${kind}`], kind).not.toContain('!');
    }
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

describe('ui strings: the story block (docs/story/twists.md §7)', () => {
  /** The 26 keys of the §7 paste block, in the order the block gives them. */
  const STORY_KEYS = [
    'note.reception', 'hud.note.read', 'note.record', 'note.record.back', 'hud.record.read',
    'note.sheet', 'note.server', 'cue.terminal.tick', 'note.pad', 'note.pad.signed',
    'email.signature.from.signed', 'hud.state.absent', 'cue.rearrange.stop',
    'cue.lift.ding.elsewhere', 'hud.terminal.reply', 'hud.terminal.replied',
    'end.title.disputed', 'end.title.appointed', 'end.disputed', 'end.appointed',
    'end.para.filed', 'end.para.left', 'end.para.disputed', 'end.para.appointed',
    'title.night', 'note.record.again',
  ];

  /** The note cards: the five floor notes and the two extras (back page, night 2). */
  const NOTE_KEYS = Object.keys(STRINGS).filter((k) => k.startsWith('note.'));

  it('has all 26 keys of the paste block, and every one of them has a value', () => {
    expect(STORY_KEYS).toHaveLength(26);
    expect(new Set(STORY_KEYS).size).toBe(26);
    for (const key of STORY_KEYS) {
      expect(STRINGS[key], key).toBeTypeOf('string');
      expect(STRINGS[key].trim(), key).not.toBe('');
    }
  });

  it('reads word for word as the narrative bible wrote it', () => {
    expect(STRINGS['note.reception']).toBe(
      'OUT OF HOURS\nThis building closes at 20:14.\nAnything left inside will be\nactioned on Monday.',
    );
    expect(STRINGS['hud.note.read']).toBe('Hold E — read the notice');
    expect(STRINGS['note.record']).toBe(
      'RECORD\nCreated: Friday 20:14\nDated: Monday\nFields complete: 1 of 5\nSigned by: (blank)',
    );
    expect(STRINGS['note.record.back']).toBe(
      'RECORD (continued)\nPosition: held\nHolder: see field 5\nField 5 is a signature.',
    );
    expect(STRINGS['hud.record.read']).toBe('Hold E — turn the record over');
    expect(STRINGS['note.sheet']).toBe(
      'EXPENSE SHEET\nOvertime: 1 night, 12 h 46 m\nPrevious claims: 41\nApproved by: (blank)',
    );
    expect(STRINGS['note.server']).toBe(
      'COPY JOB 4417\nFrom: pending  To: Monday\nCopies on file: 41\nOwner: Manager\nStatus: walking',
    );
    expect(STRINGS['cue.terminal.tick']).toBe('[near] a terminal ticks, slowly');
    expect(STRINGS['note.pad']).toBe(
      'Please sign below.\nBy signing, you confirm\nthe record is complete.',
    );
    expect(STRINGS['note.pad.signed']).toBe('Signed.\nThe record has been sent.');
    expect(STRINGS['email.signature.from.signed']).toBe('You');
    expect(STRINGS['hud.state.absent']).toBe('not on this floor');
    expect(STRINGS['cue.rearrange.stop']).toBe('[far] the building settles and stops');
    expect(STRINGS['cue.lift.ding.elsewhere']).toBe('[far] a lift dings on another floor');
    expect(STRINGS['hud.terminal.reply']).toBe('Hold E — reply to the blank sender');
    expect(STRINGS['hud.terminal.replied']).toBe('Replied. The sender is you.');
    expect(STRINGS['title.night']).toBe('Night {n} - the building remembers');
    expect(STRINGS['note.record.again']).toBe(
      'RECORD\nSigned by: you\nDated: Monday\nFiled: last night',
    );
  });

  it('keeps the fifth email sender empty: a second key fills it, not an edit', () => {
    expect(STRINGS['email.signature.from']).toBe('');
    expect(STRINGS['email.signature.from.signed']).toBe('You');
  });

  it('no new string shouts: not one exclamation mark in the block', () => {
    for (const key of STORY_KEYS) expect(STRINGS[key], key).not.toContain('!');
  });

  it('every note card fits the 360 px phone: 40 characters a line, 5 lines', () => {
    // the five floor notes, the back page and the second-night record
    expect(NOTE_KEYS).toEqual(expect.arrayContaining([
      'note.reception', 'note.record', 'note.record.back', 'note.sheet', 'note.server',
      'note.pad', 'note.pad.signed', 'note.record.again',
    ]));
    for (const key of NOTE_KEYS) {
      const lines = STRINGS[key].split('\n');
      expect(lines.length, `${key} lines`).toBeLessThanOrEqual(5);
      for (const line of lines) {
        expect(line.length, `${key}: ${line}`).toBeLessThanOrEqual(40);
      }
    }
    // the longest note line is 30 characters: 30 x ~7.8 px at 13 px monospace is
    // 234 px, inside the 263 px a 295 px card leaves with 16 px of padding
    const longest = Math.max(...NOTE_KEYS.flatMap((k) => STRINGS[k].split('\n').map((l) => l.length)));
    expect(longest).toBe(30);
  });

  it('none of the 26 new strings is hardcoded in the UI or the markup', () => {
    const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const key of STORY_KEYS) {
      const text = STRINGS[key];
      // quoted in a module, or sitting between two tags in the markup
      const literal = new RegExp(`(['\"\`])${escape(text)}['\"\`]`);
      const inMarkup = new RegExp(`>${escape(text)}<`);
      expect(hudSrc, key).not.toMatch(literal);
      expect(panelSrc, key).not.toMatch(literal);
      expect(guideSrc, key).not.toMatch(literal);
      expect(html, key).not.toMatch(inMarkup);
    }
  });

  it('index.html carries the note card and the ending paragraph', () => {
    expect(html).toContain('id="note"');
    expect(html).toContain('id="ending-para"');
    // the card ships hidden and empty: its text is never written into the markup
    expect(html).toMatch(/<div id="note" class="hidden"[^>]*><\/div>/);
    // #ending-para sits between the ending line and the task label
    const ending = /<div id="ending"[\s\S]*?<\/div>\s*<\/div>/.exec(html);
    expect(ending, 'the ending card').toBeTruthy();
    const order = ['id="ending-line"', 'id="ending-para"', 'id="ending-tasks-label"']
      .map((id) => ending[0].indexOf(id));
    expect(order.every((i) => i >= 0), 'all three elements are in the ending card').toBe(true);
    expect(order[0]).toBeLessThan(order[1]);
    expect(order[1]).toBeLessThan(order[2]);
  });

  it('the note card is a card, not a dialog: it takes no focus and no input', () => {
    const tag = /<div[^>]*id="note"[^>]*>/.exec(html)[0];
    expect(tag).not.toContain('role="dialog"');
    expect(tag).not.toContain('aria-modal');
    expect(tag).not.toContain('tabindex');
    const rule = /(?:^|\n)#note \{([^}]*)\}/.exec(css)[1];
    expect(rule).toContain('pointer-events: none');
    expect(rule).not.toContain('cursor: pointer');
  });
});

describe('ui strings: the note card is styled like the email body', () => {
  const rule = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
    expect(m, `a rule for ${selector}`).toBeTruthy();
    return m[1];
  };

  it('is 13 px, line-height 1.6, pre-wrap, min(560px, 82vw) - the email body', () => {
    const note = rule('#note');
    expect(note).toContain('font-size: 13px');
    expect(note).toContain('line-height: 1.6');
    expect(note).toContain('white-space: pre-wrap');
    expect(note).toContain('width: min(560px, 82vw)');
    // the same typography as the email body, stated side by side
    const body = rule('#email-panel .email-body');
    for (const decl of ['font-size: 13px', 'line-height: 1.6', 'white-space: pre-wrap']) {
      expect(body, `email body ${decl}`).toContain(decl);
      expect(note, `note card ${decl}`).toContain(decl);
    }
  });

  it('ships hidden, and an empty note is no card at all', () => {
    expect(rule('#note.hidden')).toContain('display: none');
    expect(css).toMatch(/#note:empty \{[^}]*display: none/);
  });

  it('fits a 360 px phone: 295 px wide, the 30-character line inside it', () => {
    // 82vw of 360 px
    const width = Math.min(560, 0.82 * 360);
    expect(width).toBeCloseTo(295.2, 1);
    // padding either side, read from the small-screen rule the phone gets
    const media = /@media \(max-width: 820px\)[^{]*\{([\s\S]*?)\n\}/.exec(css);
    expect(media, 'the small-screen block').toBeTruthy();
    const small = /#note \{([^}]*)\}/.exec(media[1]);
    expect(small, 'the note card in the small-screen block').toBeTruthy();
    const pad = /padding: (\d+)px (\d+)px/.exec(small[1]);
    expect(pad, 'the note card padding on a phone').toBeTruthy();
    const content = width - 2 * Number(pad[2]) - 2 /* the 1 px borders */ - 3 /* the amber edge */;
    // 13 px monospace: one character is ~7.8 px
    expect(content / 7.8).toBeGreaterThanOrEqual(30);
    // and the card keeps its 13 px on the phone: the text is the thing being read
    expect(small[1]).not.toContain('font-size');
  });

  it('holds 4.5:1 on the HUD plate over the brightest frame', () => {
    const srgb = (c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const luminance = ([r, g, b]) => 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
    const ratio = (a, b) => {
      const la = luminance(a);
      const lb = luminance(b);
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    };
    const hex = (h) => {
      const s = h.replace('#', '');
      return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
    };
    const over = (layer, background) => [
      layer.alpha * layer.rgb[0] + (1 - layer.alpha) * background[0],
      layer.alpha * layer.rgb[1] + (1 - layer.alpha) * background[1],
      layer.alpha * layer.rgb[2] + (1 - layer.alpha) * background[2],
    ];
    const rgbaOf = (body) => {
      const m = /rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/.exec(body);
      expect(m, `an rgba() background in: ${body}`).toBeTruthy();
      return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: Number(m[4]) };
    };
    const colourOf = (body) => hex(/color:\s*(#[0-9a-fA-F]{3,6})/.exec(body)[1]);

    const note = rule('#note');
    // the plate over the brightest pixel of a lit ceiling, the audit's own number
    const noteBehind = over(rgbaOf(note), hex('#f0eadf'));
    const noteInk = ratio(colourOf(note), noteBehind);
    expect(noteInk).toBeGreaterThanOrEqual(4.5);

    // the closing paragraph, on the ending card over the ending backdrop
    const para = rule('#ending .ending-para');
    const card = rule('#ending .ending-card');
    const backdrop = rule('#ending');
    const paraBehind = over(
      rgbaOf(card),
      over(rgbaOf(backdrop), hex('#f0eadf')),
    );
    const paraInk = ratio(colourOf(para), paraBehind);
    expect(paraInk).toBeGreaterThanOrEqual(4.5);
    expect(para).toContain('white-space: pre-wrap');
    expect(para).toContain('font-size: 13px');
    expect(para).toContain('line-height: 1.6');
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
    // A hardcoded string is the text sitting in quotes in a module, or between
    // two tags in the markup - the same shape the story block's own check uses
    // above. A bare word is not enough: Q20's record labels ('Caught', 'Ending')
    // and one of its causes ('the lift') are ordinary words that also appear in
    // the HUD's ids and its comments, and the record reads them from the table
    // like every other string.
    const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const [key, text] of owned) {
      if (key === 'end.task.filed' || key === 'end.task.missed') continue; // template shapes
      const literal = new RegExp(`(['"\`])${escape(text)}['"\`]`);
      const inMarkup = new RegExp(`>${escape(text)}<`);
      expect(hudSrc, key).not.toMatch(literal);
      expect(panelSrc, key).not.toMatch(literal);
      expect(guideSrc, key).not.toMatch(literal);
      expect(html, key).not.toMatch(inMarkup);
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

  it('shows the note card with showNote() and takes it down with hideNote()', () => {
    const hud = new Hud();
    const note = dom.byId('note');
    expect(note.classList.contains('hidden')).toBe(true);
    expect(hud.noteVisible).toBe(false);

    // the finished text, the way Game hands it over
    expect(hud.showNote(STRINGS['note.reception'])).toBe(true);
    expect(note.classList.contains('hidden')).toBe(false);
    expect(note.textContent).toBe(STRINGS['note.reception']);
    expect(hud.noteVisible).toBe(true);

    // a key from the string table, the way subtitle() takes a cue
    expect(hud.showNote('note.record')).toBe(true);
    expect(note.textContent).toBe(STRINGS['note.record']);
    // the line breaks are the card's layout, so they survive as they are
    expect(note.textContent.split('\n')).toHaveLength(5);

    expect(hud.hideNote()).toBe(false);
    expect(note.classList.contains('hidden')).toBe(true);
    expect(note.textContent).toBe('');
    expect(hud.noteVisible).toBe(false);

    // nothing to show, no card: an empty note is not a plate
    expect(hud.showNote('')).toBe(false);
    expect(hud.showNote('   ')).toBe(false);
    expect(hud.showNote(undefined)).toBe(false);
    expect(hud.noteVisible).toBe(false);
  });

  it('shows every note card the story has, key by key', () => {
    const hud = new Hud();
    for (const key of ['note.reception', 'note.record', 'note.record.back', 'note.sheet',
      'note.server', 'note.pad', 'note.pad.signed', 'note.record.again']) {
      expect(hud.showNote(key), key).toBe(true);
      expect(dom.byId('note').textContent, key).toBe(STRINGS[key]);
      expect(hud.noteVisible, key).toBe(true);
    }
    hud.hideNote();
    expect(hud.noteVisible).toBe(false);
  });

  it('the note card pauses nothing: not the game, the clock or the Manager', () => {
    const hud = new Hud();
    const calls = [];
    hud.onPause = () => calls.push('pause');
    hud.onResume = () => calls.push('resume');

    hud.showNote('note.server');
    expect(hud.noteVisible).toBe(true);
    expect(calls).toEqual([]);           // no onPause, no onResume
    expect(hud.paused).toBe(false);      // the pause screen is not up
    expect(hud.subtitleTimer).toBe(null); // no timer of its own

    // and the method itself never reaches the pause path, the clock or a timer
    const body = /showNote\(text\) \{([\s\S]*?)\n  \}/.exec(hudSrc);
    expect(body, 'showNote() is in Hud.js').toBeTruthy();
    for (const forbidden of ['onPause', 'onResume', 'showPause', 'setTimeout', 'focus']) {
      expect(body[1], forbidden).not.toContain(forbidden);
    }
    // it touches the card and nothing else
    expect(body[1]).toContain('this.noteEl.textContent');
    expect(body[1]).toContain('classList.remove');
  });

  it('shows Ending C (disputed) with its own title, line and closing paragraph', () => {
    const hud = new Hud();
    hud.showEnding('disputed', { filedTasks: TASK_KEYS, timeMinutes: 166 });
    expect(dom.byId('ending').classList.contains('hidden')).toBe(false);
    expect(dom.byId('ending').dataset.ending).toBe('disputed');
    expect(dom.byId('ending-title').textContent).toBe('Ending C - the record stands');
    expect(dom.byId('ending-line').textContent).toBe('The objection is noted. The record is filed.');
    expect(dom.byId('ending-para').textContent).toBe(STRINGS['end.para.disputed']);
    expect(dom.byId('ending-para').textContent.split('\n')).toHaveLength(4);
    expect(dom.byId('ending-time').textContent).toBe('Time taken: 2 h 46 m');
    expect(dom.byId('ending-restart').textContent).toBe('Start a new night');
    expect(dom.byId('ending-tasks').children.every((li) => li.className.includes('is-filed'))).toBe(true);
  });

  it('shows Ending D (appointed) with its own title, line and closing paragraph', () => {
    const hud = new Hud();
    hud.showEnding('appointed', { filedTasks: TASK_KEYS, timeMinutes: 166 });
    expect(dom.byId('ending').dataset.ending).toBe('appointed');
    expect(dom.byId('ending-title').textContent).toBe('Ending D - the seat is filled');
    expect(dom.byId('ending-line').textContent).toBe('You did not leave. The position is filled.');
    expect(dom.byId('ending-para').textContent).toBe(STRINGS['end.para.appointed']);
    expect(dom.byId('ending-para').textContent.split('\n')).toHaveLength(3);
  });

  it('fills #ending-para for all four kinds and keeps the two shipped lines verbatim', () => {
    const hud = new Hud();
    for (const kind of ENDING_KEYS) {
      hud.showEnding(kind, { filedTasks: TASK_KEYS, timeMinutes: 60 });
      expect(dom.byId('ending').dataset.ending, kind).toBe(kind);
      expect(dom.byId('ending-title').textContent, kind).toBe(STRINGS[`end.title.${kind}`]);
      expect(dom.byId('ending-line').textContent, kind).toBe(STRINGS[`end.${kind}`]);
      expect(dom.byId('ending-para').textContent, kind).toBe(STRINGS[`end.para.${kind}`]);
      expect(dom.byId('ending-para').textContent.trim(), kind).not.toBe('');
    }
    // Ending A and Ending B, word for word, still what they always were
    hud.showEnding('filed');
    expect(dom.byId('ending-line').textContent).toBe('The report is filed. Nobody is in yet.');
    expect(dom.byId('ending-para').textContent).toBe(STRINGS['end.para.filed']);
    hud.showEnding('left');
    expect(dom.byId('ending-line').textContent).toBe('You can leave. It will still be due on Monday.');
    expect(dom.byId('ending-para').textContent).toBe(STRINGS['end.para.left']);
    // an unknown kind is Ending A, paragraph and all
    hud.showEnding('nonsense');
    expect(dom.byId('ending').dataset.ending).toBe('filed');
    expect(dom.byId('ending-para').textContent).toBe(STRINGS['end.para.filed']);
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
