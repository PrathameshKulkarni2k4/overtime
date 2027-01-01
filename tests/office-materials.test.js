/**
 * M8: the office surface palette.
 *
 * The owner saw brick walls in an office building and called it out. These
 * tests are what "the wall is paint, not masonry" means in numbers: no courses,
 * no joints, a shallow relief, and — for the ceiling — a panel that glows
 * without a light per panel.
 *
 * Nothing here reads a pixel off a screen (there is no WebGL in the test
 * runner): every assertion is on the generated fields and the material objects.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';

import { MATERIALS, MATERIAL_NAMES, PALETTE, materialSpec } from '../src/art/palette.js';
import {
  SAMPLERS,
  SAMPLER_NAMES,
  EMISSIVE_SAMPLERS,
  EMISSIVE_SAMPLER_NAMES,
  orangePeel,
  carpetTileGrid,
  vinylSheet,
  lightPanel,
  brickCourses,
  tileGrid,
  weavePattern,
} from '../src/art/patterns.js';
import {
  TEXTURE_SIZES,
  HEIGHT_SIZE,
  sampleField,
  sampleRecipe,
  buildEmissiveMap,
  createTextureSet,
} from '../src/art/textures.js';
import { createMaterialLibrary } from '../src/art/materials.js';

const SMALL = { scale: 1 / 16 };

/** The materials the world worker asks for by name. */
const OFFICE_NAMES = ['plaster', 'dado', 'glass', 'ceilingPanel', 'metal', 'carpetTile', 'laminate', 'vinyl'];

/** The min and max of a field. */
function extent(values) {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < values.length; i++) {
    if (values[i] < min) min = values[i];
    if (values[i] > max) max = values[i];
  }
  return { min, max, spread: max - min };
}

/* ------------------------------------------------------- 1. the wall is paint */

