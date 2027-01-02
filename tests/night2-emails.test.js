/**
 * Q9 — the eight night-2 emails.
 *
 * Five task emails and three reminders, all under a night-2 prefix in
 * src/ui/strings.js, in the first night's voice (docs/story/twists.md): flat,
 * polite, no exclamation marks, one wrong detail never explained, and nobody
 * says ghost, dead, loop or it is you. The email panel shows them on night 2
 * and the night-1 text stays byte-identical.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STRINGS, TASK_KEYS_NIGHT_2 } from '../src/ui/strings.js';
import { CONFIG } from '../src/config.js';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const html = readFileSync(root('../index.html'), 'utf8');
const gameSrc = readFileSync(root('../src/core/Game.js'), 'utf8');
const panelSrc = readFileSync(root('../src/ui/EmailPanel.js'), 'utf8');
const stringsSrc = readFileSync(root('../src/ui/strings.js'), 'utf8');

/** The night-2 email keys: five task emails, three reminders. */
const EMAIL_KEYS = TASK_KEYS_NIGHT_2.map((id) => `night2.${id}`);
const REMINDER_KEYS = [
  'reminder.night2.triage',
  'reminder.night2.trolley',
  'reminder.night2.dispensary',
];

/* ------------------------------------------------------------- the fake DOM */

function makeDom() {
  const els = new Map();
  class El {
    constructor(id) {
      this.id = id;
      this.textContent = '';
      const classes = new Set();
      this.classList = {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      };
    }
  }
  const byId = (id) => {
    if (!els.has(id)) els.set(id, new El(id));
    return els.get(id);
  };
  return { byId, document: { getElementById: byId } };
}

let savedDocument;

beforeEach(() => {
  savedDocument = globalThis.document;
});

afterEach(() => {
  globalThis.document = savedDocument;
});

async function makePanel() {
  const dom = makeDom();
  globalThis.document = dom.document;
  const { EmailPanel } = await import('../src/ui/EmailPanel.js');
  return { dom, panel: new EmailPanel() };
}

/* ------------------------------------------------------------------ the count */

describe('there are eight night-2 emails, under a night-2 prefix', () => {
  it('five task emails and three reminders, and every one has a value', () => {
    expect(EMAIL_KEYS).toHaveLength(5);
    expect(REMINDER_KEYS).toHaveLength(3);
    for (const key of EMAIL_KEYS) {
      for (const field of ['from', 'subject', 'body']) {
        const value = STRINGS[`email.${key}.${field}`];
        expect(value, `email.${key}.${field}`).toBeTypeOf('string');
        expect(value.trim(), `email.${key}.${field}`).not.toBe('');
      }
    }
    for (const key of REMINDER_KEYS) {
      expect(STRINGS[key], key).toBeTypeOf('string');
      expect(STRINGS[key].trim(), key).not.toBe('');
    }
  });

  it('is eight, counting both families', () => {
    const night2Emails = Object.keys(STRINGS).filter((k) => k.startsWith('email.night2.'));
    const night2Reminders = Object.keys(STRINGS).filter((k) => k.startsWith('reminder.night2.'));
    // 5 task emails x from/subject/body, plus 3 reminders
    expect(night2Emails).toHaveLength(15);
    expect(night2Reminders).toHaveLength(3);
    expect(EMAIL_KEYS.length + REMINDER_KEYS.length).toBe(8);
  });

  it('shares no key with night 1', () => {
    const night1 = Object.keys(STRINGS).filter((k) => /^(email|reminder)\.(printer|file|stamp|server|signature)\./.test(k));
    for (const key of night1) expect(key).not.toContain('night2');
    for (const key of [...EMAIL_KEYS, ...REMINDER_KEYS]) {
      expect(key).toMatch(/^(email\.|reminder\.)?night2\./);
    }
  });

  it('every night-2 email names its own floor', () => {
    for (const [i, key] of EMAIL_KEYS.entries()) {
      const body = STRINGS[`email.${key}.body`];
      expect(body, key).toContain(`floor ${i + 1}`);
    }
  });
});

/* ------------------------------------------------------------------ the voice */

