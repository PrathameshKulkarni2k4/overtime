/**
 * The Overtime palette and the eight-material list (M4, the look).
 *
 * Everything the art pass draws from lives here: the eight colours of the
 * design book and the eight materials, and no more. Each material carries its
 * colour, roughness, metalness, whether it is transparent, and the name of the
 * texture set that gives it a colour map, a roughness map and a normal map.
 *
 * No image file is shipped: every map is generated from the noise functions in
 * ./noise.js by ./textures.js (see docs: DESIGN.md 12, Art direction).
 *
 * This file is plain data. It imports nothing and touches no DOM, so the tests
 * and the generator can read it in node.
 */

/** The eight colours of the palette, as 0xRRGGBB numbers. */
export const PALETTE = Object.freeze({
  void: 0x05070a,
  wall: 0x8c97a3,
  dado: 0x3b4652,
  carpet: 0x2a2f36,
  lamp: 0xffe2b0,
  torch: 0xe8eef5,
  alert: 0xa63a2b,
  paper: 0xe9e6e0,
});

/** The same eight colours as CSS hex strings, for the HUD and the tests. */
export const PALETTE_HEX = Object.freeze({
  void: '#05070A',
  wall: '#8C97A3',
  dado: '#3B4652',
  carpet: '#2A2F36',
  lamp: '#FFE2B0',
  torch: '#E8EEF5',
  alert: '#A63A2B',
  paper: '#E9E6E0',
});

/** The palette keys, in book order. */
export const PALETTE_NAMES = Object.freeze(Object.keys(PALETTE));

/** The three maps a texture set carries. */
export const TEXTURE_MAPS = Object.freeze(['map', 'roughnessMap', 'normalMap']);

/**
 * The eight materials. `color` is always one of the eight palette entries and
 * `colorName` says which one, so a test can prove it.
 *
 * `textureSet` names the pattern recipe in ./patterns.js that builds this
 * material's four maps (colour, roughness, normal and height).
 *
 * `normalStrength` scales the height field before it is turned into a normal
 * map (1 = the recipe's own scale) — the slope, baked into the map.
 * `normalScale` is the multiplier the material puts on that normal map at draw
 * time. Both were raised in M6: the bump has to read under a single lamp from
 * across a dark room, and a normal map that is nearly flat reads as a decal.
 *
 * `parallaxDepth` is how deep the surface is, in tile units, when the parallax
 * occlusion shader marches through the height map at strength 1. Only the
 * wall, the floor and the dado have one (see ./parallax.js); the rest are 0.
 *
 * Notes on the mapping that the book leaves open:
 *  - suspended ceiling tiles are off-white, so they take `paper`;
 *  - the laminate desk and the dado panel share the dark grey-blue `dado`,
 *    and brushed metal and painted plaster share the light `wall` grey-blue:
 *    they are told apart by roughness, metalness and their normal maps;
 *  - glass takes the cold `torch` white and is the one transparent material;
 *  - `void`, `lamp` and `alert` are for the background, the lamps and the
 *    Manager, not for a surface, so no material uses them.
 */
export const MATERIALS = Object.freeze([
  Object.freeze({
    name: 'carpet',
    label: 'office carpet',
    colorName: 'carpet',
    color: PALETTE.carpet,
    roughness: 0.98,
    metalness: 0,
    transparent: false,
    opacity: 1,
    textureSet: 'carpet',
    normalStrength: 2.4,
    normalScale: 1.6,
    parallaxDepth: 0.018,
  }),
  Object.freeze({
    name: 'plaster',
    label: 'painted plaster',
    colorName: 'wall',
    color: PALETTE.wall,
    roughness: 0.92,
    metalness: 0,
    transparent: false,
    opacity: 1,
    textureSet: 'plaster',
    normalStrength: 2.6,
    normalScale: 1.9,
    parallaxDepth: 0.038,
  }),
  Object.freeze({
    name: 'dado',
    label: 'dado panel',
    colorName: 'dado',
    color: PALETTE.dado,
    roughness: 0.72,
    metalness: 0,
    transparent: false,
    opacity: 1,
    textureSet: 'dado',
    normalStrength: 2.8,
    normalScale: 2.1,
    parallaxDepth: 0.052,
  }),
  Object.freeze({
    name: 'ceiling',
    label: 'suspended ceiling',
    // v1.0.1 item 8: off-white tiles read brown under the sodium lamps. The
    // ceiling takes the cool torch white instead of the warm paper tone; wall
    // grey was tried first and came out nearly black (the hemisphere light
    // gives a downward-facing surface its dark ground colour).
    colorName: 'torch',
    color: PALETTE.torch,
    roughness: 0.95,
    metalness: 0,
    transparent: false,
    opacity: 1,
    textureSet: 'ceiling',
    normalStrength: 2.4,
    normalScale: 1.7,
    parallaxDepth: 0,
  }),
  Object.freeze({
    name: 'laminate',
    label: 'laminate desk',
    colorName: 'dado',
    color: PALETTE.dado,
    roughness: 0.55,
    metalness: 0,
    transparent: false,
    opacity: 1,
    textureSet: 'laminate',
    normalStrength: 2.0,
    normalScale: 1.4,
    parallaxDepth: 0,
  }),
  Object.freeze({
    name: 'metal',
    label: 'brushed metal',
    colorName: 'wall',
    color: PALETTE.wall,
    roughness: 0.35,
    metalness: 0.9,
    transparent: false,
    opacity: 1,
    textureSet: 'metal',
    normalStrength: 1.6,
    normalScale: 1.3,
    parallaxDepth: 0,
  }),
  Object.freeze({
    name: 'glass',
    label: 'glass',
    colorName: 'torch',
    color: PALETTE.torch,
    roughness: 0.08,
    metalness: 0,
    transparent: true,
    opacity: 0.28,
    textureSet: 'glass',
    normalStrength: 0.8,
    normalScale: 0.8,
    parallaxDepth: 0,
  }),
  Object.freeze({
    name: 'paper',
    label: 'paper',
    colorName: 'paper',
    color: PALETTE.paper,
    roughness: 0.86,
    metalness: 0,
    transparent: false,
    opacity: 1,
    textureSet: 'paper',
    normalStrength: 1.2,
    normalScale: 1.15,
    parallaxDepth: 0,
  }),
]);

/** The eight material names, in book order. */
export const MATERIAL_NAMES = Object.freeze(MATERIALS.map((m) => m.name));

/** Material name -> its spec. */
export const MATERIAL_BY_NAME = Object.freeze(
  Object.fromEntries(MATERIALS.map((m) => [m.name, m])),
);

/** Texture set name -> the material that uses it. */
export const TEXTURE_SETS = Object.freeze(
  Object.fromEntries(MATERIALS.map((m) => [m.textureSet, m.name])),
);

/**
 * @param {string} name a material name
 * @returns {boolean} whether the library has it
 */
export function isMaterialName(name) {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(MATERIAL_BY_NAME, name);
}

/**
 * @param {string} name a material name
 * @returns {object} its spec; throws if there is no such material
 */
export function materialSpec(name) {
  const spec = MATERIAL_BY_NAME[name];
  if (!spec) {
    throw new Error(`unknown material "${name}" (known: ${MATERIAL_NAMES.join(', ')})`);
  }
  return spec;
}
