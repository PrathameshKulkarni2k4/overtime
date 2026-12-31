import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { fogDensity } from '../src/vfx/fog.js';
import { VFX_DEFAULTS, resolveVfxConfig } from '../src/vfx/defaults.js';

/** An effects layer on a scene whose fog starts at the render config's density. */
async function makeEffects(config = CONFIG) {
  const { Effects } = await import('../src/vfx/index.js');
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(CONFIG.render.fog.color, CONFIG.render.fog.density);
  const effects = Effects.create(scene, config);
  return { scene, effects };
}

describe('the fog reads the render config', () => {
  it('CONFIG.render.fog carries the book\'s 0.035 - 0.070 ramp', () => {
    expect(CONFIG.render.fog.density).toBeCloseTo(0.035, 10);
    expect(CONFIG.render.fog.maxDensity).toBeCloseTo(0.07, 10);
    expect(VFX_DEFAULTS.fog.baseDensity).toBeCloseTo(0.035, 10);
    expect(VFX_DEFAULTS.fog.maxDensity).toBeCloseTo(0.07, 10);
  });

  it('resolveVfxConfig takes baseDensity and maxDensity from render.fog', () => {
    const cfg = resolveVfxConfig(CONFIG);
    expect(cfg.fog.baseDensity).toBeCloseTo(0.035, 10);
    expect(cfg.fog.maxDensity).toBeCloseTo(0.07, 10);

    const other = resolveVfxConfig({ render: { fog: { density: 0.02, maxDensity: 0.05 } } });
    expect(other.fog.baseDensity).toBeCloseTo(0.02, 10);
    expect(other.fog.maxDensity).toBeCloseTo(0.05, 10);
  });

  it('a config with no render block still gets the book\'s ramp', () => {
    const cfg = resolveVfxConfig({ cell: 2 });
    expect(cfg.fog.baseDensity).toBeCloseTo(0.035, 10);
    expect(cfg.fog.maxDensity).toBeCloseTo(0.07, 10);
  });

  it('an explicit vfx.fog entry still wins over the render config', () => {
    const cfg = resolveVfxConfig({
      ...CONFIG,
      vfx: { fog: { maxDensity: 0.09 } },
    });
    expect(cfg.fog.baseDensity).toBeCloseTo(0.035, 10);
    expect(cfg.fog.maxDensity).toBeCloseTo(0.09, 10);
  });

  it('the ramp is the render config\'s: 0.035 at 8:14 pm, 0.070 at 9:00 am', () => {
    const cfg = resolveVfxConfig(CONFIG);
    expect(fogDensity(0, cfg.fog)).toBeCloseTo(0.035, 10);
    expect(fogDensity(0.5, cfg.fog)).toBeCloseTo(0.0525, 10);
    expect(fogDensity(1, cfg.fog)).toBeCloseTo(0.07, 10);
  });

  it('update writes the render config\'s ramp into scene.fog, frame after frame', async () => {
    const { scene, effects } = await makeEffects();
    effects.update(1 / 60, { clockProgress: 0 });
    expect(scene.fog.density).toBeCloseTo(CONFIG.render.fog.density, 10);
    effects.update(1 / 60, { clockProgress: 0.5 });
    expect(scene.fog.density).toBeCloseTo(0.0525, 10);
    effects.update(1 / 60, { clockProgress: 1 });
    expect(scene.fog.density).toBeCloseTo(CONFIG.render.fog.maxDensity, 10);
    expect(effects.state.fog).toBeCloseTo(CONFIG.render.fog.maxDensity, 10);
    // It does not drift back to a base density of its own: the same clock
    // progress gives the same density on the next frame.
    effects.update(1 / 60, { clockProgress: 1 });
    expect(scene.fog.density).toBeCloseTo(CONFIG.render.fog.maxDensity, 10);
    effects.dispose();
  });

  it('never leaves the 0.035 - 0.070 band while the clock runs', async () => {
    const { scene, effects } = await makeEffects();
    for (let i = 0; i <= 40; i++) {
      effects.update(1 / 60, { clockProgress: i / 40 });
      expect(scene.fog.density).toBeGreaterThanOrEqual(CONFIG.render.fog.density - 1e-9);
      expect(scene.fog.density).toBeLessThanOrEqual(CONFIG.render.fog.maxDensity + 1e-9);
    }
    effects.dispose();
  });
});