describe('the wall is paint, not masonry (M8)', () => {
  it('drops the brick courses from the plaster recipe', () => {
    // A brick wall has courses: sample a grid, and the rows that sit on a
    // course boundary (y = k/8) are far lower than the rows across the middle
    // of a brick (y = (k + 0.5)/8). Compare the old pattern with the new one.
    const courseStep = (fn, opts) => {
      const out = [0, 0];
      let onJoint = 0;
      let onFace = 0;
      let count = 0;
      for (let k = 0; k < 8; k++) {
        for (let i = 0; i < 64; i++) {
          fn((i + 0.5) / 64, k / 8, out, opts);
          onJoint += out[0];
          fn((i + 0.5) / 64, (k + 0.5) / 8, out, opts);
          onFace += out[0];
          count++;
        }
      }
      return (onFace - onJoint) / count;
    };
    const brick = { rows: 8, cols: 4, mortar: 0.006, bevel: 0.018 };
    expect(courseStep(brickCourses, brick), 'the brick pattern had courses').toBeGreaterThan(0.3);
    // The plaster has no such step: a course boundary reads like any other row.
    expect(Math.abs(courseStep(SAMPLERS.plaster, {})), 'no courses on the wall').toBeLessThan(0.05);
    // Nor does it have the half-brick stagger of the odd courses: the two
    // half-tiles of the wall are the same wall.
    const out = [0, 0];
    SAMPLERS.plaster(0.25, 0, out);
    const a = out[0];
    SAMPLERS.plaster(0.75, 0, out);
    expect(Math.abs(out[0] - a), 'the wall does not stagger').toBeLessThan(0.2);
  });

  it('has no deep joints anywhere on the wall or the dado', () => {
    // A brick wall and a routed dado panel both dip to about zero in a joint.
    // Paint does not: the whole field stays up off the floor.
    for (const name of ['plaster', 'dado']) {
      const { height } = sampleField(name, 96);
      const { min, spread } = extent(height);
      expect(min, `${name} never drops into a joint`).toBeGreaterThan(0.15);
      expect(spread, `${name} still has a height field to march through`).toBeGreaterThan(0.3);
    }
    // For contrast: the mineral ceiling tile still has grout that does dip.
    const ceiling = extent(sampleField('ceiling', 96).height);
    expect(ceiling.min).toBeLessThan(0.15);
  });

  it('keeps the wall relief shallow: paint is not masonry', () => {
    // The orange peel is subtle by design: the height field still spans a good
    // part of 0..1, but the slope the normal map is built from is a fraction of
    // the old brick wall's.
    const peel = [0, 0];
    let min = 1;
    let max = 0;
    for (let i = 0; i < 256; i++) {
      orangePeel(i / 256, 0.31, peel, { period: 72, seed: 21 });
      min = Math.min(min, peel[0]);
      max = Math.max(max, peel[0]);
    }
    expect(max - min, 'the film is not a flat plane').toBeGreaterThan(0.2);
    // The dimple is small against the film: the orange peel is a texture, not a
    // landscape. Compare the fine term alone to the whole range.
    let fine = 0;
    for (let i = 0; i < 512; i++) {
      orangePeel(i / 512, 0.31, peel, { period: 72, seed: 21 });
      fine = Math.max(fine, Math.abs(peel[0] - 0.5));
    }
    expect(fine, 'the peel stays inside a narrow band').toBeLessThan(0.45);

    // And the plaster's own normal map is the flattest of the walls and floors.
    const tilt = (name) => {
      const { height, size } = sampleField(name, 64);
      let sum = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = height[y * size + ((x + 1) % size)] - height[y * size + ((x - 1 + size) % size)];
          const dy = height[((y + 1) % size) * size + x] - height[((y - 1 + size) % size) * size + x];
          sum += Math.hypot(dx, dy);
        }
      }
      return sum / (size * size);
    };
    expect(tilt('plaster'), 'the wall is smoother than the floor').toBeLessThan(tilt('carpet'));
    expect(tilt('plaster'), 'the wall is smoother than the ceiling tiles').toBeLessThan(tilt('ceiling'));
  });

  it('still offers the stone pattern for a floor theme that wants it', () => {
    // brickCourses is not used by any material any more, but it is still there
    // for a floor whose theme asks for masonry, and it still tiles.
    expect(typeof brickCourses).toBe('function');
    const a = [0, 0];
    const b = [0, 0];
    let worst = 0;
    for (let i = 0; i < 37; i++) {
      const t = i / 37;
      brickCourses(0, t, a, { rows: 8, cols: 4 });
      brickCourses(1, t, b, { rows: 8, cols: 4 });
      worst = Math.max(worst, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
      brickCourses(t, 0, a, { rows: 8, cols: 4 });
      brickCourses(t, 1, b, { rows: 8, cols: 4 });
      worst = Math.max(worst, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
    }
    expect(worst).toBeLessThan(1e-12);
    // No material is brick any more.
    expect(MATERIAL_NAMES).not.toContain('brick');
    expect(MATERIAL_NAMES).not.toContain('stone');
  });

  it('paints the dado darker than the wall', () => {
    const lum = (c) => 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255);
    expect(lum(materialSpec('dado').color)).toBeLessThan(lum(materialSpec('plaster').color));
    expect(materialSpec('dado').roughness).toBeLessThan(materialSpec('plaster').roughness);
  });
});

/* ------------------------------------------------- 2. the new office materials */

