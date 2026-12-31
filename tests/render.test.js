import { describe, it, expect } from 'vitest';
import { CONFIG } from '../src/config.js';
import {
  QUALITY_PRESETS,
  QUALITY_NAMES,
  buildPresets,
  resolvePreset,
  resolveQualityName,
  pixelRatioFor,
  scaledSize,
  resizePipeline,
  applyQuality,
} from '../src/render/presets.js';
import { createFog, createBackground } from '../src/render/renderer.js';
import { AmbientOcclusionPass } from '../src/render/aoPass.js';
import { GrainVignetteShader, ColorGradeShader } from '../src/render/shaders.js';
import { POST_ORDER } from '../src/render/post.js';
import { createFrameTimer } from '../src/render/frameStats.js';
import { createSettings } from '../src/ui/Settings.js';

const RENDER = CONFIG.render;

/** A stand-in renderer: the few calls the render module makes. */
function fakeRenderer() {
  return {
    pixelRatio: 1,
    size: { width: 1280, height: 720 },
    shadowMap: { enabled: true, type: 0 },
    setPixelRatio(ratio) {
      this.pixelRatio = ratio;
    },
    getPixelRatio() {
      return this.pixelRatio;
    },
    setSize(width, height) {
      this.size = { width, height };
    },
  };
}

/** A stand-in post chain: it records the flags and the size it was given. */
function fakePost() {
  return {
    flags: null,
    size: null,
    pixelRatio: null,
    setFlags(flags) {
      this.flags = flags;
    },
    setSize(width, height, pixelRatio) {
      this.size = { width, height };
      this.pixelRatio = pixelRatio;
    },
  };
}

function fakeTorchLight() {
  return {
    castShadow: false,
    shadow: {
      mapSize: { x: 512, y: 512, set(x, y) { this.x = x; this.y = y; } },
      map: null,
      bias: 0,
      normalBias: 0,
      camera: { near: 0.5, far: 500, updateProjectionMatrix() { this.updated = true; } },
    },
  };
}

function fakeLamps(count) {
  return Array.from({ length: count }, () => ({ light: { visible: true } }));
}

describe('the quality preset table', () => {
  it('has the three presets, low to high', () => {
    expect(QUALITY_NAMES).toEqual(['low', 'medium', 'high']);
  });

  it('carries the resolution scale of the book: 0.7 / 1.0 / 1.0', () => {
    expect(QUALITY_PRESETS.low.resolutionScale).toBe(0.7);
    expect(QUALITY_PRESETS.medium.resolutionScale).toBe(1);
    expect(QUALITY_PRESETS.high.resolutionScale).toBe(1);
  });

  it('carries the shadow setting: baked / torch / torch at 2048', () => {
    expect(QUALITY_PRESETS.low.shadows).toBe('baked');
    expect(QUALITY_PRESETS.medium.shadows).toBe('torch');
    expect(QUALITY_PRESETS.medium.shadowMapSize).toBe(1024);
    expect(QUALITY_PRESETS.high.shadows).toBe('torch');
    expect(QUALITY_PRESETS.high.shadowMapSize).toBe(2048);
  });

  it('carries the post setting: off / bloom+grain+vignette / all including AO', () => {
    expect(QUALITY_PRESETS.low.post).toEqual([]);
    expect(QUALITY_PRESETS.medium.post).toEqual(['bloom', 'grain', 'vignette']);
    expect(QUALITY_PRESETS.high.post).toEqual(['ao', 'bloom', 'grain', 'vignette']);
  });

  it('expands the post list into one boolean per effect, the grade always on', () => {
    expect(QUALITY_PRESETS.low.flags).toEqual({
      ao: false, bloom: false, grain: false, vignette: false, grade: true,
    });
    expect(QUALITY_PRESETS.medium.flags).toEqual({
      ao: false, bloom: true, grain: true, vignette: true, grade: true,
    });
    expect(QUALITY_PRESETS.high.flags).toEqual({
      ao: true, bloom: true, grain: true, vignette: true, grade: true,
    });
  });

  it('carries the point light and texture budgets: 2/4/4 and 512/1024/2048', () => {
    expect(QUALITY_NAMES.map((name) => QUALITY_PRESETS[name].pointLights)).toEqual([2, 4, 4]);
    expect(QUALITY_NAMES.map((name) => QUALITY_PRESETS[name].textureSize)).toEqual([512, 1024, 2048]);
  });

  it('takes every number from CONFIG.render, not from the module', () => {
    const custom = {
      ...RENDER,
      quality: 'low',
      presets: {
        low: { resolutionScale: 0.5, shadows: 'baked', shadowMapSize: 256, post: [], pointLights: 1, textureSize: 128 },
        medium: { resolutionScale: 1, shadows: 'torch', shadowMapSize: 512, post: ['bloom'], pointLights: 3, textureSize: 256 },
      },
    };
    const presets = buildPresets(custom);
    expect(presets.low.resolutionScale).toBe(0.5);
    expect(presets.medium.flags.bloom).toBe(true);
    expect(presets.medium.flags.ao).toBe(false);
    expect(resolvePreset('low', custom).pointLights).toBe(1);
  });

  it('falls back to the configured preset for a name it does not know', () => {
    expect(resolvePreset('ultra').name).toBe(RENDER.quality);
    expect(resolvePreset(undefined).name).toBe(RENDER.quality);
  });
});

