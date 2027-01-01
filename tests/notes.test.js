import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG } from '../src/config.js';
import {
  createNoteSystem,
  doneFloors,
  NOTE_KEYS,
  NOTE_RECORD_BACK,
  NOTE_RECORD_AGAIN,
  NOTE_PAD_SIGNED,
  NOTE_PROMPTS,
  NOTE_FLOORS,
} from '../src/systems/Notes.js';
import { TASK_STATE } from '../src/systems/TaskSystem.js';
import { Interact } from '../src/player/Interact.js';
import * as THREE from 'three';

const root = (p) => new URL(`../${p}`, import.meta.url).pathname;

/**
 * The note text as docs/story/twists.md section 7 writes it. The strings live
 * in src/ui/strings.js, which is the UI engineer's half of this merge; the
 * mechanics are proved against the bible's own copy so they do not depend on
 * that merge having landed.
 */
const TEXT = {
  'note.reception': 'OUT OF HOURS\nThis building closes at 20:14.\nAnything left inside will be\nactioned on Monday.',
  'note.record': 'RECORD\nCreated: Friday 20:14\nDated: Monday\nFields complete: 1 of 5\nSigned by: (blank)',
  'note.record.back': 'RECORD (continued)\nPosition: held\nHolder: see field 5\nField 5 is a signature.',
  'note.sheet': 'EXPENSE SHEET\nOvertime: 1 night, 12 h 46 m\nPrevious claims: 41\nApproved by: (blank)',
  'note.server': 'COPY JOB 4417\nFrom: pending  To: Monday\nCopies on file: 41\nOwner: Manager\nStatus: walking',
  'note.pad': 'Please sign below.\nBy signing, you confirm\nthe record is complete.',
  'note.pad.signed': 'Signed.\nThe record has been sent.',
  'note.record.again': 'RECORD\nSigned by: you\nDated: Monday\nFiled: last night',
};

const ALL_DONE = new Set([1, 2, 3, 4, 5]);

/** A note system reading the bible's text, with its own flags object. */
function makeNotes(options = {}) {
  const flags = {};
  const notes = createNoteSystem({ strings: TEXT, flags, ...options });
  return { notes, flags };
}

/** Read every note in floor order, as a careful player would. */
function readAll(notes, done = ALL_DONE) {
  const out = [];
  for (const floor of NOTE_FLOORS) {
    let note = notes.read(floor, done);
    while (note) {
      out.push(note);
      note = notes.read(floor, done);
    }
  }
  return out;
}

describe('the five notes — the keys and the prompts', () => {
  it('is one note per floor, on the keys twists.md section 7 names', () => {
    expect(NOTE_KEYS).toEqual({
      1: 'note.reception',
      2: 'note.record',
      3: 'note.sheet',
      4: 'note.server',
      5: 'note.pad',
    });
    expect(NOTE_FLOORS).toEqual([1, 2, 3, 4, 5]);
    expect(NOTE_RECORD_BACK).toBe('note.record.back');
    expect(NOTE_PAD_SIGNED).toBe('note.pad.signed');
    expect(NOTE_RECORD_AGAIN).toBe('note.record.again');
  });

  it('prompts the notice, the record and the other three with the two prompt keys', () => {
    const { notes } = makeNotes();
    expect(notes.promptFor(1)).toBe('hud.note.read');
    expect(notes.promptFor(2)).toBe('hud.record.read');
    for (const floor of [3, 4, 5]) expect(notes.promptFor(floor)).toBe('hud.note.read');
    expect(NOTE_PROMPTS[1]).toBe('hud.note.read');
  });

  it('holds for the 0.6 s the config names', () => {
    expect(CONFIG.notes.holdSeconds).toBe(0.6);
    expect(CONFIG.notes.id).toBe('note');
  });
});