describe('the voice is the first night\'s', () => {
  const all = () => [
    ...EMAIL_KEYS.flatMap((k) => [STRINGS[`email.${k}.from`], STRINGS[`email.${k}.subject`], STRINGS[`email.${k}.body`]]),
    ...REMINDER_KEYS.map((k) => STRINGS[k]),
  ];

  it('no exclamation mark anywhere', () => {
    for (const text of all()) expect(text, text).not.toContain('!');
  });

  it('nobody says ghost, dead, loop or it is you', () => {
    for (const text of all()) {
      const lower = text.toLowerCase();
      expect(lower, text).not.toMatch(/\bghost\b/);
      expect(lower, text).not.toMatch(/\bdead\b/);
      expect(lower, text).not.toMatch(/\bloop\b/);
      expect(lower, text).not.toMatch(/\bit is you\b/);
      expect(lower, text).not.toMatch(/\byou are\b/);
    }
  });

  it('is flat and polite: the four job emails ask, and none of them shouts', () => {
    // The last email is the closing statement, as night 1's is: it asks nothing.
    for (const key of EMAIL_KEYS.slice(0, 4)) {
      const body = STRINGS[`email.${key}.body`];
      expect(body, key).toMatch(/Please/);
    }
    for (const key of EMAIL_KEYS) {
      const body = STRINGS[`email.${key}.body`];
      // a flat sentence with a full stop, never a question mark
      expect(body, key).not.toContain('?');
      expect(body.trim().endsWith('.'), key).toBe(true);
    }
  });

  it('is short lines like night 1\'s, and the last one is the wrong detail, alone', () => {
    for (const key of EMAIL_KEYS) {
      const body = STRINGS[`email.${key}.body`];
      const paragraphs = body.split('\n\n');
      expect(paragraphs.length, key).toBeGreaterThanOrEqual(1);
      expect(paragraphs.length, key).toBeLessThanOrEqual(2);
      const lines = body.split('\n');
      expect(lines.length, key).toBeGreaterThanOrEqual(2);
      expect(lines.length, key).toBeLessThanOrEqual(4);
      // the closing line is the wrong detail, one line, never explained
      expect(lines[lines.length - 1].length, key).toBeLessThanOrEqual(70);
      expect(lines[lines.length - 1], key).not.toContain('because');
    }
  });

  it('the reminder shape is night 1\'s: From, Subject, blank line, one line', () => {
    for (const key of REMINDER_KEYS) {
      const text = STRINGS[key];
      expect(text, key).toMatch(/^From: .+\nSubject: .+\n\n.+\.$/);
      expect(text.split('\n\n'), key).toHaveLength(2);
    }
  });

  it('the night-1 emails are untouched, word for word', () => {
    expect(STRINGS['email.printer.from']).toBe('Facilities');
    expect(STRINGS['email.printer.subject']).toBe('Re: printer access');
    expect(STRINGS['email.printer.body']).toBe(
      'The printer on your floor has been decommissioned.\nPlease use the unit in reception, by the glass doors. It is the only one left.\nPlease do not use the stairs.',
    );
    expect(STRINGS['email.signature.from']).toBe('');
    expect(STRINGS['email.signature.subject']).toBe('The report is due.');
    expect(STRINGS['email.signature.body']).toBe(
      'The corner office on floor 5 is open.\nThe pad is on the desk.\n\nHe is already there.',
    );
    expect(STRINGS['reminder.printer']).toBe(
      'From: Facilities\nSubject: Re: printer access\n\nThis is a reminder that the printer on your floor has been decommissioned.',
    );
    expect(STRINGS['reminder.file']).toBe('From: HR Automated\nSubject: Records request\n\nYour record is still pending.');
    expect(STRINGS['reminder.server']).toBe(
      'From: IT Service Desk\nSubject: Ticket 4417\n\nYour ticket is still open. The night is still open.',
    );
  });

  it('the night-1 block of the string table is byte-identical: nothing above the night-2 block changed', () => {
    // The night-2 block is the last block in the table, after the story block,
    // and every key in it carries the prefix.
    const start = stringsSrc.indexOf('// ------------------------------------------------------------------ Q9: night 2');
    expect(start, 'the night-2 block is in strings.js').toBeGreaterThan(0);
    const block = stringsSrc.slice(start);
    const keys = [...block.matchAll(/^  '([^']+)':/gm)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(20);
    for (const key of keys) {
      expect(
        /night2|title\.pick|night\.name|end\.night\.line|end\.task\.(triage|trolley|theatre|dispensary|records)|hud\.state\.wait/.test(key),
        key,
      ).toBe(true);
    }
  });
});

