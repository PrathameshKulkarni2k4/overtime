import { describe, it, expect } from 'vitest';
import { accumulate } from '../src/core/Loop.js';

describe('fixed timestep accumulator', () => {
  it('runs one step for a 60 fps frame', () => {
    const r = accumulate(0, 1 / 60, 1 / 60, 0.1);
    expect(r.steps).toBe(1);
    expect(r.acc).toBeCloseTo(0, 6);
  });

  it('clamps a long stall so it cannot spiral', () => {
    const r = accumulate(0, 5, 1 / 60, 0.1);
    expect(r.steps).toBe(6);
    expect(r.acc).toBeLessThan(1 / 60);
  });

  it('carries the remainder into the next frame', () => {
    const first = accumulate(0, 0.02, 1 / 60, 0.1);
    expect(first.steps).toBe(1);
    const second = accumulate(first.acc, 0.02, 1 / 60, 0.1);
    expect(second.steps).toBe(1);
  });
});
