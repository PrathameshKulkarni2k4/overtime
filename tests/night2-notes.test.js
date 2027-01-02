import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../src/config.js';
import { STRINGS } from '../src/ui/strings.js';
import {
  createNoteSystem,
  NOTE_KEYS,
  NOTE_KEYS_NIGHT_2,
  NOTE_RECORD_BACK,
  NOTE_RECORD_AGAIN,
  NOTE_RECORD_BACK_NIGHT_2,
  NOTE_RECORD_AGAIN_NIGHT_2,
  NOTE_FLOORS,
} from '../src/systems/Notes.js';
import { Game } from '../src/core/Game.js';
import { NIGHT_2_FLOORS } from '../src/world/layouts/night2/index.js';

/**
 * R2 — the Annexe's own notes.
 *
 * The five story notes were night 1's text (the HR record, the expense sheet,
 * the copy job) on the hospital's floors. Night 2 now reads the Annexe's own
 * five: one per floor, the same five beats and the same reveals, told from the
 * hospital's side. Night 1's five are untouched, byte for byte.
 */

const root = (p) => new URL(`../${p}`, import.meta.url).pathname;
const ALL_DONE = new Set([1, 2, 3, 4, 5]);

/** The night-1 text, as docs/story/twists.md section 7 writes it. */
const NIGHT_1_TEXT = {
  'note.reception': 'OUT OF HOURS\nThis building closes at 20:14.\nAnything left inside will be\nactioned on Monday.',
  'note.record': 'RECORD\nCreated: Friday 20:14\nDated: Monday\nFields complete: 1 of 5\nSigned by: (blank)',
  'note.record.back': 'RECORD (continued)\nPosition: held\nHolder: see field 5\nField 5 is a signature.',
  'note.sheet': 'EXPENSE SHEET\nOvertime: 1 night, 12 h 46 m\nPrevious claims: 41\nApproved by: (blank)',
  'note.server': 'COPY JOB 4417\nFrom: pending  To: Monday\nCopies on file: 41\nOwner: Manager\nStatus: walking',
  'note.pad': 'Please sign below.\nBy signing, you confirm\nthe record is complete.',
  'note.pad.signed': 'Signed.\nThe record has been sent.',
  'note.record.again': 'RECORD\nSigned by: you\nDated: Monday\nFiled: last night',
};

/** Every night-2 note key, in the order the five floors hand them out. */
const NIGHT_2_KEYS = [
  'note.night2.triage',
  'note.night2.trolley',
  'note.night2.trolley.back',
  'note.night2.theatre',
  'note.night2.dispensary',
  'note.night2.records',
];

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

