import { describe, it, expect } from 'vitest';
import { NoiseField } from '../src/player/NoiseField.js';

describe('NoiseField', () => {
  it('is heard within its radius and not beyond it', () => {
    const field = new NoiseField(10);
    field.emit(6, 0, 0);
    expect(field.heardAt(3, 4)).toBe(true);
    expect(field.heardAt(6.1, 0)).toBe(false);
  });

  it('keeps the loudest emission and decays over time', () => {
    const field = new NoiseField(10);
    field.emit(12, 0, 0);
    field.emit(4, 5, 5);
    expect(field.origin).toEqual({ x: 0, z: 0 });
    field.decay(1);
    expect(field.level).toBeCloseTo(2);
    field.decay(5);
    expect(field.level).toBe(0);
    expect(field.heardAt(0, 0)).toBe(false);
  });
});
