import { describe, it, expect } from 'vitest';
import { Clock } from '../src/systems/Clock.js';

describe('Clock', () => {
  it('starts at 8:14 pm and formats labels', () => {
    const clock = new Clock({ startMinutes: 20 * 60 + 14, endMinutes: 24 * 60 + 540, minutesPerSecond: 2 });
    expect(clock.label).toBe('8:14 pm');
  });

  it('advances with dt and stops at 9:00 am', () => {
    const clock = new Clock({ startMinutes: 20 * 60 + 14, endMinutes: 24 * 60 + 540, minutesPerSecond: 2 });
    clock.tick(10000);
    expect(clock.done).toBe(true);
    expect(clock.label).toBe('9:00 am');
    expect(clock.progress).toBe(1);
  });

  it('is halfway through the night at half the minutes', () => {
    const start = 20 * 60 + 14;
    const end = 24 * 60 + 540;
    const clock = new Clock({ startMinutes: start, endMinutes: end, minutesPerSecond: 1 });
    clock.tick((end - start) / 2);
    expect(clock.progress).toBeCloseTo(0.5, 5);
  });
});
