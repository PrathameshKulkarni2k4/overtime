/**
 * The render module: one import for the renderer, the post chain, the quality
 * presets and the frame-time readout.
 *
 *   import { createRenderer, createPostChain, applyQuality, ... } from './render/index.js';
 *
 * What lives where:
 *   renderer.js    WebGLRenderer setup - ACES filmic, sRGB, pixel ratio cap,
 *                  MSAA, PCFSoft shadows, the exponential fog
 *   post.js        the post chain and its order
 *   aoPass.js      the half-resolution ambient occlusion pass
 *   shaders.js     grain + vignette, and the colour grade
 *   presets.js     low / medium / high, the resolution-scale maths, applyQuality
 *   frameStats.js  the frame-time and draw-call readout
 *
 * Nothing here touches the DOM: the HUD is the page's own layer, outside the
 * canvas, so the chain cannot reach it.
 */
export { createRenderer, applyRendererSettings, describeRenderer, createFog, createBackground } from './renderer.js';
export { createPostChain, createSceneTarget, POST_ORDER } from './post.js';
export { AmbientOcclusionPass } from './aoPass.js';
export { GrainVignetteShader, ColorGradeShader } from './shaders.js';
export { createFrameTimer } from './frameStats.js';
export { createBench, formatBench } from './bench.js';
export {
  QUALITY_PRESETS,
  QUALITY_NAMES,
  POST_EFFECTS,
  ALWAYS_ON_EFFECTS,
  buildPresets,
  resolvePreset,
  resolveQualityName,
  pixelRatioFor,
  scaledSize,
  resizePipeline,
  applyQuality,
} from './presets.js';
export {
  SOFTWARE_RENDERER_PATTERN,
  isSoftwareRenderer,
  createAdaptiveQuality,
  bootQuality,
  qualityFromSearch,
  chooseBootQuality,
} from './adaptive.js';