describe('the office materials the world asks for by name (M8)', () => {
  it('has every one of them in the library, with all four maps', () => {
    for (const name of OFFICE_NAMES) {
      expect(MATERIAL_NAMES, name).toContain(name);
      const spec = materialSpec(name);
      expect(typeof spec.textureSet, `${name} texture set`).toBe('string');
      expect(SAMPLER_NAMES, `${name} sampler`).toContain(spec.textureSet);
    }
    const library = createMaterialLibrary(SMALL);
    for (const name of OFFICE_NAMES) {
      const material = library.get(name);
      expect(material?.isMeshStandardMaterial, `${name} material`).toBe(true);
      expect(material.map?.isDataTexture, `${name} colour map`).toBe(true);
      expect(material.normalMap?.isDataTexture, `${name} normal map`).toBe(true);
      expect(material.roughnessMap?.isDataTexture, `${name} roughness map`).toBe(true);
      expect(material.userData.heightMap?.isDataTexture, `${name} height map`).toBe(true);
    }
  });

  it('keeps the texture budget: 512 px height maps and the book sizes', () => {
    expect(HEIGHT_SIZE).toBe(512);
    expect(TEXTURE_SIZES).toEqual({ color: 1024, roughness: 512, normal: 512 });
    // The new materials take the same sizes as the old ones, and no more maps:
    // a colour map, a roughness map, a normal map and a height map.
    for (const name of MATERIAL_NAMES) {
      const set = createTextureSet(name, SMALL);
      expect(set.sizes, `${name} sizes`).toEqual({ color: 64, roughness: 32, normal: 32 });
      expect(set.heightSize, `${name} height size`).toBe(32);
      const maps = ['map', 'roughnessMap', 'normalMap', 'heightMap'].filter((k) => set[k]);
      expect(maps, `${name} maps`).toEqual(['map', 'roughnessMap', 'normalMap', 'heightMap']);
    }
  });

  it('makes the glass a tinted, transparent partition', () => {
    const glass = materialSpec('glass');
    expect(glass.transparent).toBe(true);
    expect(glass.opacity).toBeLessThan(0.5);
    expect(glass.opacity).toBeGreaterThan(0.05);
    expect(glass.roughness).toBeLessThan(0.15);
    // Tinted, not white: the glass carries a colour and it is not the lamp white.
    expect(glass.color).not.toBe(0xffffff);
    expect(glass.color).not.toBe(PALETTE.torch);
    expect(glass.color).toBe(PALETTE.glassTint);
    // Very subtle: the surface is nearly flat, so the normal map stays gentle.
    expect(glass.normalScale).toBeLessThan(1);
    const tilt = buildEmissiveMap; // (keeps the import list honest)
    expect(typeof tilt).toBe('function');
    const library = createMaterialLibrary(SMALL);
    expect(library.get('glass').depthWrite).toBe(false);
    expect(library.get('glass').transparent).toBe(true);
  });

  it('makes the metal brushed steel for the lift', () => {
    const metal = materialSpec('metal');
    expect(metal.color).toBe(PALETTE.steel);
    expect(metal.metalness).toBe(0.9);
    expect(metal.roughness).toBeLessThan(0.5);
    // The brush runs along x: the field changes faster across the brush.
    const out = [0, 0];
    let alongX = 0;
    let alongY = 0;
    for (let i = 0; i < 200; i++) {
      SAMPLERS.metal(i / 200, 0.4, out);
      const x = out[0];
      SAMPLERS.metal((i + 1) / 200, 0.4, out);
      alongX += Math.abs(out[0] - x);
      SAMPLERS.metal(0.4, i / 200, out);
      const y = out[0];
      SAMPLERS.metal(0.4, (i + 1) / 200, out);
      alongY += Math.abs(out[0] - y);
    }
    expect(alongY).toBeGreaterThan(alongX);
  });

  it('makes the carpet tile a grid with a faint seam, not a weave', () => {
    // The seam: lower on the tile boundary than in the middle of a tile.
    const out = [0, 0];
    carpetTileGrid(0, 0.5, out, { cells: 4, seam: 0.0035, bevel: 0.007, depth: 0.6 });
    const onSeam = out[0];
    carpetTileGrid(0.125, 0.125, out, { cells: 4, seam: 0.0035, bevel: 0.007, depth: 0.6 });
    const inTile = out[0];
    expect(inTile - onSeam, 'the seam dips').toBeGreaterThan(0.2);
    expect(onSeam, 'but it is a butt joint, not a grout line').toBeGreaterThan(0.2);
    // The seam is faint in the shade: the tile face still carries the tone.
    carpetTileGrid(0, 0.5, out, { cells: 4 });
    expect(out[1]).toBeLessThan(0.3);

    // The tiles are laid quarter-turned: neighbouring tiles differ in tone or
    // in the way their nap runs, so the floor is not one flat sheet.
    const tones = new Set();
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        carpetTileGrid((i + 0.5) / 4, (j + 0.5) / 4, out, { cells: 4, tone: 0.2 });
        tones.add(Math.round(out[1] * 100));
      }
    }
    expect(tones.size).toBeGreaterThan(4);

    // And the material is not the weave: the carpet tile is a 4 x 4 grid of
    // tiles, so the seam sits on every quarter of the map and the middle of a
    // tile is higher. The weave carpet has no such grid.
    const gridStep = (name) => {
      const size = 128;
      const { height } = sampleField(name, size);
      const away = (u) => Math.min(u * 4 - Math.floor(u * 4), 1 - (u * 4 - Math.floor(u * 4))) / 4;
      let onSeam = 0;
      let seamCount = 0;
      let onFace = 0;
      let faceCount = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const u = (x + 0.5) / size;
          const v = (y + 0.5) / size;
          const d = Math.min(away(u), away(v));
          const h = height[y * size + x];
          if (d < 0.004) {
            onSeam += h;
            seamCount++;
          } else if (d > 0.02) {
            onFace += h;
            faceCount++;
          }
        }
      }
      return onFace / faceCount - onSeam / seamCount;
    };
    expect(gridStep('carpetTile'), 'the tile seams sit on the grid').toBeGreaterThan(0.05);
    expect(Math.abs(gridStep('carpet')), 'the weave has no grid').toBeLessThan(0.05);
  });

  it('makes the vinyl a pale, smooth floor with welded seams', () => {
    const vinyl = materialSpec('vinyl');
    const lum = (c) => 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255);
    expect(lum(vinyl.color), 'the vinyl is pale').toBeGreaterThan(150);
    // Semi-gloss: harder and glossier than the carpet beside it.
    expect(vinyl.roughness).toBeLessThan(materialSpec('carpetTile').roughness);
    expect(vinyl.roughness).toBeLessThan(0.6);
    // The seam is a hairline: two sheets across the map.
    const out = [0, 0];
    vinylSheet(0, 0.5, out, { cells: 2, seam: 0.002, bevel: 0.006 });
    const onSeam = out[0];
    vinylSheet(0.25, 0.25, out, { cells: 2, seam: 0.002, bevel: 0.006 });
    const onSheet = out[0];
    expect(onSheet - onSeam, 'the welded seam is shallow').toBeLessThan(0.4);
    expect(onSheet - onSeam, 'but the seam is there').toBeGreaterThan(0.02);
    // A floor: it has a height field, but a smooth one.
    const { spread } = extent(sampleField('vinyl', 96).height);
    expect(spread).toBeGreaterThan(0.3);
  });

  it('gives the laminate desk a veneer that reads as wood, not as a flat panel', () => {
    const spec = materialSpec('laminate');
    // A veneer under a satin lacquer: glossier than the wall, matte next to the
    // steel, and warmer than anything else in the office.
    expect(spec.roughness).toBeLessThan(materialSpec('plaster').roughness);
    expect(spec.roughness).toBeGreaterThan(materialSpec('metal').roughness);
    const r = (spec.color >> 16) & 255;
    const b = spec.color & 255;
    expect(r, 'the veneer is warm').toBeGreaterThan(b);
    // Growth rings: the height bands and comes back as the grain is crossed.
    const out = [0, 0];
    let crossings = 0;
    let previous = null;
    for (let i = 0; i < 512; i++) {
      SAMPLERS.laminate(0.37, i / 512, out);
      if (previous !== null && Math.sign(out[0] - 0.45) !== Math.sign(previous - 0.45)) crossings++;
      previous = out[0];
    }
    expect(crossings).toBeGreaterThan(8);
  });
});

