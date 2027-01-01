/**
 * The Overtime palette and the material library (M4, the look; M8, the office
 * surfaces).
 *
 * Everything the art pass draws from lives here: the colours of the design book
 * (plus the office surface tones), the material list, and no more. Each
 * material carries its colour, roughness, metalness, whether it is transparent,
 * and the name of the texture set that gives it a colour map, a roughness map,
 * a normal map and a height map — plus an emissive map for the one material
 * that makes its own light.
 *
 * No image file is shipped: every map is generated from the noise functions in
 * ./noise.js by ./textures.js (see docs: DESIGN.md 12, Art direction).
 *
 * This file is plain data. It imports nothing and touches no DOM, so the tests
 * and the generator can read it in node.
 */

/**
 * The eight colours of the design book, plus the office surface tones the
 * material pass needs, as 0xRRGGBB numbers.
 *
 * The first eight are the book's and are unchanged: they are the colours the
 * lamps, the torch, the alert and the paper are drawn from. The five after
 * them are the surfaces of a corporate office at night — cool grey steel, a
 * green-grey carpet, a pale vinyl floor, tinted partition glass, the off-white
 * of a lit ceiling panel — and one warm veneer for the desks.
 */
export const PALETTE = Object.freeze({
  void: 0x05070a,
  wall: 0x8c97a3,
  dado: 0x3b4652,
  carpet: 0x2a2f36,
  lamp: 0xffe2b0,
  torch: 0xe8eef5,
  alert: 0xa63a2b,
  paper: 0xe9e6e0,
  // --- the office surfaces (M8) -------------------------------------------
  /** Cool steel: the lift doors, the door frames, the trunking. */
  steel: 0x7c8791,
  /** Tinted partition glass: a cool green-blue, never clear white. */
  glassTint: 0xa9bcc2,
  /** Green-grey carpet: the floor of the open-plan office. */
  carpetGreen: 0x3c4a42,
  /** Pale vinyl: the corridor and the lift lobby. */
  vinyl: 0xb3babd,
  /** The diffuser of a ceiling light panel, at night. */
  panelLight: 0xfff3d6,
  /** Mid-oak veneer under a satin lacquer: the desks. */
  veneer: 0x8d7150,
});

/** The same colours as CSS hex strings, for the HUD and the tests. */
export const PALETTE_HEX = Object.freeze({
  void: '#05070A',
  wall: '#8C97A3',
  dado: '#3B4652',
  carpet: '#2A2F36',
  lamp: '#FFE2B0',
  torch: '#E8EEF5',
  alert: '#A63A2B',
  paper: '#E9E6E0',
  steel: '#7C8791',
  glassTint: '#A9BCC2',
  carpetGreen: '#3C4A42',
  vinyl: '#B3BABD',
  panelLight: '#FFF3D6',
  veneer: '#8D7150',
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
 * `emissive` is the colour a surface makes its own light with, and
 * `emissiveIntensity` how hard. Only the ceiling light panel has one: the glow
 * is a material property and an emissive map, so a ceiling full of panels costs
 * no lights at all.
 *
 * Notes on the mapping that the book leaves open:
 *  - suspended ceiling tiles are off-white, so they take `torch`;
 *  - the laminate desk takes the warm `veneer`, the lift the cool `steel`, the
 *    partition glass the tinted `glassTint`;
 *  - `void`, `lamp` and `alert` are for the background, the lamps and the
 *    Manager, not for a surface, so no material uses them.
 *
 * M8 (the office surface pass) replaced the brick-and-block wall with painted
 * plaster, turned the routed dado into painted dado, gave the floor carpet
 * tiles and the corridor vinyl, and added the ceiling light panel. The order
 * here is the order of the samplers in ./patterns.js, which a test pins.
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
    label: 'painted plaster wall',
    // Painted plaster: an orange-peel paint film over a flat wall. No courses,
    // no joints — the shallow relief is the point, so the normal strength and
    // the parallax depth are both well down on the brick wall's.
    colorName: 'wall',
    color: PALETTE.wall,
    roughness: 0.9,
    metalness: 0,
    transparent: false,
    opacity: 1,
    textureSet: 'plaster',
    normalStrength: 2.2,
    normalScale: 1.5,
    parallaxDepth: 0.014,
  }),
  Object.freeze({
    name: 'dado',
    label: 'painted dado',
    // The darker band of wipeable paint below the plaster. Semi-gloss, so it
    // sits a little under the wall's roughness and catches the lamp.
    colorName: 'dado',
    color: PALETTE.dado,
    roughness: 0.72,
    metalness: 0,
    transparent: false,
    opacity: 1,
    textureSet: 'dado',
    normalStrength: 1.8,
    normalScale: 1.35,
    parallaxDepth: 0.012,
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
    // A mid-oak veneer under a satin lacquer: glossier than the wall, so the
    // desk catches a lamp rather than swallowing it.
    colorName: 'veneer',
    color: PALETTE.veneer,
    roughness: 0.42,
    metalness: 0,
    transparent: false,
    opacity: 1,
    textureSet: 'laminate',
    normalStrength: 1.8,
    normalScale: 1.45,
    parallaxDepth: 0,
  }),
  Object.freeze({
    name: 'metal',
    label: 'brushed steel',
    // The lift doors, the frames, the trunking: cool steel at 0.9 metalness.
    colorName: 'steel',
    color: PALETTE.steel,
    roughness: 0.32,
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
    label: 'partition glass',
    // Office partition glass: tinted, very nearly flat, and the one material
    // that is see-through.
    colorName: 'glassTint',
    color: PALETTE.glassTint,
    roughness: 0.06,
    metalness: 0,
    transparent: true,
    opacity: 0.22,
    textureSet: 'glass',
    normalStrength: 0.8,
    normalScale: 0.7,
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
  Object.freeze({
    name: 'ceilingPanel',
    label: 'ceiling light panel',
    // The troffer: an aluminium frame around a prismatic diffuser that makes
    // its own light. The glow is an emissive colour and an emissive map, so a
    // ceiling of them needs no light per panel.
    colorName: 'panelLight',
    color: PALETTE.panelLight,
    roughness: 0.62,
    metalness: 0,
    transparent: false,
    opacity: 1,
    textureSet: 'ceilingPanel',
    normalStrength: 1.2,
    normalScale: 1.1,
    parallaxDepth: 0,
    emissiveName: 'panelLight',
    emissive: PALETTE.panelLight,
    emissiveIntensity: 1.15,
  }),
  Object.freeze({
    name: 'carpetTile',
    label: 'carpet tile',
    // The open-plan floor: carpet tiles with a faint butt seam between them
    // instead of the tufted weave of `carpet`.
    colorName: 'carpetGreen',
    color: PALETTE.carpetGreen,
    roughness: 0.9,
    metalness: 0,
    transparent: false,
    opacity: 1,
    textureSet: 'carpetTile',
    normalStrength: 2.6,
    normalScale: 1.6,
    parallaxDepth: 0,
  }),
  Object.freeze({
    name: 'vinyl',
    label: 'vinyl floor',
    // The corridor and the lift lobby: a pale sheet vinyl with welded seams,
    // semi-gloss, so it reads brighter and harder than the carpet.
    colorName: 'vinyl',
    color: PALETTE.vinyl,
    roughness: 0.42,
    metalness: 0,
    transparent: false,
    opacity: 1,
    textureSet: 'vinyl',
    normalStrength: 1.4,
    normalScale: 1.2,
    parallaxDepth: 0,
  }),
]);

/** The material names, in library order. */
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