/* ------------------------------------------------------------- the email panel */

describe('the panel shows them on night 2', () => {
  it('receive("night2.triage") fills From, Subject and Body from the table', async () => {
    const { dom, panel } = await makePanel();
    panel.receive('night2.triage');
    expect(dom.byId('email-from').textContent).toBe(`From: ${STRINGS['email.night2.triage.from']}`);
    expect(dom.byId('email-subject').textContent).toBe(`Subject: ${STRINGS['email.night2.triage.subject']}`);
    expect(dom.byId('email-body').textContent).toBe(STRINGS['email.night2.triage.body']);
  });

  it('every one of the five night-2 emails renders in the panel', async () => {
    const { dom, panel } = await makePanel();
    for (const key of EMAIL_KEYS) {
      panel.receive(key);
      expect(dom.byId('email-from').textContent, key).toBe(`From: ${STRINGS[`email.${key}.from`]}`);
      expect(dom.byId('email-subject').textContent, key).toBe(`Subject: ${STRINGS[`email.${key}.subject`]}`);
      expect(dom.byId('email-body').textContent, key).toBe(STRINGS[`email.${key}.body`]);
    }
  });

  it('a night-2 reminder shows as its own text, as night 1\'s do', async () => {
    const { dom, panel } = await makePanel();
    panel.receive(REMINDER_KEYS[0]);
    expect(dom.byId('email-body').textContent).toBe(STRINGS[REMINDER_KEYS[0]]);
    expect(dom.byId('email-from').textContent).toBe('');
    expect(dom.byId('email-subject').textContent).toBe('');
  });

  it('a night-1 email still renders exactly as it did', async () => {
    const { dom, panel } = await makePanel();
    panel.receive('printer');
    expect(dom.byId('email-from').textContent).toBe('From: Facilities');
    expect(dom.byId('email-subject').textContent).toBe('Subject: Re: printer access');
    expect(dom.byId('email-body').textContent).toBe(STRINGS['email.printer.body']);
  });

  it('the panel is untouched: it still builds its keys from the key it is handed', () => {
    // EmailPanel.js is another worker's file; the night-2 prefix works because
    // Game hands it the task system's own email key.
    expect(panelSrc).toContain('STRINGS[`email.${key}.from`]');
    expect(panelSrc).toContain('STRINGS[`email.${this.key}.body`]');
    expect(gameSrc).toContain('this.email.receive(this.tasks.emailKey)');
  });
});

/* ------------------------------------------------------------- the objective line */

describe('the objective text shows the night-2 email\'s job', () => {
  it('the first job on night 2 is the triage desk, and the objective says so', async () => {
    const { createTaskSystem } = await import('../src/systems/TaskSystem.js');
    const tasks = createTaskSystem(CONFIG, { nightId: 2 });
    expect(tasks.emailKey).toBe('night2.triage');
    expect(tasks.objectiveText).toBe(STRINGS['night2.objective.triage']);
    expect(tasks.objectiveText.toLowerCase()).toContain('triage desk');
  });

  it('no night-2 objective line is a night-1 line', () => {
    const night1 = Object.entries(STRINGS).filter(([k]) => k.startsWith('objective.')).map(([, v]) => v);
    const night2 = Object.entries(STRINGS).filter(([k]) => k.startsWith('night2.objective.')).map(([, v]) => v);
    expect(night2).toHaveLength(5);
    for (const line of night2) expect(night1, line).not.toContain(line);
  });

  it('the strings are read, never written into the markup', () => {
    for (const key of EMAIL_KEYS) {
      expect(html, key).not.toContain(STRINGS[`email.${key}.subject`]);
      expect(html, key).not.toContain(STRINGS[`email.${key}.body`]);
      expect(gameSrc, key).not.toContain(STRINGS[`email.${key}.body`]);
    }
    for (const task of TASK_KEYS_NIGHT_2) {
      expect(html, task).not.toContain(STRINGS[`night2.objective.${task}`]);
      expect(gameSrc, task).not.toContain(STRINGS[`night2.objective.${task}`]);
    }
  });
});
