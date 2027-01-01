import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { nextLatch, holdingFor } from '../src/systems/InteractMode.js';

const base = { toggleMode: true, latch: false, ePress: false, togglePress: false, hidden: false, hasTarget: true };

describe('holdToInteract: hold mode', () => {
  it('holds while the key is down and stops on release', () => {
    expect(holdingFor({ toggleMode: false, latch: false, eDown: true, togglePress: false, hidden: false })).toBe(true);
    expect(holdingFor({ toggleMode: false, latch: true, eDown: false, togglePress: false, hidden: false })).toBe(false);
  });
  it('never keeps a latch', () => {
    expect(nextLatch({ ...base, toggleMode: false, latch: true, ePress: true })).toBe(false);
  });
});

describe('holdToInteract: toggle mode', () => {
  it('latches on one press and holds with the key up', () => {
    const latch = nextLatch({ ...base, ePress: true });
    expect(latch).toBe(true);
    expect(holdingFor({ toggleMode: true, latch, eDown: false, togglePress: false, hidden: false })).toBe(true);
  });
  it('a second press lets go', () => {
    expect(nextLatch({ ...base, latch: true, ePress: true })).toBe(false);
  });
  it('does not latch when there is nothing in reach', () => {
    expect(nextLatch({ ...base, ePress: true, hasTarget: false })).toBe(false);
  });
  it('drops the latch when the player walks away from the target', () => {
    expect(nextLatch({ ...base, latch: true, hasTarget: false })).toBe(false);
  });
  it('drops the latch when the press went to hiding, or the player is hidden', () => {
    expect(nextLatch({ ...base, latch: true, ePress: true, togglePress: true })).toBe(false);
    expect(nextLatch({ ...base, latch: true, hidden: true })).toBe(false);
    expect(holdingFor({ toggleMode: true, latch: true, eDown: false, togglePress: false, hidden: true })).toBe(false);
  });
  it('keeps the latch across an idle frame with the target still in reach', () => {
    expect(nextLatch({ ...base, latch: true })).toBe(true);
  });
});

describe('Game.js reads the setting', () => {
  const src = readFileSync(new URL('../src/core/Game.js', import.meta.url), 'utf8');
  it('reads holdToInteract and uses the latch helpers', () => {
    expect(src).toContain("this.settings.get('holdToInteract') === 'toggle'");
    expect(src).toContain('nextLatch({');
    expect(src).toContain('holdingFor({');
  });
});