describe('R2: the Annexe has its own five notes', () => {
  it('names one key per floor, all new, and leaves NOTE_KEYS the office\'s five', () => {
    expect(NOTE_KEYS_NIGHT_2).toEqual({
      1: 'note.night2.triage',
      2: 'note.night2.trolley',
      3: 'note.night2.theatre',
      4: 'note.night2.dispensary',
      5: 'note.night2.records',
    });
    expect(NOTE_RECORD_BACK_NIGHT_2).toBe('note.night2.trolley.back');
    expect(NOTE_RECORD_AGAIN_NIGHT_2).toBe('note.night2.trolley.again');
    // Night 1's keys are the ones they always were.
    expect(NOTE_KEYS).toEqual({
      1: 'note.reception',
      2: 'note.record',
      3: 'note.sheet',
      4: 'note.server',
      5: 'note.pad',
    });
    expect(NOTE_RECORD_BACK).toBe('note.record.back');
    expect(NOTE_RECORD_AGAIN).toBe('note.record.again');
    // Not one of the Annexe's keys is an office key.
    const office = new Set([...Object.values(NOTE_KEYS), NOTE_RECORD_BACK, NOTE_RECORD_AGAIN]);
    for (const key of Object.values(NOTE_KEYS_NIGHT_2)) expect(office.has(key)).toBe(false);
    expect(office.has(NOTE_RECORD_BACK_NIGHT_2)).toBe(false);
    expect(office.has(NOTE_RECORD_AGAIN_NIGHT_2)).toBe(false);
  });

  it('writes all seven night-2 strings into the table, and none of them is empty', () => {
    for (const key of [...NIGHT_2_KEYS, NOTE_RECORD_AGAIN_NIGHT_2]) {
      expect(STRINGS[key], key).toBeTypeOf('string');
      expect(STRINGS[key].trim(), key).not.toBe('');
    }
  });

  it('names the Annexe in every night-2 note the player can read', () => {
    for (const key of [...NIGHT_2_KEYS, NOTE_RECORD_AGAIN_NIGHT_2]) {
      expect(STRINGS[key], key).toMatch(/annexe/i);
    }
  });

  it('shows the Annexe\'s text on night 2, in floor order, one reveal each', () => {
    const flags = {};
    const notes = createNoteSystem({ night: 0, nightId: 2, flags });
    const read = readAll(notes);
    expect(read.map((n) => n.key)).toEqual(NIGHT_2_KEYS);
    expect(read.map((n) => n.floor)).toEqual([1, 2, 2, 3, 4, 5]);
    for (const note of read) {
      expect(note.text, note.key).toBe(STRINGS[note.key]);
      expect(note.text, note.key).toMatch(/annexe/i);
    }
    expect(notes.opened).toEqual([1, 2, 3, 4, 5]);
  });

  it('shows none of the office text on night 2', () => {
    const notes = createNoteSystem({ night: 0, nightId: 2, flags: {} });
    for (const note of readAll(notes)) {
      for (const [officeKey, officeText] of Object.entries(NIGHT_1_TEXT)) {
        expect(note.text, `${note.key} carries ${officeKey}`).not.toBe(officeText);
      }
    }
    // And the office's own lines never appear inside a night-2 note.
    const night2Text = NIGHT_2_KEYS.map((k) => STRINGS[k]).join('\n');
    for (const line of ['EXPENSE SHEET', 'COPY JOB 4417', 'Fields complete: 1 of 5', 'OUT OF HOURS']) {
      expect(night2Text).not.toContain(line);
    }
  });

  it('keeps night 1 exactly as it was: the same keys, the same words', () => {
    for (const [key, text] of Object.entries(NIGHT_1_TEXT)) {
      expect(STRINGS[key], key).toBe(text);
    }
    // No nightId at all, and nightId 1: both are the office.
    for (const options of [{ night: 0 }, { night: 0, nightId: 1 }, { night: 0, nightId: 0 }]) {
      const notes = createNoteSystem({ ...options, flags: {} });
      const read = readAll(notes);
      expect(read.map((n) => n.key)).toEqual([
        'note.reception', 'note.record', 'note.record.back',
        'note.sheet', 'note.server', 'note.pad',
      ]);
      for (const note of read) expect(note.text, note.key).toBe(NIGHT_1_TEXT[note.key]);
    }
  });

  it('keeps the Annexe\'s notes the same shape as the office\'s: five floors, the same holds', () => {
    const office = createNoteSystem({ night: 0, nightId: 1, flags: {} });
    const annexe = createNoteSystem({ night: 0, nightId: 2, flags: {} });
    for (const floor of NOTE_FLOORS) {
      expect(annexe.keysFor(floor).length, `floor ${floor}`).toBe(office.keysFor(floor).length);
    }
    // The ward's card is the two-hold note, as the office's record is.
    expect(annexe.keysFor(2)).toEqual(['note.night2.trolley', 'note.night2.trolley.back']);
    // Floor 5 is still read on approach, before the signature it asks for.
    expect(annexe.available(5, new Set([1, 2, 3, 4]))).toBe(false); // floor 4 unread
    annexe.read(1, ALL_DONE);
    annexe.read(2, ALL_DONE);
    annexe.read(2, ALL_DONE);
    annexe.read(3, ALL_DONE);
    annexe.read(4, ALL_DONE);
    expect(annexe.available(5, new Set([1, 2, 3, 4]))).toBe(true);
    expect(annexe.read(5, new Set([1, 2, 3, 4])).key).toBe('note.night2.records');
  });

  it('keeps the notes in floor order on night 2 too, and opens each once', () => {
    const notes = createNoteSystem({ night: 0, nightId: 2, flags: {} });
    expect(notes.available(1, new Set())).toBe(false);   // the triage desk is not worked yet
    expect(notes.read(2, ALL_DONE)).toBeNull();          // and nothing opens before floor 1
    expect(notes.read(1, ALL_DONE).key).toBe('note.night2.triage');
    expect(notes.read(1, ALL_DONE)).toBeNull();          // each note opens once
    expect(notes.available(3, ALL_DONE)).toBe(false);    // the card is not read yet
  });

  it('sets seenNotice on the Annexe\'s notice and readRecord on its card turned over', () => {
    const flags = {};
    const notes = createNoteSystem({ night: 0, nightId: 2, flags });
    notes.read(1, ALL_DONE);
    expect(flags.seenNotice).toBe(true);
    expect(flags.readRecord).toBeUndefined();
    notes.read(2, ALL_DONE);
    expect(flags.readRecord).toBeUndefined(); // the card's front page is not the back
    notes.read(2, ALL_DONE);
    expect(flags.readRecord).toBe(true);
  });

  it('swaps the Annexe\'s card for its own again-line on a remembered night', () => {
    const notes = createNoteSystem({ night: 1, nightId: 2, flags: {} });
    notes.read(1, ALL_DONE);
    const front = notes.read(2, ALL_DONE);
    expect(front.key).toBe('note.night2.trolley.again');
    expect(front.text).toBe(STRINGS['note.night2.trolley.again']);
    expect(front.text).toMatch(/annexe/i);
    // And the back page is left alone, as the office's is.
    expect(notes.read(2, ALL_DONE).key).toBe('note.night2.trolley.back');
    // With no remembered night the Annexe reads the plain card.
    const first = createNoteSystem({ night: 0, nightId: 2, flags: {} });
    first.read(1, ALL_DONE);
    expect(first.read(2, ALL_DONE).key).toBe('note.night2.trolley');
  });

  it('fits the 360 px note card: 40 characters a line, 5 lines, the longest line still 30', () => {
    for (const key of [...NIGHT_2_KEYS, NOTE_RECORD_AGAIN_NIGHT_2]) {
      const lines = STRINGS[key].split('\n');
      expect(lines.length, `${key} lines`).toBeLessThanOrEqual(5);
      for (const line of lines) {
        expect(line.length, `${key}: ${line}`).toBeLessThanOrEqual(30);
      }
    }
    // ui-strings.test.js pins the longest note line at 30; adding the Annexe's
    // notes does not move it.
    const noteKeys = Object.keys(STRINGS).filter((k) => k.startsWith('note.'));
    const longest = Math.max(...noteKeys.flatMap((k) => STRINGS[k].split('\n').map((l) => l.length)));
    expect(longest).toBe(30);
  });

  it('keeps the Annexe\'s notes flat: no exclamation marks, no shouting', () => {
    for (const key of [...NIGHT_2_KEYS, NOTE_RECORD_AGAIN_NIGHT_2]) {
      expect(STRINGS[key], key).not.toContain('!');
    }
  });
});

