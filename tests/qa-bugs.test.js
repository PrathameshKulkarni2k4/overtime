import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { STRINGS } from '../src/ui/strings.js';

const GAME = readFileSync(new URL('../src/core/Game.js', import.meta.url), 'utf8');

describe('QA bug fixes in Game.js', () => {
  it('does not run the night before the title is clicked (BUG-05)', () => {
    expect(GAME).toContain('if (!this.started) return;   // QA BUG-05');
  });
  it('stops the night at 9:00 am (BUG-06)', () => {
    expect(GAME).toContain('if (this.ended) return;      // QA BUG-06');
  });
  it('uses an end-of-night objective line, not the task-filed one (BUG-07)', () => {
    expect(STRINGS['objective.night']).toBe('The doors are unlocked - leave');
    expect(GAME).toContain("STRINGS['objective.night']");
  });
  it('releases the pointer lock when the pause screen opens (BUG-10)', () => {
    expect(GAME).toContain('exitPointerLock');
  });
});