describe('the renderer numbers', () => {
  it('caps the pixel ratio at 2 and keeps the fog at density 0.035', () => {
    expect(RENDER.pixelRatioCap).toBe(2);
    expect(RENDER.msaaSamples).toBeGreaterThan(0);
    const fog = createFog(RENDER);
    expect(fog.isFogExp2).toBe(true);
    expect(fog.density).toBe(0.035);
    expect(createBackground(RENDER).getHex()).toBe(RENDER.background);
  });

  it('carries the post numbers: bloom 0.35 / 0.6, grain 4 percent, vignette 15 percent', () => {
    expect(RENDER.bloom.strength).toBe(0.35);
    expect(RENDER.bloom.radius).toBe(0.6);
    expect(RENDER.grain.amount).toBe(0.04);
    expect(RENDER.vignette.amount).toBe(0.15);
  });

  it('puts ambient occlusion at half resolution', () => {
    expect(RENDER.ao.resolutionScale).toBe(0.5);
  });

  it('keeps the chain in the book\'s order: scene, ao, bloom, film, grade, output', () => {
    expect(POST_ORDER).toEqual(['scene', 'ao', 'bloom', 'film', 'grade', 'output']);
  });

  it('names the frame budget: 16.6 ms, 120 draw calls', () => {
    expect(RENDER.frameBudgetMs).toBe(16.6);
    expect(RENDER.drawCallBudget).toBe(120);
  });
});

describe('the resolution-scale maths', () => {
  it('caps the device pixel ratio, then applies the scale', () => {
    expect(pixelRatioFor(1, 2, 1)).toBe(1);
    expect(pixelRatioFor(2, 2, 1)).toBe(2);
    expect(pixelRatioFor(3, 2, 1)).toBe(2);
    expect(pixelRatioFor(2, 2, 0.7)).toBeCloseTo(1.4, 6);
    expect(pixelRatioFor(1, 2, 0.7)).toBeCloseTo(0.7, 6);
  });

  it('survives a missing or silly device pixel ratio', () => {
    expect(pixelRatioFor(undefined, 2, 1)).toBe(1);
    expect(pixelRatioFor(0, 2, 1)).toBe(1);
    expect(pixelRatioFor(NaN, 2, 1)).toBe(1);
  });

  it('never asks for a zero or negative pixel ratio', () => {
    expect(pixelRatioFor(1, 2, 0)).toBe(1);
    expect(pixelRatioFor(0.01, 2, 1)).toBe(RENDER.minPixelRatio);
  });

  it('scales a canvas to whole pixels, never to zero', () => {
    expect(scaledSize(1920, 1080, 1)).toEqual({ width: 1920, height: 1080 });
    expect(scaledSize(1920, 1080, 0.7)).toEqual({ width: 1344, height: 756 });
    expect(scaledSize(1280, 720, 0.5)).toEqual({ width: 640, height: 360 });
    expect(scaledSize(3, 3, 0.01)).toEqual({ width: 1, height: 1 });
  });

  it('sizes the renderer and the composer together, at the preset\'s scale', () => {
    const renderer = fakeRenderer();
    const post = fakePost();
    const view = resizePipeline({ renderer, post }, 1920, 1080, 2, RENDER, QUALITY_PRESETS.low);

    // 1080p at a device pixel ratio of 2, capped at 2, then 0.7 for low.
    expect(view.pixelRatio).toBeCloseTo(1.4, 6);
    expect(view.scale).toBe(0.7);
    expect(view.buffer).toEqual({ width: 2688, height: 1512 });
    expect(renderer.pixelRatio).toBeCloseTo(1.4, 6);
    expect(renderer.size).toEqual({ width: 1920, height: 1080 });
    expect(post.size).toEqual({ width: 1920, height: 1080 });
    expect(post.pixelRatio).toBeCloseTo(1.4, 6);
  });

  it('leaves the full resolution alone on medium and high', () => {
    const renderer = fakeRenderer();
    const post = fakePost();
    resizePipeline({ renderer, post }, 1920, 1080, 1, RENDER, QUALITY_PRESETS.medium);
    expect(renderer.pixelRatio).toBe(1);
    resizePipeline({ renderer, post }, 1920, 1080, 1, RENDER, QUALITY_PRESETS.high);
    expect(renderer.pixelRatio).toBe(1);
    expect(post.size).toEqual({ width: 1920, height: 1080 });
  });

  it('is the same at 1080p with a device pixel ratio of 1: low renders 1344x756', () => {
    const view = resizePipeline({ renderer: fakeRenderer(), post: fakePost() }, 1920, 1080, 1, RENDER, QUALITY_PRESETS.low);
    expect(view.pixelRatio).toBeCloseTo(0.7, 6);
    expect(view.buffer).toEqual({ width: 1344, height: 756 });
  });
});

