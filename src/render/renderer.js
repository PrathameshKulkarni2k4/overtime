/**
 * The renderer, set up once: ACES filmic tone mapping, sRGB output, the device
 * pixel ratio capped, MSAA, the PCFSoft shadow map and the exponential fog.
 *
 * The numbers are CONFIG.render's (design book chapter 24). Tone mapping and
 * the sRGB conversion happen in the composer's OutputPass when the post chain
 * is used; three applies renderer.toneMapping only when drawing to the canvas,
 * so a scene pass into a half-float target stays linear, which is what bloom
 * needs. Both paths read the same renderer settings.
 */
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { pixelRatioFor } from './presets.js';

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} [cfg] CONFIG.render
 * @param {number} [devicePixelRatio] window.devicePixelRatio
 * @returns {THREE.WebGLRenderer}
 */
export function createRenderer(canvas, cfg = CONFIG.render, devicePixelRatio = 1) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: cfg.msaaSamples > 0,
    powerPreference: 'high-performance',
  });
  applyRendererSettings(renderer, cfg);
  renderer.setPixelRatio(pixelRatioFor(devicePixelRatio, cfg.pixelRatioCap, 1, cfg));
  // Draw calls are counted across the whole composer chain, so the per-render
  // reset is turned off and Game.render() resets the counters once a frame.
  renderer.info.autoReset = false;
  return renderer;
}

/**
 * The settings that do not depend on the canvas size or the quality preset.
 * @param {THREE.WebGLRenderer} renderer
 * @param {object} [cfg] CONFIG.render
 */
export function applyRendererSettings(renderer, cfg = CONFIG.render) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cfg.toneMappingExposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

/**
 * The GL renderer string, for the adaptive boot rule: the driver's own name
 * when the browser exposes it (WEBGL_debug_renderer_info), otherwise the plain
 * RENDERER string. '' when there is no context to ask.
 * @param {THREE.WebGLRenderer} renderer
 * @returns {string}
 */
export function describeRenderer(renderer) {
  try {
    const gl = renderer && typeof renderer.getContext === 'function' ? renderer.getContext() : null;
    if (!gl) return '';
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const name = debug
      ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    return typeof name === 'string' ? name : '';
  } catch {
    return '';
  }
}

/**
 * The scene fog: FogExp2 at the density in CONFIG.render.fog.
 * @param {object} [cfg] CONFIG.render
 * @returns {THREE.FogExp2}
 */
export function createFog(cfg = CONFIG.render) {
  return new THREE.FogExp2(cfg.fog.color, cfg.fog.density);
}

/**
 * The colour behind the fog.
 * @param {object} [cfg] CONFIG.render
 * @returns {THREE.Color}
 */
export function createBackground(cfg = CONFIG.render) {
  return new THREE.Color(cfg.background);
}
