/**
 * The art module's public face (M4).
 *
 * The wiring needs two calls:
 *
 *   import { createMaterialLibrary, applyMaterials } from './art/index.js';
 *
 *   const library = createMaterialLibrary();   // once, before the first floor
 *   applyMaterials(scene, library);            // after a floor is built
 *
 * Everything else is exported so the tests, the tools and the renderer can
 * read the palette, the noise and the texture sizes.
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
  SAMPLERS,
  SAMPLER_NAMES,
} from './noise.js';

export {
  TEXTURE_SIZES,
  hasDOM,
  sampleField,
  heightToNormal,
  channels,
  buildColorMap,
  buildRoughnessMap,
  buildNormalMap,
  createDataTexture,
  createTextureSet,
  createTextureSets,
  disposeTextureSet,
} from './textures.js';

export {
  MATERIAL_KEY,
  createMaterial,
  createMaterialLibrary,
  buildMaterials,
  materialNameOf,
  applyMaterials,
  setMaterial,
} from './materials.js';