describe('the quality switch', () => {
  it('switches the post passes', () => {
    const post = fakePost();
    const target = { renderer: fakeRenderer(), post, torchLight: fakeTorchLight(), lamps: fakeLamps(4) };

    applyQuality(target, 'low', RENDER);
    expect(post.flags).toMatchObject({ ao: false, bloom: false, grain: false, vignette: false });

    applyQuality(target, 'medium', RENDER);
    expect(post.flags).toMatchObject({ ao: false, bloom: true, grain: true, vignette: true });

    applyQuality(target, 'high', RENDER);
    expect(post.flags).toMatchObject({ ao: true, bloom: true, grain: true, vignette: true });
  });

  it('switches the shadow map and the torch\'s shadow', () => {
    const renderer = fakeRenderer();
    const torchLight = fakeTorchLight();
    const target = { renderer, post: fakePost(), torchLight, lamps: [] };

    applyQuality(target, 'low', RENDER);
    expect(renderer.shadowMap.enabled).toBe(false);
    expect(torchLight.castShadow).toBe(false);

    applyQuality(target, 'medium', RENDER);
    expect(renderer.shadowMap.enabled).toBe(true);
    expect(torchLight.castShadow).toBe(true);
    expect(torchLight.shadow.mapSize.x).toBe(1024);
    expect(torchLight.shadow.mapSize.y).toBe(1024);

    applyQuality(target, 'high', RENDER);
    expect(torchLight.shadow.mapSize.x).toBe(2048);
    expect(torchLight.shadow.camera.far).toBe(RENDER.shadow.far);
    expect(torchLight.shadow.bias).toBe(RENDER.shadow.bias);
  });

  it('keeps the lamp budget: 2 lights on low, 4 on medium and high', () => {
    const lamps = fakeLamps(6);
    const target = { renderer: fakeRenderer(), post: fakePost(), torchLight: fakeTorchLight(), lamps };

    applyQuality(target, 'low', RENDER);
    expect(lamps.map((lamp) => lamp.light.visible)).toEqual([true, true, false, false, false, false]);

    applyQuality(target, 'medium', RENDER);
    expect(lamps.filter((lamp) => lamp.light.visible)).toHaveLength(4);

    applyQuality(target, 'high', RENDER);
    expect(lamps.filter((lamp) => lamp.light.visible)).toHaveLength(4);
  });

  it('returns the preset it applied, and reports its name', () => {
    const target = { renderer: fakeRenderer(), post: fakePost(), torchLight: fakeTorchLight(), lamps: [] };
    const preset = applyQuality(target, 'high', RENDER);
    expect(preset.name).toBe('high');
    expect(preset.resolutionScale).toBe(1);
    expect(applyQuality(target, 'nonsense', RENDER).name).toBe(RENDER.quality);
  });

  it('takes the quality from the settings store when the store has a quality key', () => {
    const settings = createSettings({ storage: null });
    // Settings.js has no quality option yet: the store answers undefined.
    expect(settings.get('quality')).toBeUndefined();
    expect(resolveQualityName(settings, RENDER)).toBe(RENDER.quality);

    // The day the store has the key, the store wins.
    const withQuality = { get: (key) => (key === 'quality' ? 'low' : undefined) };
    expect(resolveQualityName(withQuality, RENDER)).toBe('low');

    // A value the store should never hold falls back to the config.
    const withBadQuality = { get: (key) => (key === 'quality' ? 'ultra' : undefined) };
    expect(resolveQualityName(withBadQuality, RENDER)).toBe(RENDER.quality);

    // No store at all: the config.
    expect(resolveQualityName(null, RENDER)).toBe(RENDER.quality);
  });
});

