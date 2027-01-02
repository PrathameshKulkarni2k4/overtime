/**
 * The effects layer's numbers, in one table.
 *
 * Every strength this module uses lives here and nowhere else, so that:
 *   - no effect module holds a literal (grep the effect files for a number and
 *     you find none of these);
 *   - a strength can be set to 0 and the effect then draws nothing;
 *   - the config owner can override any of them from `src/config.js` under a
 *     `vfx` block, keyed by the effect name. `resolveVfxConfig()` merges the
 *     override over this table, so a partial `vfx` block is fine.
 *
 * The config key for each strength is `vfx.<effect>.<field>`, e.g.
 * `vfx.lightShaft.strength`, `vfx.dustMotes.count`. The list is also carried
 * on EFFECT_LIST in ./effects.js as `configKey`.
 */
export const VFX_DEFAULTS = {
  // The master switch. `setEnabled(false)` is the same as this being false.
  enabled: true,

  // 1. Lamp flicker. The visual is Lighting.js's (M2); this is the event pulse
  //    a lamp event raises, exposed as `effects.state.lampFlicker` (0..1).
  lampFlicker: { strength: 0.18, seconds: 0.4 },

  // 2. Light shaft cones under each lamp of the floor. One draw call per room:
  //    every cone is merged into a single geometry.
  lightShaft: {
    strength: 0.16,
    flareGain: 0.9,
    color: 0xffe2b0,
    height: 2.7,
    baseRadius: 1.15,
    segments: 24,
    scrollSpeed: 0.07,
    fadePeak: 0.7,
    repeat: 2,
    textureSize: 64,
    textureSeed: 1337,
    seconds: 0.35,
  },

  // 3. Dust motes: 200 additive points per room, one draw call.
  dustMotes: {
    count: 200,
    strength: 0.55,
    color: 0xdfe6ee,
    size: 0.035,
    minY: 0.25,
    maxY: 2.6,
    amplitude: 0.18,
    speed: 0.35,
    speedMin: 0.6,
    speedMax: 1.4,
    drift: 0.05,
    puffGain: 0.8,
    seconds: 0.5,
    roomMargin: 3,
    textureSize: 16,
  },

  // 4. The torch beam: a faint additive cone that follows the camera.
  torchBeam: {
    strength: 0.09,
    color: 0xfff2cc,
    length: 8,
    angleDegrees: 30,
    segments: 20,
    fadeSeconds: 0.12,
    scrollSpeed: 0.25,
    fadePeak: 1.2,
    repeat: 2,
    textureSize: 32,
  },

  // 5. Fog thickening with the clock. Density is a function of clock progress.
  //    baseDensity and maxDensity are the book's 0.035 - 0.070 ramp; the render
  //    config carries the same two numbers (CONFIG.render.fog.density and
  //    .maxDensity) and resolveVfxConfig() takes them from there, so the fog
  //    the scene is created with and the fog the clock ramps are one value.
  fog: {
    baseDensity: 0.035,
    maxDensity: 0.07,
    strength: 1,
    seconds: 0.6,
  },

  // 6. The caught cut. Value 0..1, the DOM overlay is the UI worker's.
  caughtCut: { strength: 1, inSeconds: 0.35, holdSeconds: 1.2, outSeconds: 0.45 },

  // 7. The respawn fade. Value 0..1, the DOM overlay is the UI worker's.
  respawnFade: { strength: 1, seconds: 0.8 },

  // 8. The noise ripple: a thin ring on the floor at the noise origin.
  noiseRipple: {
    strength: 0.5,
    color: 0x8fd3ff,
    innerRadius: 0.9,
    outerRadius: 1.0,
    startRadius: 0.4,
    maxRadius: 3.2,
    seconds: 0.8,
    segments: 48,
    y: 0.02,
  },

  // 9. The paper pickup: a small scale-up.
  paperPickup: {
    strength: 0.9,
    color: 0xe8e6df,
    width: 0.21,
    height: 0.297,
    startScale: 0.2,
    rise: 0.25,
    seconds: 0.35,
  },

  // 10. The lift doors: two sliding boxes, one draw call each.
  liftDoors: {
    strength: 1,
    color: 0x1d2126,
    width: 0.8,
    height: 2.2,
    depth: 0.12,
    slide: 0.78,
    openSeconds: 0.9,
    holdSeconds: 4,
    gap: 0.02,
  },

  // 11. The rearrangement: invisible, it only marks the moment.
  rearrange: { strength: 0.5, seconds: 0.6 },

  // 12. Q16: the lift car's light, flickering once as the car passes a floor.
  //     No draw call of its own: it multiplies the emissive of the lift's own
  //     indicator above the door. The pattern is seeded per floor, so a floor
  //     always flickers the same way (src/vfx/liftLight.js).
  liftLight: { strength: 0.85, seconds: 0.4, steps: 6, low: 0.16, seed: 1607 },
};

/**
 * Merge the config's `vfx` block over the defaults, one level deep.
 * A partial block is fine; a missing block gives the defaults back.
 * @param {object} [config] the CONFIG object (or a test double of it)
 * @returns {object} a fresh table, safe to mutate
 */
export function resolveVfxConfig(config) {
  const over = (config && config.vfx) || {};
  const out = {};
  for (const [name, value] of Object.entries(VFX_DEFAULTS)) {
    if (value && typeof value === 'object') {
      out[name] = { ...value, ...(over[name] && typeof over[name] === 'object' ? over[name] : {}) };
    } else {
      out[name] = over[name] === undefined ? value : over[name];
    }
  }

  // The fog ramp reads the render config: CONFIG.render.fog.density is the
  // density the scene's FogExp2 is built with (8:14 pm) and
  // CONFIG.render.fog.maxDensity the 9:00 am value. An explicit vfx.fog entry
  // still wins, so the override table above keeps working.
  const renderFog = config && config.render && config.render.fog;
  if (renderFog && typeof renderFog === 'object') {
    if (typeof renderFog.density === 'number') out.fog.baseDensity = renderFog.density;
    if (typeof renderFog.maxDensity === 'number') out.fog.maxDensity = renderFog.maxDensity;
    const overFog = over.fog && typeof over.fog === 'object' ? over.fog : {};
    if (typeof overFog.baseDensity === 'number') out.fog.baseDensity = overFog.baseDensity;
    if (typeof overFog.maxDensity === 'number') out.fog.maxDensity = overFog.maxDensity;
  }
  return out;
}

/**
 * Read one strength: the config's if it is a number, otherwise the default.
 * A strength of 0 is kept (it means "draw nothing"), so this tests for a
 * number rather than for truthiness.
 * @param {object} cfg the resolved table
 * @param {string} name the effect name
 * @param {string} [field]
 * @returns {number}
 */
export function strengthOf(cfg, name, field = 'strength') {
  const block = cfg[name];
  const v = block ? block[field] : undefined;
  return typeof v === 'number' ? v : 0;
}