/* -------------------------------------------------------- 3. the glowing panel */

describe('the ceiling light panel (M8)', () => {
  it('is the one material with a glow recipe, and it has an emissive map', () => {
    expect(EMISSIVE_SAMPLER_NAMES).toEqual(['ceilingPanel']);
    for (const name of MATERIAL_NAMES) {
      const set = createTextureSet(name, SMALL);
      if (name === 'ceilingPanel') {
        expect(set.emissiveMap?.isDataTexture, 'the panel glows').toBe(true);
        expect(set.emissiveMap.image.width).toBe(32);
        expect(set.emissiveMap.image.height).toBe(32);
        // A colour, so it is colour-managed, and it tiles like the rest.
        expect(set.emissiveMap.colorSpace).toBe(THREE.SRGBColorSpace);
        expect(set.emissiveMap.wrapS).toBe(THREE.RepeatWrapping);
        expect(set.emissiveMap.wrapT).toBe(THREE.RepeatWrapping);
        expect(set.emissiveMap.name).toBe('ceilingPanel.emissive');
      } else {
        expect(set.emissiveMap, `${name} makes no light`).toBeNull();
      }
    }
  });

  it('is a bright diffuser in a dark frame', () => {
    const glow = sampleRecipe(EMISSIVE_SAMPLERS.ceilingPanel, 64).height;
    const { min, max } = extent(glow);
    expect(min, 'the frame is dark').toBeLessThan(0.02);
    expect(max, 'the diffuser is bright').toBeGreaterThan(0.8);
    // Most of the panel is lit: the diffuser is bigger than the frame.
    let lit = 0;
    for (let i = 0; i < glow.length; i++) if (glow[i] > 0.5) lit++;
    expect(lit / glow.length).toBeGreaterThan(0.6);
    // The prismatic lines are in there: the diffuser is not a flat fill.
    let stripes = 0;
    const out = [0, 0];
    let previous = null;
    for (let i = 0; i < 400; i++) {
      lightPanel(i / 400, 0.5, out, { frame: 0.07, edge: 0.022, prism: 10 });
      if (previous !== null && Math.sign(out[0] - previous) !== 0) stripes++;
      previous = out[0];
    }
    expect(stripes, 'the diffuser has prism lines').toBeGreaterThan(4);
  });

  it('wires the glow onto the material, so no light is needed per panel', () => {
    const library = createMaterialLibrary(SMALL);
    const panel = library.get('ceilingPanel');
    const spec = materialSpec('ceilingPanel');
    expect(spec.emissive).toBe(PALETTE.panelLight);
    expect(spec.emissiveIntensity).toBeGreaterThan(0);
    expect(panel.emissive.getHex()).toBe(spec.emissive);
    expect(panel.emissiveIntensity).toBe(spec.emissiveIntensity);
    expect(panel.emissiveMap?.isDataTexture).toBe(true);
    expect(panel.map?.isDataTexture).toBe(true);
    // It is a light source in the material, not a lamp in the scene.
    expect(panel.isMeshStandardMaterial).toBe(true);
    // Every other material stays dark: the ceiling tiles themselves do not glow.
    for (const name of MATERIAL_NAMES) {
      if (name === 'ceilingPanel') continue;
      const material = library.get(name);
      expect(material.emissive.getHex(), `${name} emissive`).toBe(0x000000);
      expect(material.emissiveMap, `${name} emissive map`).toBeNull();
    }
    // Reviving the library re-marks the glow with the rest of the maps.
    const before = panel.emissiveMap.version;
    library.revive();
    expect(panel.emissiveMap.version).toBe(before + 1);
  });

  it('keeps the glow recipe wrapping at the tile edge', () => {
    const a = [0, 0];
    const b = [0, 0];
    let worst = 0;
    for (let i = 0; i < 37; i++) {
      const t = i / 37;
      EMISSIVE_SAMPLERS.ceilingPanel(0, t, a);
      EMISSIVE_SAMPLERS.ceilingPanel(1, t, b);
      worst = Math.max(worst, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
      EMISSIVE_SAMPLERS.ceilingPanel(t, 0, a);
      EMISSIVE_SAMPLERS.ceilingPanel(t, 1, b);
      worst = Math.max(worst, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
    }
    expect(worst).toBeLessThan(1e-9);
  });

  it('is a bright, off-white panel: the light the ceiling gives back', () => {
    const spec = materialSpec('ceilingPanel');
    const lum = (c) => 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255);
    expect(lum(spec.color)).toBeGreaterThan(200);
    // Bright, and not a colour cast: a light panel is white, not green or blue.
    const r = (spec.color >> 16) & 255;
    const g = (spec.color >> 8) & 255;
    const b = spec.color & 255;
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(60);
    expect(spec.metalness).toBe(0);
    expect(spec.transparent).toBe(false);
  });
});

/* ----------------------------------------------- 4. the new patterns tile too */

describe('the new patterns wrap at the tile edge (M8)', () => {
  const PATTERNS = { orangePeel, carpetTileGrid, vinylSheet, lightPanel };

  it('has no seam error in either axis', () => {
    const a = [0, 0];
    const b = [0, 0];
    for (const [name, fn] of Object.entries(PATTERNS)) {
      let worst = 0;
      for (let i = 0; i < 37; i++) {
        const t = i / 37;
        fn(0, t, a);
        fn(1, t, b);
        worst = Math.max(worst, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
        fn(t, 0, a);
        fn(t, 1, b);
        worst = Math.max(worst, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
      }
      expect(worst, `${name} seam error`).toBeLessThan(1e-12);
    }
  });

  it('stays inside 0..1 everywhere on the tile', () => {
    const out = [0, 0];
    for (const [name, fn] of Object.entries(PATTERNS)) {
      for (let i = 0; i < 48; i++) {
        for (let j = 0; j < 48; j++) {
          fn(i / 48, j / 48, out);
          expect(out[0], `${name} height at ${i},${j}`).toBeGreaterThanOrEqual(0);
          expect(out[0], `${name} height at ${i},${j}`).toBeLessThanOrEqual(1);
          expect(out[1], `${name} shade at ${i},${j}`).toBeGreaterThanOrEqual(0);
          expect(out[1], `${name} shade at ${i},${j}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('leaves no seam step in the sampled height field of any new material', () => {
    for (const name of ['plaster', 'dado', 'ceilingPanel', 'carpetTile', 'vinyl']) {
      const size = 128;
      const { height } = sampleField(name, size);
      let seamX = 0;
      let innerX = 0;
      let seamY = 0;
      let innerY = 0;
      for (let y = 0; y < size; y++) {
        seamX = Math.max(seamX, Math.abs(height[y * size] - height[y * size + size - 1]));
        for (let x = 1; x < size; x++) {
          innerX = Math.max(innerX, Math.abs(height[y * size + x] - height[y * size + x - 1]));
        }
      }
      for (let x = 0; x < size; x++) {
        seamY = Math.max(seamY, Math.abs(height[x] - height[(size - 1) * size + x]));
        for (let y = 1; y < size; y++) {
          innerY = Math.max(innerY, Math.abs(height[y * size + x] - height[(y - 1) * size + x]));
        }
      }
      expect(seamX, `${name} x seam`).toBeLessThanOrEqual(innerX);
      expect(seamY, `${name} y seam`).toBeLessThanOrEqual(innerY);
    }
  });

  it('keeps the samplers and the material list in the same order', () => {
    expect(SAMPLER_NAMES).toEqual([...MATERIAL_NAMES]);
    for (const name of MATERIAL_NAMES) {
      expect(SAMPLERS[materialSpec(name).textureSet], `${name} has a recipe`).toBeTypeOf('function');
    }
    // And every sampler is still a material's recipe: nothing left over.
    expect(Object.keys(SAMPLERS).sort()).toEqual([...MATERIAL_NAMES].sort());
  });
});

/* ------------------------------------------------- 5. nothing regressed */

describe('the rest of the library is unchanged by the office pass (M8)', () => {
  let library;
  beforeAll(() => {
    library = createMaterialLibrary(SMALL);
  });

  it('still gives every material a colour, a normal and a height map', () => {
    for (const name of MATERIAL_NAMES) {
      const material = library.get(name);
      expect(material.map?.isDataTexture, `${name}`).toBe(true);
      expect(material.normalMap?.isDataTexture, `${name}`).toBe(true);
      expect(material.userData.heightMap?.isDataTexture, `${name}`).toBe(true);
      expect(material.roughnessMap?.isDataTexture, `${name}`).toBe(true);
    }
  });

  it('keeps the ceiling tiles, the weave carpet and the paper as they were', () => {
    // The three surfaces the office pass did not touch still read as themselves.
    const out = [0, 0];
    tileGrid(0, 0.5, out, { cells: 4, grout: 0.012, bevel: 0.024 });
    expect(out[0], 'grout in the ceiling grid').toBeLessThan(0.05);
    weavePattern(0.31, 0.31, out, { cols: 44, rows: 44 });
    expect(out[0], 'the weave still has loops').toBeGreaterThan(0.4);
    expect(materialSpec('ceiling').colorName).toBe('torch');
    expect(materialSpec('paper').colorName).toBe('paper');
  });

  it('still lists every material as a standard material with a name', () => {
    expect(library.names).toEqual([...MATERIAL_NAMES]);
    for (const spec of MATERIALS) {
      const material = library.get(spec.name);
      expect(material.isMeshStandardMaterial, spec.name).toBe(true);
      expect(material.userData.materialName).toBe(spec.name);
    }
  });
});