describe('the render module in node, with no WebGL context', () => {
  it('loads every module without a canvas', async () => {
    const modules = await Promise.all([
      import('../src/render/index.js'),
      import('../src/render/renderer.js'),
      import('../src/render/post.js'),
      import('../src/render/aoPass.js'),
      import('../src/render/shaders.js'),
      import('../src/render/presets.js'),
      import('../src/render/frameStats.js'),
    ]);
    expect(modules).toHaveLength(7);
    expect(typeof modules[0].createRenderer).toBe('function');
    expect(typeof modules[0].createPostChain).toBe('function');
    expect(typeof modules[0].applyQuality).toBe('function');
  });

  it('has no WebGL context, so nothing it builds needs one yet', () => {
    expect(typeof document).toBe('undefined');
    expect(typeof window).toBe('undefined');
  });

  it('builds the ambient occlusion pass at half resolution without a GL context', () => {
    const pass = new AmbientOcclusionPass({ cfg: RENDER.ao, near: 0.05, far: 200 });
    expect(pass.needsSwap).toBe(true);
    expect(pass.aoMaterial.defines.AO_SAMPLES).toBe(RENDER.ao.samples);

    pass.setSize(1920, 1080);
    expect(pass.halfResolution).toEqual({ width: 960, height: 540 });
    expect(pass.aoTarget.width).toBe(960);
    expect(pass.aoTarget.height).toBe(540);

    // The radius is a fraction of the frame height, so it scales with size.
    expect(pass.aoMaterial.uniforms.uRadius.value).toBeCloseTo(RENDER.ao.radiusFraction * 1080, 6);
    expect(pass.aoMaterial.uniforms.uNear.value).toBe(0.05);
    expect(pass.aoMaterial.uniforms.uFar.value).toBe(200);

    pass.setSize(1920, 1080);
    expect(pass.halfResolution).toEqual({ width: 960, height: 540 });
  });

  it('keeps both screen shaders as plain source, with their uniforms', () => {
    expect(GrainVignetteShader.fragmentShader).toContain('uniform float uGrain');
    expect(GrainVignetteShader.fragmentShader).toContain('uniform float uVignette');
    expect(GrainVignetteShader.uniforms.tDiffuse).toBeDefined();
    expect(ColorGradeShader.fragmentShader).toContain('uniform float uContrast');
    expect(ColorGradeShader.uniforms.uTint).toBeDefined();
  });

  it('measures the frame time and the draw calls against the budget', () => {
    const timer = createFrameTimer(RENDER);
    expect(timer.frames).toBe(0);
    expect(timer.frameMs).toBe(0);

    // A steady 60 fps: 16.67 ms a frame.
    for (let i = 0; i < RENDER.frameSamples; i++) timer.push(1 / 60);
    expect(timer.frames).toBe(RENDER.frameSamples);
    expect(timer.frameMs).toBeCloseTo(16.667, 2);
    expect(timer.fps).toBeCloseTo(60, 1);
    expect(timer.withinBudget).toBe(false); // 16.667 > 16.6, just over

    timer.reset();
    for (let i = 0; i < RENDER.frameSamples; i++) timer.push(1 / 70);
    expect(timer.withinBudget).toBe(true);

    timer.setDrawCalls(87);
    const readout = timer.readout();
    expect(readout.drawCalls).toBe(87);
    expect(readout.drawCallBudget).toBe(RENDER.drawCallBudget);
    expect(readout.budgetMs).toBe(RENDER.frameBudgetMs);
    expect(readout.frameMs).toBeCloseTo(14.3, 1);
  });

  it('averages over the window, so one slow frame does not dominate', () => {
    const timer = createFrameTimer({ ...RENDER, frameSamples: 10 });
    for (let i = 0; i < 10; i++) timer.push(1 / 60);
    timer.push(0.1);
    // Nine 16.7 ms frames and the 100 ms one: 25 ms, not 100 ms.
    expect(timer.frameMs).toBeCloseTo(25, 1);
    expect(timer.frames).toBe(10);
  });

  it('ignores a zero or nonsense delta', () => {
    const timer = createFrameTimer(RENDER);
    timer.push(0);
    timer.push(NaN);
    timer.push(-1);
    expect(timer.frameMs).toBe(0);
    expect(timer.withinBudget).toBe(false);
  });
});