describe('R2: the game hands the night to the note system', () => {
  const gameSrc = readFileSync(root('src/core/Game.js'), 'utf8');

  it('passes nightId at boot and on a resume, so the Annexe reads its own five', () => {
    expect(gameSrc).toContain(
      'this.notes = createNoteSystem({ night: this.remember.nights, nightId: this.night, flags: this.flags });',
    );
    expect(gameSrc.match(/createNoteSystem\(/g) || []).toHaveLength(3);
  });

  it('rebuilds the notes when the night is picked at the title', () => {
    expect(gameSrc).toContain(
      'this.notes = createNoteSystem({ night: this.remember.nights, nightId: value, flags: this.flags });',
    );
  });

  it('stands the Annexe\'s floor-1 notice on the triage desk, not the office\'s glass doors', () => {
    // The office's reception cell is a wall in the Annexe's triage map: the
    // notice placed there could never be reached, and the note chain on night
    // 2 would stall on floor 1.
    const cell = CONFIG.notes.receptionCell;
    const triage = NIGHT_2_FLOORS[1];
    expect(triage.map[cell.cz][cell.cx], 'the office reception cell on the triage map').toBe('#');
    expect(triage.map[triage.task.cz][triage.task.cx], 'the triage desk').toBe('T');

    const make = (night) => {
      const game = Object.create(Game.prototype);
      game.night = night;
      game.floorNumber = 1;
      game.notes = createNoteSystem({ night: 0, nightId: night, flags: {} });
      game.doneFloors = () => new Set([1]);
      game.world = { center: () => ({ x: 3.5, z: 4.5 }) };
      return Game.prototype.noteInteractable.call(game, triage);
    };
    const annexe = make(2);
    expect(annexe.id).toBe(CONFIG.notes.id);
    expect({ x: annexe.x, z: annexe.z }).toEqual({ x: 3.5, z: 4.5 });
    // Night 1 is where it always was: the notice on the glass doors.
    const office = make(1);
    expect(office.x).toBe((cell.cx + 0.5) * CONFIG.cell);
    expect(office.z).toBe((cell.cz + 0.5) * CONFIG.cell);
  });
});