describe('the five notes — once each, in floor order, after the work', () => {
  it('offers nothing until that floor\'s task is done', () => {
    const { notes } = makeNotes();
    expect(notes.available(1, new Set())).toBe(false);
    expect(notes.read(1, new Set())).toBeNull();
    expect(notes.available(1, new Set([1]))).toBe(true);
  });

  it('cannot be opened out of order by a player who wanders', () => {
    const { notes } = makeNotes();
    // Every task done, but the notice on floor 1 has not been read.
    expect(notes.available(2, ALL_DONE)).toBe(false);
    expect(notes.available(3, ALL_DONE)).toBe(false);
    expect(notes.available(5, ALL_DONE)).toBe(false);
    expect(notes.read(2, ALL_DONE)).toBeNull();
    // Read the notice, and floor 2 opens.
    expect(notes.read(1, ALL_DONE).key).toBe('note.reception');
    expect(notes.available(2, ALL_DONE)).toBe(true);
    expect(notes.available(3, ALL_DONE)).toBe(false);
  });

  it('opens each note once and never again', () => {
    const { notes } = makeNotes();
    expect(notes.read(1, ALL_DONE).key).toBe('note.reception');
    expect(notes.read(1, ALL_DONE)).toBeNull();
    expect(notes.available(1, ALL_DONE)).toBe(false);
  });

  it('opens all five in floor order and hands back the text to show', () => {
    const { notes } = makeNotes();
    const read = readAll(notes);
    expect(read.map((n) => n.key)).toEqual([
      'note.reception',
      'note.record',
      'note.record.back',
      'note.sheet',
      'note.server',
      'note.pad',
    ]);
    expect(read.map((n) => n.floor)).toEqual([1, 2, 2, 3, 4, 5]);
    for (const note of read) expect(note.text).toBe(TEXT[note.key]);
    expect(notes.opened).toEqual([1, 2, 3, 4, 5]);
  });

  it('reads the record, then turns it over to the back page', () => {
    const { notes } = makeNotes();
    notes.read(1, ALL_DONE);
    const front = notes.read(2, ALL_DONE);
    expect(front.key).toBe('note.record');
    expect(front.last).toBe(false);
    expect(notes.available(2, ALL_DONE)).toBe(true);
    const back = notes.read(2, ALL_DONE);
    expect(back.key).toBe('note.record.back');
    expect(back.last).toBe(true);
    expect(notes.read(2, ALL_DONE)).toBeNull();
  });

  it('offers the pad on floor 5 on approach, before the signature it asks for', () => {
    const { notes } = makeNotes();
    notes.read(1, ALL_DONE);
    notes.read(2, ALL_DONE);
    notes.read(2, ALL_DONE);
    notes.read(3, ALL_DONE);
    notes.read(4, ALL_DONE);
    // Floor 5's task is not done: the pad is the task object, not a reward.
    expect(notes.available(5, new Set([1, 2, 3, 4]))).toBe(true);
    expect(notes.read(5, new Set([1, 2, 3, 4])).key).toBe('note.pad');
  });

  it('says nothing on a floor that has no note', () => {
    const { notes } = makeNotes();
    expect(notes.available(0, ALL_DONE)).toBe(false);
    expect(notes.available(6, ALL_DONE)).toBe(false);
    expect(notes.read(9, ALL_DONE)).toBeNull();
  });
});

describe('the five notes — the two flags they set', () => {
  it('sets seenNotice on the notice and readRecord on the back page only', () => {
    const { notes, flags } = makeNotes();
    expect(flags.seenNotice).toBeUndefined();
    notes.read(1, ALL_DONE);
    expect(flags.seenNotice).toBe(true);
    expect(flags.readRecord).toBeUndefined();
    // The record's front page is not the back page.
    notes.read(2, ALL_DONE);
    expect(flags.readRecord).toBeUndefined();
    notes.read(2, ALL_DONE);
    expect(flags.readRecord).toBe(true);
  });

  it('never sets readRecord from any other note', () => {
    const { notes, flags } = makeNotes();
    notes.read(1, ALL_DONE);
    notes.read(2, ALL_DONE); // the front page
    for (const floor of [3, 4, 5]) {
      notes.read(floor, ALL_DONE);
      while (notes.read(floor, ALL_DONE)) { /* drain, if anything is left */ }
    }
    expect(flags.readRecord).toBeUndefined();
    expect(flags.seenNotice).toBe(true);
  });

  it('sets readRecord in one place: the note system, on the back page key', () => {
    const gameSrc = readFileSync(root('src/core/Game.js'), 'utf8');
    expect(gameSrc).not.toMatch(/readRecord\s*=/);
    expect(gameSrc).not.toMatch(/seenNotice\s*=/);
    const notesSrc = readFileSync(root('src/systems/Notes.js'), 'utf8');
    expect(notesSrc.match(/readRecord = true/g) || []).toHaveLength(1);
    expect(notesSrc.match(/seenNotice = true/g) || []).toHaveLength(1);
  });

  it('sets replied in one place: the terminal, never a note', () => {
    const { notes, flags } = makeNotes();
    readAll(notes);
    expect(flags.replied).toBeUndefined();
    const gameSrc = readFileSync(root('src/core/Game.js'), 'utf8');
    expect(gameSrc.match(/flags\.replied = true/g) || []).toHaveLength(1);
    expect(gameSrc).toContain("if (result.event === 'replied') this.sendReply();");
  });
});

