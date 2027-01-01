/**
 * The art module's public face (M4, extended in M6).
 *
 * The wiring needs two calls:
 *
 *   import { createMaterialLibrary, applyMaterials } from './art/index.js';
 *
 *   const library = createMaterialLibrary();   // once, before the first floor
 *   applyMaterials(scene, library);            // after a floor is built
 *
 * M6 adds a third, and only if the wiring wants the switch:
 *
 *   library.setParallax({ enabled: false });   // drop the parallax patch
 *
 * Everything else is exported so the tests, the tools and the renderer can
 * read the palette, the noise, the patterns, the parallax shader and the
 * texture sizes.
 */

export {
  PALETTE,
  PALETTE_HEX,
  PALETTE_NAMES,
  MATERIALS,
  MATERIAL_NAMES,
  MATERIAL_BY_NAME,
  TEXTURE_SETS,
  TEXTURE_MAPS,
  isMaterialName,
  materialSpec,
} from './palette.js';

export {
  clamp01,
  lerp,
  smoothstep,
  wrapIndex,
  hash2i,
  valueNoise,
  fbm,
  fibreNoise,
  rollerNoise,
  gridNoise,
  scratchNoise,
} from './noise.js';

export {
  brickCourses,
  tileGrid,
  weavePattern,
  panelSeams,
  brushedMetal,
  woodGrain,
  paperFelt,
  orangePeel,
  carpetTileGrid,
  vinylSheet,
  lightPanel,
  SAMPLERS,
  SAMPLER_NAMES,
  EMISSIVE_SAMPLERS,
  EMISSIVE_SAMPLER_NAMES,
} from './patterns.js';

export {
  TEXTURE_SIZES,
  HEIGHT_SIZE,
  hasDOM,
  sampleField,
  sampleRecipe,
  heightToNormal,
  channels,
  buildColorMap,
  buildRoughnessMap,
  buildNormalMap,
  buildHeightMap,
  buildEmissiveMap,
  createDataTexture,
  createTextureSet,
  createTextureSets,
  disposeTextureSet,
} from './textures.js';

export {
  PARALLAX_MATERIALS,
  PARALLAX_DEFAULTS,
  PARALLAX_MIN_STEPS,
  PARALLAX_MAX_STEPS,
  PARALLAX_MAX_STRENGTH,
  PARALLAX_UNIFORMS,
  PARALLAX_PARS,
  PARALLAX_BODY,
  PARALLAX_CHUNKS,
  normalizeParallax,
  hasParallax,
  patchParallaxShader,
  installParallax,
  setMaterialParallax,
} from './parallax.js';

export {
  MATERIAL_KEY,
  createMaterial,
  createMaterialLibrary,
  buildMaterials,
  materialNameOf,
  applyMaterials,
  setMaterial,
} from './materials.js';
