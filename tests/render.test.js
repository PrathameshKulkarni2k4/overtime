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
import { createFog, createBackground, describeRenderer } from '../src/render/renderer.js';
import {
  isSoftwareRenderer,
  createAdaptiveQuality,
  bootQuality,
  qualityFromSearch,
  chooseBootQuality,
  SOFTWARE_RENDERER_PATTERN,
} from '../src/render/adaptive.js';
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

  it('carries the post numbers: bloom 0.35 / 0.6, grain 0.8 percent, vignette 10 percent', () => {
    expect(RENDER.bloom.strength).toBe(0.35);
    expect(RENDER.bloom.radius).toBe(0.6);
    // Grain: 4 percent -> 1.5 when the textured walls made it read as static,
    // then 0.8 after the owner saw TV static on a 3x phone (the cell was 1 device px).
    expect(RENDER.grain.amount).toBe(0.008);
    // The M4 darkness fix: the vignette came down from 15 percent to 10.
    expect(RENDER.vignette.amount).toBe(0.1);
  });

  it('carries the brightness numbers: exposure 1.5, lamps 70 cd over 18 m at decay 1.3, AO 0.55', () => {
    expect(RENDER.toneMappingExposure).toBe(1.5);
    // M4 fix raised this to 160 cd; the hotspot pass flattened the falloff instead.
    // v1.0.1 item 7: 70 -> 45 cd at decay 1.2, with more hemisphere and ambient
    // to keep the room lit while the wall beside the lamp stops blowing out.
    expect(RENDER.lamps.intensity).toBe(45);
    expect(RENDER.lamps.decay).toBe(1.2);
    // The look book's reach: 18 m.
    expect(RENDER.lamps.distance).toBe(18);
    expect(RENDER.ao.intensity).toBe(0.55);
  });

  it('names the adaptive boot numbers: 12 frames, drop to low, software renderer rule', () => {
    // 12 frames, not 30: on a 750 ms software frame 30 frames took 22 s to decide.
    expect(RENDER.adaptive.sampleFrames).toBe(12);
    expect(RENDER.adaptive.dropTo).toBe('low');
    expect(RENDER.adaptive.softwareRenderer).toBe(true);
    // The budget the samples are measured against is the frame budget itself.
    expect(RENDER.frameBudgetMs).toBe(16.6);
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

  it('switches the scene target\'s MSAA with the preset: off on low, 4x on medium and high', () => {
    const post = fakePost();
    post.samples = [];
    post.setSamples = function setSamples(n) { this.samples.push(n); };
    const target = { renderer: fakeRenderer(), post, torchLight: fakeTorchLight(), lamps: [] };

    applyQuality(target, 'low', RENDER);
    applyQuality(target, 'medium', RENDER);
    applyQuality(target, 'high', RENDER);
    expect(post.samples).toEqual([0, 4, 4]);
    expect(QUALITY_PRESETS.low.msaaSamples).toBe(0);
    expect(QUALITY_PRESETS.medium.msaaSamples).toBe(4);
    expect(QUALITY_PRESETS.high.msaaSamples).toBe(4);
  });

  it('leaves a post chain alone that has no setSamples, and a preset with no msaaSamples', () => {
    const post = fakePost(); // no setSamples
    const target = { renderer: fakeRenderer(), post, torchLight: fakeTorchLight(), lamps: [] };
    expect(() => applyQuality(target, 'low', RENDER)).not.toThrow();

    const called = [];
    const withSamples = { setFlags() {}, setSamples: (n) => called.push(n) };
    const custom = { ...RENDER, presets: { low: { ...RENDER.presets.low, msaaSamples: undefined } } };
    applyQuality({ renderer: fakeRenderer(), post: withSamples, torchLight: fakeTorchLight(), lamps: [] }, 'low', custom);
    expect(called).toEqual([]);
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
    // M5 added the quality option: the store answers its default.
    expect(settings.get('quality')).toBe('medium');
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

describe('the adaptive boot quality', () => {
  const SWIFTSHADER =
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)';

  it('knows a software renderer from a GPU', () => {
    expect(isSoftwareRenderer(SWIFTSHADER)).toBe(true);
    expect(isSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(isSoftwareRenderer('Mesa OffScreen')).toBe(true);
    expect(isSoftwareRenderer('ANGLE (NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)')).toBe(false);
    expect(isSoftwareRenderer('Apple M1')).toBe(false);
    expect(isSoftwareRenderer('')).toBe(false);
    expect(isSoftwareRenderer(undefined)).toBe(false);
    expect(SOFTWARE_RENDERER_PATTERN.test(SWIFTSHADER)).toBe(true);
  });

  it('drops to low after 30 slow frames, and only on the frame it decides', () => {
    const adaptive = createAdaptiveQuality({ cfg: RENDER, from: 'medium' });
    expect(adaptive.samples).toBe(RENDER.adaptive.sampleFrames);
    expect(adaptive.budgetMs).toBe(RENDER.frameBudgetMs);

    let dropped = null;
    for (let i = 0; i < RENDER.adaptive.sampleFrames - 1; i++) {
      expect(adaptive.push(0.033)).toBeNull();
    }
    expect(adaptive.decided).toBe(false);
    dropped = adaptive.push(0.033); // the 30th frame: 33 ms, over the 16.6 ms budget
    expect(dropped).toBe('low');
    expect(adaptive.decided).toBe(true);
    expect(adaptive.frames).toBe(RENDER.adaptive.sampleFrames);
    expect(adaptive.medianMs).toBeCloseTo(33, 6);

    // One way and one time: no second switch after the decision.
    expect(adaptive.push(0.033)).toBeNull();
    expect(adaptive.push(0.5)).toBeNull();
  });

  it('stays where it is when the machine holds the budget', () => {
    const adaptive = createAdaptiveQuality({ cfg: RENDER, from: 'medium' });
    for (let i = 0; i < RENDER.adaptive.sampleFrames; i++) {
      expect(adaptive.push(1 / 70)).toBeNull(); // 14.3 ms
    }
    expect(adaptive.decided).toBe(true);
    expect(adaptive.medianMs).toBeCloseTo(14.29, 1);
    expect(adaptive.push(0.2)).toBeNull();
  });

  it('uses the median, so one compile hitch does not condemn a GPU', () => {
    const adaptive = createAdaptiveQuality({ cfg: RENDER, from: 'medium' });
    adaptive.push(0.4); // the shader compile hitch on frame one
    for (let i = 1; i < RENDER.adaptive.sampleFrames; i++) adaptive.push(1 / 75);
    expect(adaptive.decided).toBe(true);
    expect(adaptive.medianMs).toBeLessThan(RENDER.frameBudgetMs);
  });

  it('ignores a zero or nonsense delta and does not count it', () => {
    const adaptive = createAdaptiveQuality({ cfg: RENDER, from: 'medium' });
    adaptive.push(0);
    adaptive.push(NaN);
    adaptive.push(-1);
    expect(adaptive.frames).toBe(0);
    expect(adaptive.decided).toBe(false);
  });

  it('does nothing when the game already booted at the drop-to preset', () => {
    const adaptive = createAdaptiveQuality({ cfg: RENDER, from: 'low' });
    for (let i = 0; i < RENDER.adaptive.sampleFrames; i++) adaptive.push(0.5);
    expect(adaptive.decided).toBe(true);
    expect(adaptive.push(0.5)).toBeNull();
  });

  it('reads ?quality= out of a query string, and nothing else', () => {
    expect(qualityFromSearch('?quality=low', RENDER)).toBe('low');
    expect(qualityFromSearch('?foo=1&quality=high', RENDER)).toBe('high');
    expect(qualityFromSearch('?quality=HIGH', RENDER)).toBe('high');
    expect(qualityFromSearch('?quality=ultra', RENDER)).toBeNull();
    expect(qualityFromSearch('', RENDER)).toBeNull();
    expect(qualityFromSearch(undefined, RENDER)).toBeNull();
  });

  it('boots at the URL preset, then the settings store, then the config', () => {
    expect(bootQuality({ cfg: RENDER, search: '?quality=high' })).toEqual({ name: 'high', forced: true });
    expect(bootQuality({ cfg: RENDER, search: '' })).toEqual({ name: RENDER.quality, forced: false });

    const withQuality = { get: (key) => (key === 'quality' ? 'low' : undefined) };
    expect(bootQuality({ cfg: RENDER, settings: withQuality, search: '' })).toEqual({ name: 'low', forced: true });

    // A store value that names no preset falls through to the config.
    const withBad = { get: (key) => (key === 'quality' ? 'ultra' : undefined) };
    expect(bootQuality({ cfg: RENDER, settings: withBad, search: '' }).name).toBe(RENDER.quality);
  });

  it('boots a software renderer at low without measuring, and leaves a forced preset alone', () => {
    const soft = chooseBootQuality({ cfg: RENDER, rendererName: SWIFTSHADER, search: '' });
    expect(soft.name).toBe('low');
    expect(soft.reason).toBe('software-renderer');

    const gpu = chooseBootQuality({
      cfg: RENDER,
      rendererName: 'ANGLE (NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)',
      search: '',
    });
    expect(gpu.name).toBe(RENDER.quality);
    expect(gpu.reason).toBe('config');

    // The player asked for high by name: the software rule must not undo it.
    const asked = chooseBootQuality({ cfg: RENDER, rendererName: SWIFTSHADER, search: '?quality=high' });
    expect(asked.name).toBe('high');
    expect(asked.forced).toBe(true);
    expect(asked.reason).toBe('url');

    // A store value equal to the config default is not a choice (the settings
    // store always answers 'medium' until the player picks something), so the
    // software rule still applies - this was the v1.0.1 bug: the default store
    // value forced the preset and the adaptive drop never ran.
    const fromStore = chooseBootQuality({
      cfg: RENDER,
      rendererName: SWIFTSHADER,
      settings: { get: (key) => (key === 'quality' ? 'medium' : undefined) },
      search: '',
    });
    expect(fromStore.name).toBe('low');
    expect(fromStore.forced).toBe(false);
    expect(fromStore.reason).toBe('software-renderer');

    // A value the player actually chose still wins over the software rule.
    const chosen = chooseBootQuality({
      cfg: RENDER,
      rendererName: SWIFTSHADER,
      settings: { get: (key) => (key === 'quality' ? 'high' : undefined) },
      search: '',
    });
    expect(chosen.name).toBe('high');
    expect(chosen.forced).toBe(true);
  });

  it('names the renderer from the GL context, and survives not having one', () => {
    expect(describeRenderer(null)).toBe('');
    expect(describeRenderer({})).toBe('');
    expect(describeRenderer({ getContext: () => null })).toBe('');

    const gl = {
      RENDERER: 0x1f01,
      getExtension: (name) =>
        name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null,
      getParameter: (p) => (p === 0x9246 ? SWIFTSHADER : 'WebKit WebGL'),
    };
    expect(describeRenderer({ getContext: () => gl })).toBe(SWIFTSHADER);
    expect(isSoftwareRenderer(describeRenderer({ getContext: () => gl }))).toBe(true);

    const noDebug = {
      RENDERER: 0x1f01,
      getExtension: () => null,
      getParameter: () => 'llvmpipe',
    };
    expect(describeRenderer({ getContext: () => noDebug })).toBe('llvmpipe');
    expect(describeRenderer({ getContext: () => { throw new Error('context lost'); } })).toBe('');
  });
});
