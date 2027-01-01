import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createBench, formatBench } from '../src/render/bench.js';

describe('the ?bench window', () => {
  it('collects frames until the window closes and reports median, p95 and fps', () => {
    const bench = createBench({ seconds: 1 });
    let closed = 0;
    for (let i = 0; i < 100; i++) if (bench.push(0.01)) closed += 1; // 100 x 10 ms = 1 s
    expect(closed).toBe(1);
    expect(bench.done).toBe(true);
    const r = bench.result();
    expect(r.frames).toBe(100);
    expect(r.medianMs).toBeCloseTo(10, 5);
    expect(r.p95Ms).toBeCloseTo(10, 5);
    expect(r.fps).toBeCloseTo(100, 5);
  });

  it('the median ignores one long hitch', () => {
    const bench = createBench({ seconds: 1 });
    for (let i = 0; i < 99; i++) bench.push(0.01);
    bench.push(0.5); // one 500 ms frame
    const r = bench.result();
    expect(r.medianMs).toBeCloseTo(10, 5);
    expect(r.maxMs).toBeCloseTo(500, 5);
  });

  it('returns null before the window is closed, and ignores nonsense deltas', () => {
    const bench = createBench({ seconds: 2 });
    expect(bench.result()).toBeNull();
    bench.push(0); bench.push(-1); bench.push(NaN);
    expect(bench.done).toBe(false);
  });

  it('formats one line for the pause card', () => {
    const line = formatBench({ frames: 600, seconds: 10, medianMs: 12.4, p95Ms: 16.1, fps: 80.6 });
    expect(line).toBe('bench 600 frames in 10 s: median 12.4 ms, p95 16.1 ms, 80.6 fps');
  });
});

describe('Game.js bench wiring', () => {
  const src = readFileSync(new URL('../src/core/Game.js', import.meta.url), 'utf8');
  it('reads ?bench= from the URL and feeds the window from render()', () => {
    expect(src).toContain('[?&]bench=');
    expect(src).toContain('createBench({ seconds: benchSeconds })');
    expect(src).toContain('this.updateBench(dt);');
  });
});