describe('the five notes — the pad and the signature', () => {
  it('gives note.pad.signed once, on the completion of the signature', () => {
    const { notes } = makeNotes();
    const first = notes.signedPad();
    expect(first.key).toBe('note.pad.signed');
    expect(first.text).toBe(TEXT['note.pad.signed']);
    expect(notes.signedPad()).toBeNull();
  });
});

describe('doneFloors — which floor\'s task is done', () => {
  it('counts every filed floor and the floor the job was just worked on', () => {
    expect([...doneFloors(0, TASK_STATE.ANNOUNCED)]).toEqual([]);
    expect([...doneFloors(0, TASK_STATE.IN_PROGRESS)]).toEqual([]);
    expect([...doneFloors(0, TASK_STATE.COMPLETE)]).toEqual([1]);
    expect([...doneFloors(0, TASK_STATE.FILED)]).toEqual([1]);
    expect([...doneFloors(1, TASK_STATE.ANNOUNCED)]).toEqual([1]);
    expect([...doneFloors(1, TASK_STATE.COMPLETE)]).toEqual([1, 2]);
    expect([...doneFloors(4, TASK_STATE.FILED)]).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('the five notes — the text is the bible\'s and lives in the string table', () => {
  it('keeps every note line to 40 characters and 5 lines or fewer', () => {
    for (const [key, text] of Object.entries(TEXT)) {
      const lines = text.split('\n');
      expect(lines.length, key).toBeLessThanOrEqual(5);
      for (const line of lines) expect(line.length, `${key}: ${line}`).toBeLessThanOrEqual(40);
    }
  });

  it('writes no note text into a UI component', () => {
    // src/ui/strings.js is the string table, which is where the text belongs;
    // every other file under src/ui/ must carry a key, never the words.
    const dir = root('src/ui');
    const files = readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile() && f !== 'strings.js');
    expect(files.length).toBeGreaterThan(3);
    for (const file of files) {
      const src = readFileSync(join(dir, file), 'utf8');
      for (const [key, text] of Object.entries(TEXT)) {
        for (const line of text.split('\n')) {
          if (line.length < 12) continue; // too short to be evidence of anything
          expect(src.includes(line), `${file} carries ${key}`).toBe(false);
        }
      }
    }
  });

  it('shows a note through hud.showNote, guarded so a Hud without one still runs', () => {
    const gameSrc = readFileSync(root('src/core/Game.js'), 'utf8');
    expect(gameSrc).toContain("typeof this.hud.showNote !== 'function'");
    expect(gameSrc).toContain('this.hud.showNote(text)');
    expect(gameSrc).toContain("typeof this.hud.hideNote === 'function'");
    // The keys are read from the table, never written into Game.
    expect(gameSrc).not.toContain('OUT OF HOURS');
    expect(gameSrc).not.toContain('RECORD');
  });

  it('is added last, so it wins a tie with the task object it stands on', () => {
    // Game builds the floor's list as [task object, lift button, note], and
    // Interact.nearest() keeps the last item at the best distance. The pad on
    // floor 5 is therefore read on approach, before the signature - and once
    // the note is spent the item is dropped and the task object is the target.
    const items = [
      { id: 'signature', x: 39, z: 5, holdSeconds: 3 },
      { id: CONFIG.lift.buttonId, x: 23, z: 14, holdSeconds: 0.15 },
      { id: CONFIG.notes.id, x: 39, z: 5, holdSeconds: 0.6 },
    ];
    const interact = new Interact(new THREE.Scene(), items, { emit() {} });
    expect(interact.nearest({ x: 39, z: 5 }).id).toBe(CONFIG.notes.id);
    // Without the note item, the same spot is the task object.
    const alone = new Interact(new THREE.Scene(), items.slice(0, 1), { emit() {} });
    expect(alone.nearest({ x: 39, z: 5 }).id).toBe('signature');
    // The note is added at the end of the list, and the note's own hold is 0.6 s.
    expect(CONFIG.notes.holdSeconds).toBe(0.6);
    const gameSrc = readFileSync(root('src/core/Game.js'), 'utf8');
    expect(gameSrc).toContain('items.push(want)');
  });
});
