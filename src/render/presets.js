/**
 * The quality presets and the resolution-scale maths.
 *
 * Three presets, low / medium / high, with the numbers from the design book
 * (chapter 34) and the M4 brief. Every number lives in CONFIG.render; this
 * module only expands the preset table and applies it.
 *
 *   resolutionScale  the internal resolution as a fraction of the canvas
 *   shadows          'baked' (no dynamic shadow) or 'torch' (the torch casts)
 *   shadowMapSize    the torch's shadow map, in texels
 *   post             the post passes that are on: ao, bloom, grain, vignette
 *   pointLights      how many of the floor's lamps stay lit
 *   textureSize      the largest texture the preset may ask for, in texels
 *   msaaSamples      MSAA samples on the scene target (0 = off)
 *
 * The colour grade is on in every preset: it is one full-screen multiply and
 * it is the look. "Post off" on low means the effect passes are off.
 */
import { CONFIG } from '../config.js';

/** The effects a preset may switch on, in chain order. */
export const POST_EFFECTS = ['ao', 'bloom', 'grain', 'vignette'];

/** The effects that stay on in every preset. */
export const ALWAYS_ON_EFFECTS = ['grade'];

/**
 * Expand CONFIG.render.presets into the runtime table: each preset gains a
 * `flags` object with one boolean per effect, so applying a preset is a loop
 * over booleans and never a string compare.
 * @param {object} [cfg] CONFIG.render, or a copy of it
 * @returns {object} name -> preset
 */
export function buildPresets(cfg = CONFIG.render) {
  const presets = {};
  for (const [name, raw] of Object.entries(cfg.presets)) {
    const flags = { ao: false, bloom: false, grain: false, vignette: false, grade: false };
    for (const effect of raw.post) flags[effect] = true;
    for (const effect of ALWAYS_ON_EFFECTS) flags[effect] = true;
    presets[name] = { ...raw, name, post: [...raw.post], flags };
  }
  return presets;
}

/** The preset table, built from CONFIG.render. */
export const QUALITY_PRESETS = buildPresets();

/** low, medium, high, in that order. */
export const QUALITY_NAMES = Object.keys(QUALITY_PRESETS);

/**
 * One preset by name. An unknown name falls back to the configured default,
 * and that to the middle preset, so a bad localStorage value cannot break the
 * renderer.
 * @param {string} name
 * @param {object} [cfg] CONFIG.render
 */
export function resolvePreset(name, cfg = CONFIG.render) {
  const presets = cfg === CONFIG.render ? QUALITY_PRESETS : buildPresets(cfg);
  if (presets[name]) return presets[name];
  if (presets[cfg.quality]) return presets[cfg.quality];
  return presets.medium || Object.values(presets)[0];
}

/**
 * Which preset the game should run: the settings store's 'quality' key when it
 * has one, otherwise CONFIG.render.quality. Settings.js has no quality option
 * yet, so today this is always the config value - the check is here so the
 * store wins the day the option is added, with no change in this module.
 * @param {{get?: (key: string) => unknown}|null} settings
 * @param {object} [cfg] CONFIG.render
 * @returns {string} low | medium | high
 */
export function resolveQualityName(settings, cfg = CONFIG.render) {
  const fromStore = settings && typeof settings.get === 'function' ? settings.get('quality') : undefined;
  if (typeof fromStore === 'string' && QUALITY_PRESETS[fromStore]) return fromStore;
  if (typeof cfg.quality === 'string' && QUALITY_PRESETS[cfg.quality]) return cfg.quality;
  return 'medium';
}

/**
 * The device pixel ratio after the cap and the preset's resolution scale:
 * min(devicePixelRatio, cap) * scale, never below the floor.
 * @param {number} devicePixelRatio
 * @param {number} cap CONFIG.render.pixelRatioCap
 * @param {number} [scale] the preset's resolutionScale
 * @param {object} [cfg] CONFIG.render
 */
export function pixelRatioFor(devicePixelRatio, cap, scale = 1, cfg = CONFIG.render) {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return Math.max(cfg.minPixelRatio, Math.min(dpr, cap) * safeScale);
}

/**
 * A canvas size after a resolution scale, in whole pixels, never zero.
 * @param {number} width logical pixels
 * @param {number} height logical pixels
 * @param {number} scale
 * @returns {{width: number, height: number}}
 */
export function scaledSize(width, height, scale) {
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Size the renderer and the post chain for a canvas size at a preset: the
 * canvas keeps its CSS size, the drawing buffer and the composer's targets
 * take the capped pixel ratio times the preset's resolution scale.
 * @param {{renderer: object, post: object}} target
 * @param {number} width logical pixels
 * @param {number} height logical pixels
 * @param {number} devicePixelRatio
 * @param {object} [cfg] CONFIG.render
 * @param {object|null} [preset]
 * @returns {{width:number, height:number, scale:number, pixelRatio:number, buffer:{width:number,height:number}}}
 */
export function resizePipeline(target, width, height, devicePixelRatio, cfg = CONFIG.render, preset = null) {
  const scale = preset && Number.isFinite(preset.resolutionScale) ? preset.resolutionScale : 1;
  const ratio = pixelRatioFor(devicePixelRatio, cfg.pixelRatioCap, scale, cfg);
  const { renderer, post } = target;

  if (renderer) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
  }
  if (post && typeof post.setSize === 'function') post.setSize(width, height, ratio);

  return {
    width,
    height,
    scale,
    pixelRatio: ratio,
    buffer: scaledSize(width, height, ratio),
  };
}

/**
 * Apply one preset to everything that renders: the renderer's shadow map, the
 * torch's shadow, the lamp budget and the post chain's passes.
 *
 * The pixel ratio is not set here - call resizePipeline() with the returned
 * preset, which is what Game.resize() does.
 * @param {{renderer?: object, post?: object, torchLight?: object, lamps?: object[]}} target
 * @param {string} name low | medium | high
 * @param {object} [cfg] CONFIG.render
 * @returns {object} the preset that was applied
 */
export function applyQuality(target, name, cfg = CONFIG.render) {
  const preset = resolvePreset(name, cfg);
  const { renderer, post, torchLight, lamps } = target || {};

  if (renderer && renderer.shadowMap) {
    renderer.shadowMap.enabled = preset.shadows !== 'baked';
  }

  if (torchLight) {
    torchLight.castShadow = preset.shadows === 'torch';
    const shadow = torchLight.shadow;
    if (shadow) {
      if (shadow.mapSize && shadow.mapSize.x !== preset.shadowMapSize) {
        shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
        // A shadow map of the old size is dead weight once the light changes.
        if (shadow.map) {
          shadow.map.dispose();
          shadow.map = null;
        }
      }
      if (shadow.camera) {
        shadow.camera.near = cfg.shadow.near;
        shadow.camera.far = cfg.shadow.far;
        if (typeof shadow.camera.updateProjectionMatrix === 'function') shadow.camera.updateProjectionMatrix();
      }
      shadow.bias = cfg.shadow.bias;
      shadow.normalBias = cfg.shadow.normalBias;
    }
  }

  if (Array.isArray(lamps)) {
    lamps.forEach((lamp, index) => {
      const light = lamp && lamp.light ? lamp.light : lamp;
      if (light) light.visible = index < preset.pointLights;
    });
  }

  if (post && typeof post.setFlags === 'function') post.setFlags(preset.flags);

  // The scene target's MSAA: the low preset runs without it (see post.setSamples).
  if (post && typeof post.setSamples === 'function' && Number.isFinite(preset.msaaSamples)) {
    post.setSamples(preset.msaaSamples);
  }

  return preset;
}
