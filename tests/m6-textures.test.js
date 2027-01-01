import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';

import { MATERIALS, MATERIAL_NAMES, MATERIAL_BY_NAME, materialSpec } from '../src/art/palette.js';
import { clamp01, valueNoise, fbm } from '../src/art/noise.js';
import {
  brickCourses,
  tileGrid,
  weavePattern,
  panelSeams,
  brushedMetal,
  woodGrain,
  paperFelt,
  SAMPLERS,
  SAMPLER_NAMES,
} from '../src/art/patterns.js';
import {
  TEXTURE_SIZES,
  HEIGHT_SIZE,
  sampleField,
  buildHeightMap,
  buildNormalMap,
  buildRoughnessMap,
  createTextureSet,
  disposeTextureSet,
} from '../src/art/textures.js';
import {
  PARALLAX_MATERIALS,
  PARALLAX_DEFAULTS,
  PARALLAX_MIN_STEPS,
  PARALLAX_MAX_STEPS,
  PARALLAX_MAX_STRENGTH,
  PARALLAX_PARS,
  PARALLAX_BODY,
  normalizeParallax,
  hasParallax,
  patchParallaxShader,
  setMaterialParallax,
} from '../src/art/parallax.js';
import { createMaterialLibrary } from '../src/art/materials.js';

/* ------------------------------------------------------------- helpers */

// Same trick as materials.test.js: the full code path at 1/16 the size, so the
// suite stays quick.
const SMALL = { scale: 1 / 16 };

/** A shader object shaped like the one three hands to onBeforeCompile. */
function physicalShader() {
  return {
    uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.physical.uniforms),
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  };
}

/** Expand three's `#include <name>` the way WebGLProgram does. */
function resolveIncludes(source) {
  const pattern = /^[ \t]*#include +<([\w\d./]+)>/gm;
  return source.replace(pattern, (match, name) => resolveIncludes(THREE.ShaderChunk[name]));
}

/** Every uniform a shader source declares, by name. */
function declaredUniforms(source) {
  const names = new Set();
  for (const match of source.matchAll(/^\s*uniform\s+([A-Za-z_]\w*)\s+([^;]+);/gm)) {
    for (const part of match[2].split(',')) {
      names.add(part.trim().split('[')[0].trim().replace(/^.*\s/, ''));
    }
  }
  return names;
}

/* ------------------------------------------------------ 1. the height map */

describe('the height map (M6)', () => {
  it('is a 512 px tiling DataTexture on every one of the eight materials', () => {
    expect(HEIGHT_SIZE).toBe(512);
    // The three-map set the book fixes is untouched.
    expect(TEXTURE_SIZES).toEqual({ color: 1024, roughness: 512, normal: 512 });

    for (const name of MATERIAL_NAMES) {
      const set = createTextureSet(name, SMALL);
      const height = set.heightMap;
      expect(height?.isDataTexture, `${name} heightMap`).toBe(true);
      expect(height.image.width).toBe(32);
      expect(height.image.height).toBe(32);
      expect(height.image.data).toBeInstanceOf(Uint8Array);
      expect(height.image.data.length).toBe(32 * 32 * 4);
      expect(height.wrapS).toBe(THREE.RepeatWrapping);
      expect(height.wrapT).toBe(THREE.RepeatWrapping);
      expect(height.generateMipmaps).toBe(true);
      // A height is a number, not a colour: never colour-managed.
      expect(height.colorSpace).toBe(THREE.NoColorSpace);
      expect(height.name).toBe(`${name}.height`);
      // The three maps that were there before are still there.
      expect(set.map.isDataTexture).toBe(true);
      expect(set.roughnessMap.isDataTexture).toBe(true);
      expect(set.normalMap.isDataTexture).toBe(true);
      expect(set.heightSize).toBe(32);
    }
  });

  it('is built at the full 512 px when nothing is scaled down', () => {
    // One material is enough: they all take the same path.
    const set = createTextureSet('plaster');
    expect(set.heightMap.image.width).toBe(512);
    expect(set.heightMap.image.height).toBe(512);
    disposeTextureSet(set);
  });

  it('writes the height into every channel, with an opaque alpha', () => {
    for (const name of MATERIAL_NAMES) {
      const { data, size } = buildHeightMap(materialSpec(name), 24);
      for (let i = 0; i < size * size; i++) {
        const o = i * 4;
        expect(data[o], `${name} R=G at ${i}`).toBe(data[o + 1]);
        expect(data[o + 1], `${name} G=B at ${i}`).toBe(data[o + 2]);
        expect(data[o + 3], `${name} alpha at ${i}`).toBe(255);
      }
    }
  });

  it('uses the whole 0..255 range, so the shader has depth to march through', () => {
    for (const name of MATERIAL_NAMES) {
      const { data, size } = buildHeightMap(materialSpec(name), 64);
      let min = 255;
      let max = 0;
      for (let i = 0; i < size * size; i++) {
        if (data[i * 4] < min) min = data[i * 4];
        if (data[i * 4] > max) max = data[i * 4];
      }
      expect(min, `${name} height floor`).toBe(0);
      expect(max, `${name} height ceiling`).toBe(255);
    }
  });

  it('is the same height field the normal map is made from, not a second noise', () => {
    // Both maps encode the same shape, so the normal map's tilt has to point
    // the same way as the slope of the height map.
    for (const name of MATERIAL_NAMES) {
      const spec = materialSpec(name);
      const size = 32;
      const h = buildHeightMap(spec, size).data;
      const n = buildNormalMap(spec, size).data;
      let sum = 0;
      let count = 0;
      for (let y = 0; y < size; y++) {
        const up = ((y + 1) % size) * size;
        const down = ((y - 1 + size) % size) * size;
        for (let x = 0; x < size; x++) {
          const left = (x - 1 + size) % size;
          const right = (x + 1) % size;
          const dx = h[(y * size + right) * 4] - h[(y * size + left) * 4];
          const dy = h[(up + x) * 4] - h[(down + x) * 4];
          const nx = n[(y * size + x) * 4] - 128;
          const ny = n[(y * size + x) * 4 + 1] - 128;
          const grad = Math.hypot(dx, dy);
          const tilt = Math.hypot(nx, ny);
          if (grad < 8 || tilt < 2) continue;
          // A rising surface tilts the normal down the slope: (-dx, -dy).
          sum += (-dx * nx - dy * ny) / (grad * tilt);
          count++;
        }
      }
      expect(count, `${name} has slopes to compare`).toBeGreaterThan(50);
      expect(sum / count, `${name} height and normal agree`).toBeGreaterThan(0.9);
    }
  });

  it('hangs the height map on the material and revives it with the rest', () => {
    const library = createMaterialLibrary(SMALL);
    for (const name of MATERIAL_NAMES) {
      const material = library.get(name);
      expect(material.userData.heightMap?.isDataTexture, `${name}`).toBe(true);
      expect(material.userData.heightMap.name).toBe(`${name}.height`);
    }
    const material = library.get('carpet');
    const before = material.userData.heightMap.version;
    library.revive();
    expect(material.userData.heightMap.version).toBe(before + 1);
  });

  it('is freed with the rest of the texture set', () => {
    const set = createTextureSet('metal', SMALL);
    let freed = 0;
    set.heightMap.addEventListener('dispose', () => freed++);
    disposeTextureSet(set);
    expect(freed).toBe(1);
  });
});

/* --------------------------------------------------------- 2. the patterns */

const PATTERNS = { brickCourses, tileGrid, weavePattern, panelSeams, brushedMetal, woodGrain, paperFelt };

// A grid of sample points that avoids the exact edges, plus the edges themselves.
const GRID = [];
for (let i = 0; i < 37; i++) GRID.push(i / 37);

describe('the surface patterns (M6)', () => {
  it('is one recognisable pattern per material, not a wall of noise', () => {
    expect(Object.keys(PATTERNS)).toEqual([
      'brickCourses',
      'tileGrid',
      'weavePattern',
      'panelSeams',
      'brushedMetal',
      'woodGrain',
      'paperFelt',
    ]);
    expect(SAMPLER_NAMES).toEqual([...MATERIAL_NAMES]);
  });

  it('wraps exactly at the tile edge: the seam error is zero', () => {
    // Not "small" — the same number. Every pattern is a function of a
    // wrapping lattice, so x = 0 and x = 1 land on the same cell.
    const a = [0, 0];
    const b = [0, 0];
    for (const [name, fn] of Object.entries(PATTERNS)) {
      let worst = 0;
      for (const t of GRID) {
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

  it('wraps exactly for every material recipe too', () => {
    const a = [0, 0];
    const b = [0, 0];
    for (const [name, sampler] of Object.entries(SAMPLERS)) {
      let worst = 0;
      for (const t of GRID) {
        sampler(0, t, a);
        sampler(1, t, b);
        worst = Math.max(worst, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
        sampler(t, 0, a);
        sampler(t, 1, b);
        worst = Math.max(worst, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
      }
      expect(worst, `${name} recipe seam error`).toBeLessThan(1e-9);
    }
  });

  it('leaves no seam step in the sampled height field, in either axis', () => {
    // The whole 2D version of the wrap test: the jump across the edge is no
    // bigger than the biggest step inside the texture, on every row and column.
    for (const name of MATERIAL_NAMES) {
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

  it('brick courses: a recessed joint between raised, individually shaded bricks', () => {
    const out = [0, 0];
    // A joint sits on a course boundary, a face in the middle of a brick.
    brickCourses(0.25, 0, out, { rows: 8, cols: 4, mortar: 0.006, bevel: 0.018 });
    expect(out[0], 'height in the mortar').toBeLessThan(0.05);
    brickCourses(0.25, 0.0625, out, { rows: 8, cols: 4, mortar: 0.006, bevel: 0.018 });
    expect(out[0], 'height on the brick face').toBeGreaterThan(0.6);
    // Two bricks on the same course differ in tone: it is not a flat wall.
    // With four bricks across, the middle of each one is at a quarter.
    const tones = new Set();
    for (let i = 0; i < 4; i++) {
      brickCourses(i / 4, 0.0625, out, { rows: 8, cols: 4 });
      expect(out[0], `brick ${i} face`).toBeGreaterThan(0.6);
      tones.add(Math.round(out[1] * 100));
    }
    expect(tones.size).toBeGreaterThan(1);
    // The courses are staggered, so the odd rows sit half a brick along.
    const even = [0, 0];
    const odd = [0, 0];
    brickCourses(0, 0.0625, even, { rows: 8, cols: 4 });
    brickCourses(0, 0.1875, odd, { rows: 8, cols: 4 });
    expect(Math.abs(even[0] - odd[0])).toBeGreaterThan(0.3);
  });

  it('tile grid: grout in the joints, a face in the middle of every tile', () => {
    const out = [0, 0];
    tileGrid(0, 0.5, out, { cells: 4, grout: 0.012, bevel: 0.024 });
    expect(out[0], 'height in the grout').toBeLessThan(0.05);
    tileGrid(0.125, 0.125, out, { cells: 4, grout: 0.012, bevel: 0.024 });
    expect(out[0], 'height on the tile').toBeGreaterThan(0.7);
    // Every tile has its own tone.
    const tones = new Set();
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        tileGrid((i + 0.5) / 4, (j + 0.5) / 4, out, { cells: 4 });
        tones.add(Math.round(out[1] * 100));
      }
    }
    expect(tones.size).toBeGreaterThan(8);
  });

  it('weave: a field of loops, not a smooth mottle', () => {
    const out = [0, 0];
    let min = 1;
    let max = 0;
    for (let i = 0; i < 200; i++) {
      weavePattern(i / 200, 0.31, out, { cols: 44, rows: 44 });
      min = Math.min(min, out[0]);
      max = Math.max(max, out[0]);
    }
    expect(max - min, 'the pile has real relief').toBeGreaterThan(0.5);
    // The loops are a pattern: the height swings back and forth along x.
    let swings = 0;
    let previous = null;
    for (let i = 0; i < 400; i++) {
      weavePattern(i / 400, 0.31, out, { cols: 44, rows: 44 });
      if (previous !== null && Math.sign(out[0] - previous) !== Math.sign(previous - 0) && out[0] > 0.5) swings++;
      previous = out[0];
    }
    expect(swings).toBeGreaterThan(20);
  });

  it('panel seams: a deep joint and a raised panel face', () => {
    const out = [0, 0];
    panelSeams(0, 0.5, out, { cols: 2, rows: 2, seam: 0.007, chamfer: 0.022 });
    expect(out[0], 'height in the joint').toBeLessThan(0.05);
    panelSeams(0.25, 0.25, out, { cols: 2, rows: 2, seam: 0.007, chamfer: 0.022 });
    expect(out[0], 'height on the panel').toBeGreaterThan(0.7);
  });

  it('brushed metal: the ridges run along x, not across it', () => {
    const out = [0, 0];
    let alongX = 0;
    let alongY = 0;
    for (let i = 0; i < 200; i++) {
      brushedMetal(i / 200, 0.4, out, { lines: 6 });
      const x = out[0];
      brushedMetal(i / 200 + 1 / 200, 0.4, out, { lines: 6 });
      alongX += Math.abs(out[0] - x);
      brushedMetal(0.4, i / 200, out, { lines: 6 });
      const y = out[0];
      brushedMetal(0.4, i / 200 + 1 / 200, out, { lines: 6 });
      alongY += Math.abs(out[0] - y);
    }
    // A brushed finish changes far faster across the brush than along it.
    expect(alongY).toBeGreaterThan(alongX * 1.5);
  });

  it('laminate: growth rings, so the height bands and comes back', () => {
    const out = [0, 0];
    let min = 1;
    let max = 0;
    let crossings = 0;
    let previous = null;
    for (let i = 0; i < 512; i++) {
      woodGrain(0.37, i / 512, out, { rings: 14 });
      min = Math.min(min, out[0]);
      max = Math.max(max, out[0]);
      if (previous !== null && Math.sign(out[0] - 0.45) !== Math.sign(previous - 0.45)) crossings++;
      previous = out[0];
    }
    expect(max - min).toBeGreaterThan(0.25);
    // ~14 rings, so the mid-line is crossed about twice per ring.
    expect(crossings).toBeGreaterThan(14);
  });

  it('keeps every pattern inside 0..1, on a fine grid', () => {
    const out = [0, 0];
    for (const [name, fn] of Object.entries(PATTERNS)) {
      for (let i = 0; i < 64; i++) {
        for (let j = 0; j < 64; j++) {
          fn(i / 64, j / 64, out);
          expect(out[0], `${name} height at ${i},${j}`).toBeGreaterThanOrEqual(0);
          expect(out[0], `${name} height at ${i},${j}`).toBeLessThanOrEqual(1);
          expect(out[1], `${name} shade at ${i},${j}`).toBeGreaterThanOrEqual(0);
          expect(out[1], `${name} shade at ${i},${j}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('gives every material a height field that is patterned, not flat', () => {
    for (const name of MATERIAL_NAMES) {
      const { height, shade } = sampleField(name, 64);
      let hMin = 1;
      let hMax = 0;
      let sMin = 1;
      let sMax = 0;
      for (let i = 0; i < height.length; i++) {
        hMin = Math.min(hMin, height[i]);
        hMax = Math.max(hMax, height[i]);
        sMin = Math.min(sMin, shade[i]);
        sMax = Math.max(sMax, shade[i]);
      }
      expect(hMax - hMin, `${name} height spread`).toBeGreaterThan(0.3);
      // Glass is nearly flat by design, so its colour barely moves.
      expect(sMax - sMin, `${name} shade spread`).toBeGreaterThan(name === 'glass' ? 0.05 : 0.1);
    }
  });
});

/* -------------------------------------------- 3. normal and roughness maps */

describe('the normal and roughness maps (M6)', () => {
  it('raises the normal scale so the bump reads under a lamp', () => {
    for (const spec of MATERIALS) {
      expect(typeof spec.normalScale, `${spec.name} normalScale`).toBe('number');
      if (spec.name === 'glass') {
        expect(spec.normalScale).toBeLessThan(1);
      } else {
        expect(spec.normalScale, `${spec.name} normalScale`).toBeGreaterThan(1);
      }
      // The slope baked into the map was raised with it.
      expect(spec.normalStrength, `${spec.name} normalStrength`).toBeGreaterThanOrEqual(0.8);
    }
    // The scale is the number the material actually wears.
    const library = createMaterialLibrary(SMALL);
    for (const spec of MATERIALS) {
      expect(library.get(spec.name).normalScale.x).toBe(spec.normalScale);
      expect(library.get(spec.name).normalScale.y).toBe(spec.normalScale);
    }
  });

  it('bakes real tilt into every normal map', () => {
    for (const spec of MATERIALS) {
      const { data, size } = buildNormalMap(spec, 64);
      let tilt = 0;
      for (let i = 0; i < size * size; i++) {
        tilt += Math.hypot(data[i * 4] - 128, data[i * 4 + 1] - 128);
      }
      // How much the map tilts on average, in bytes off flat. A sheet of glass
      // and a sheet of vinyl are nearly flat; the carpet and the ceiling tiles
      // are not. M8: the wall is now painted plaster with an orange-peel film
      // instead of brick, so its floor dropped from 8 to 1.6 — the point of the
      // change was that the wall stops reading as masonry. The two new floors
      // are the carpet tile and the light panel.
      const floor = {
        glass: 0.5,
        vinyl: 0.8,
        paper: 1,
        dado: 1,
        ceilingPanel: 1.4,
        plaster: 1.6,
        metal: 2,
        carpetTile: 2,
        laminate: 3,
        ceiling: 6,
        carpet: 8,
      };
      expect(floor[spec.name], `${spec.name} has a floor`).toBeTypeOf('number');
      expect(tilt / (size * size), `${spec.name} mean tilt`).toBeGreaterThan(floor[spec.name]);
    }
  });

  it('carries variation in the roughness map, following the pattern', () => {
    for (const spec of MATERIALS) {
      const { data, size } = buildRoughnessMap(spec, 64);
      let min = 255;
      let max = 0;
      let sum = 0;
      for (let i = 0; i < size * size; i++) {
        const v = data[i * 4];
        min = Math.min(min, v);
        max = Math.max(max, v);
        sum += v;
      }
      const mean = sum / (size * size);
      let variance = 0;
      for (let i = 0; i < size * size; i++) variance += (data[i * 4] - mean) ** 2;
      const sd = Math.sqrt(variance / (size * size));
      expect(max - min, `${spec.name} roughness range`).toBeGreaterThan(8);
      expect(sd, `${spec.name} roughness spread`).toBeGreaterThan(2);
      // Still the material's own roughness, never more than 0.11 away.
      expect(min / 255).toBeGreaterThanOrEqual(spec.roughness - 0.11 - 1 / 255);
      expect(max / 255).toBeLessThanOrEqual(spec.roughness + 0.11 + 1 / 255);
    }
  });
});

/* --------------------------------------------------------- 4. the parallax */

describe('the parallax switch (M6)', () => {
  it('has the numbers the brief asks for: 8 to 16 steps, off is one flag', () => {
    expect(PARALLAX_DEFAULTS).toEqual({ enabled: true, strength: 1, steps: 12 });
    expect(PARALLAX_MIN_STEPS).toBe(4);
    expect(PARALLAX_MAX_STEPS).toBe(16);
    expect(PARALLAX_MAX_STRENGTH).toBe(2);
    // 12 steps sits inside the 8..16 band the brief allows.
    expect(PARALLAX_DEFAULTS.steps).toBeGreaterThanOrEqual(8);
    expect(PARALLAX_DEFAULTS.steps).toBeLessThanOrEqual(16);
  });

  it('is on the wall, the floor and the dado, and nowhere else', () => {
    expect(PARALLAX_MATERIALS).toEqual(['plaster', 'carpet', 'dado']);
    expect(hasParallax('plaster')).toBe(true);
    expect(hasParallax('carpet')).toBe(true);
    expect(hasParallax('dado')).toBe(true);
    for (const name of ['ceiling', 'laminate', 'metal', 'glass', 'paper']) {
      expect(hasParallax(name), name).toBe(false);
    }
  });

  it('clamps a config it is given, so a bad number cannot cost frames', () => {
    expect(normalizeParallax()).toEqual({ enabled: true, strength: 1, steps: 12 });
    expect(normalizeParallax({ steps: 999 }).steps).toBe(PARALLAX_MAX_STEPS);
    expect(normalizeParallax({ steps: 1 }).steps).toBe(PARALLAX_MIN_STEPS);
    expect(normalizeParallax({ steps: 9.6 }).steps).toBe(10);
    expect(normalizeParallax({ strength: -5 }).strength).toBe(0);
    expect(normalizeParallax({ strength: 99 }).strength).toBe(PARALLAX_MAX_STRENGTH);
    expect(normalizeParallax({ enabled: false }).enabled).toBe(false);
    expect(normalizeParallax({ enabled: 0 }).enabled).toBe(false);
    expect(normalizeParallax({ strength: NaN, steps: 'x' })).toEqual({
      enabled: true,
      strength: 1,
      steps: 12,
    });
  });
});

describe('the parallax shader patch (M6)', () => {
  let library;
  let material;

  beforeAll(() => {
    library = createMaterialLibrary(SMALL);
    material = library.get('plaster');
  });

  it('is installed on the wall, the floor and the dado, and on nothing else', () => {
    for (const name of MATERIAL_NAMES) {
      const record = library.get(name).userData.parallax;
      if (PARALLAX_MATERIALS.includes(name)) {
        expect(record.applied, `${name} applied`).toBe(true);
        expect(record.uniforms, `${name} uniforms`).toBeTruthy();
        expect(typeof library.get(name).onBeforeCompile, `${name} hook`).toBe('function');
      } else {
        expect(record.applied, `${name} not applied`).toBe(false);
        expect(record.uniforms, `${name} no uniforms`).toBeNull();
      }
    }
  });

  it('patches the standard material through onBeforeCompile, with no extra draw call', () => {
    const shader = physicalShader();
    const vertexBefore = shader.vertexShader;
    material.onBeforeCompile(shader);

    // Still the same standard material, still one mesh, one material.
    expect(material.isMeshStandardMaterial).toBe(true);
    expect(material.map.isDataTexture).toBe(true);
    expect(material.roughnessMap.isDataTexture).toBe(true);
    expect(material.normalMap.isDataTexture).toBe(true);
    // No new geometry, no new material slot, and the vertex shader is untouched.
    expect(shader.vertexShader).toBe(vertexBefore);
    expect(material.transparent).toBe(false);
    expect(material.depthWrite).toBe(true);
  });

  it('adds the height map and the two numbers as uniforms', () => {
    const shader = physicalShader();
    material.onBeforeCompile(shader);
    expect(shader.uniforms.heightMap.value).toBe(material.userData.heightMap);
    expect(shader.uniforms.parallaxStrength.value).toBe(
      PARALLAX_DEFAULTS.strength * materialSpec('plaster').parallaxDepth,
    );
    expect(shader.uniforms.parallaxSteps.value).toBe(PARALLAX_DEFAULTS.steps);
    expect(shader.uniforms.parallaxSteps.value).toBeGreaterThanOrEqual(8);
    expect(shader.uniforms.parallaxSteps.value).toBeLessThanOrEqual(16);
    // The uniforms on the shader are the ones the material keeps, so changing
    // the switch later is seen without a recompile.
    expect(shader.uniforms.parallaxStrength).toBe(material.userData.parallax.uniforms.parallaxStrength);
    expect(shader.uniforms.parallaxSteps).toBe(material.userData.parallax.uniforms.parallaxSteps);
  });

  it('marches the height map and re-points the colour, roughness and normal lookups', () => {
    const shader = physicalShader();
    material.onBeforeCompile(shader);
    const source = shader.fragmentShader;

    expect(source).toContain('#define PARALLAX_ENABLED');
    expect(source).toContain(PARALLAX_PARS.trim());
    expect(source).toContain(PARALLAX_BODY.trim());
    // The march itself: a height lookup, a bounded loop, a depth test.
    expect(source).toContain('texture2D( heightMap, pomUvCur ).r');
    expect(source).toMatch(/for \( int i = 0; i < PARALLAX_MAX_STEPS; i \+\+ \)/);
    expect(source).toContain('pomDepth >= pomBelow');
    expect(source).toContain('#define PARALLAX_MAX_STEPS 16');

    // The three lookups the material already makes now read the offset UV.
    expect(source).toContain('texture2D( map, parallaxUv )');
    expect(source).toContain('texture2D( roughnessMap, parallaxUv )');
    expect(source).toContain('texture2D( normalMap, parallaxUv )');
    expect(source).not.toContain('texture2D( map, vMapUv )');
    expect(source).not.toContain('texture2D( roughnessMap, vRoughnessMapUv )');
    expect(source).not.toContain('texture2D( normalMap, vNormalMapUv )');

    // Every chunk the patch rewrites was actually found and replaced.
    expect(source).not.toContain('#include <map_fragment>');
    expect(source).not.toContain('#include <roughnessmap_fragment>');
    expect(source).not.toContain('#include <normal_fragment_maps>');
    // ... and nothing else was left half-expanded.
    expect(resolveIncludes(source)).not.toContain('#include');
  });

  it('keeps the uniforms consistent, so the program still compiles', () => {
    const plain = physicalShader();
    const patched = physicalShader();
    material.onBeforeCompile(patched);

    const before = declaredUniforms(plain.fragmentShader);
    const after = declaredUniforms(patched.fragmentShader);
    // Exactly three uniforms added, all of them supplied by the patch.
    const added = [...after].filter((name) => !before.has(name)).sort();
    expect(added).toEqual(['heightMap', 'parallaxSteps', 'parallaxStrength']);
    // Every uniform the patched source declares has a value to bind.
    const unbound = [...after].filter((name) => !(name in patched.uniforms));
    expect(unbound).toEqual([]);
    // The three new ones are declared with the types the shader uses.
    expect(patched.fragmentShader).toContain('uniform sampler2D heightMap;');
    expect(patched.fragmentShader).toContain('uniform float parallaxStrength;');
    expect(patched.fragmentShader).toContain('uniform int parallaxSteps;');
    // The block structure is intact: braces and #ifdef/#endif balance.
    const opens = (patched.fragmentShader.match(/\{/g) ?? []).length;
    const closes = (patched.fragmentShader.match(/\}/g) ?? []).length;
    expect(opens).toBe(closes);
    const ifs = (patched.fragmentShader.match(/^\s*#(if|ifdef|ifndef)\b/gm) ?? []).length;
    const endifs = (patched.fragmentShader.match(/^\s*#endif/gm) ?? []).length;
    expect(ifs).toBe(endifs);
    // No uniform is declared twice.
    const names = [...patched.fragmentShader.matchAll(/^\s*uniform\s+[A-Za-z_]\w*\s+([^;]+);/gm)]
      .flatMap((m) => m[1].split(',').map((p) => p.trim().split('[')[0].trim().replace(/^.*\s/, '')));
    expect(new Set(names).size).toBe(names.length);
  });

  it('leaves the shader alone when the switch is off', () => {
    const off = createMaterialLibrary({ ...SMALL, parallax: { enabled: false } });
    for (const name of PARALLAX_MATERIALS) {
      const mat = off.get(name);
      expect(mat.userData.parallax.applied, name).toBe(false);
      const shader = physicalShader();
      const before = shader.fragmentShader;
      mat.onBeforeCompile(shader);
      expect(shader.fragmentShader).toBe(before);
      expect(shader.uniforms.heightMap).toBeUndefined();
      expect(mat.onBeforeCompile).toBeDefined();
    }
    // The height map is still there: only the march is off.
    expect(off.get('plaster').userData.heightMap.isDataTexture).toBe(true);
  });

  it('scales the material own depth by the strength, and never past the clamp', () => {
    const lib = createMaterialLibrary({ ...SMALL, parallax: { strength: 1, steps: 10 } });
    for (const name of PARALLAX_MATERIALS) {
      const record = lib.get(name).userData.parallax;
      expect(record.steps).toBe(10);
      expect(record.uniforms.parallaxSteps.value).toBe(10);
      expect(record.uniforms.parallaxStrength.value).toBeCloseTo(materialSpec(name).parallaxDepth, 12);
      expect(record.uniforms.parallaxStrength.value).toBeGreaterThan(0);
    }
    lib.setParallax({ strength: 0.5, steps: 8 });
    for (const name of PARALLAX_MATERIALS) {
      const record = lib.get(name).userData.parallax;
      expect(record.uniforms.parallaxStrength.value).toBeCloseTo(
        materialSpec(name).parallaxDepth * 0.5,
        12,
      );
      expect(record.uniforms.parallaxSteps.value).toBe(8);
    }
    lib.setParallax({ steps: 99, strength: 99 });
    for (const name of PARALLAX_MATERIALS) {
      const record = lib.get(name).userData.parallax;
      expect(record.uniforms.parallaxSteps.value).toBe(PARALLAX_MAX_STEPS);
      expect(record.uniforms.parallaxStrength.value).toBeCloseTo(
        materialSpec(name).parallaxDepth * PARALLAX_MAX_STRENGTH,
        12,
      );
    }
  });

  it('turns off and on again, asking three for a new program only when it flips', () => {
    const lib = createMaterialLibrary(SMALL);
    const mat = lib.get('carpet');
    const record = mat.userData.parallax;
    const keyOn = mat.customProgramCacheKey();
    const versionBefore = mat.version;

    // A depth change is a uniform value: no recompile.
    lib.setParallax({ steps: 6 });
    expect(mat.version).toBe(versionBefore);
    expect(record.uniforms.parallaxSteps.value).toBe(6);

    // Flipping the flag changes the program three picks.
    lib.setParallax({ enabled: false });
    expect(record.enabled).toBe(false);
    expect(record.applied).toBe(false);
    expect(mat.customProgramCacheKey()).not.toBe(keyOn);
    expect(mat.version).toBe(versionBefore + 1);
    const shader = physicalShader();
    const plain = shader.fragmentShader;
    mat.onBeforeCompile(shader);
    expect(shader.fragmentShader).toBe(plain);

    lib.setParallax({ enabled: true });
    expect(record.enabled).toBe(true);
    expect(record.applied).toBe(true);
    expect(mat.customProgramCacheKey()).toBe(keyOn);
    expect(mat.version).toBe(versionBefore + 2);
    const again = physicalShader();
    mat.onBeforeCompile(again);
    expect(again.fragmentShader).toContain('texture2D( map, parallaxUv )');
  });

  it('patches a shader on its own, without a material', () => {
    const shader = physicalShader();
    patchParallaxShader(shader, { heightTexture: 'h', strength: 0.05, steps: 9 });
    expect(shader.uniforms.heightMap.value).toBe('h');
    expect(shader.uniforms.parallaxStrength.value).toBe(0.05);
    expect(shader.uniforms.parallaxSteps.value).toBe(9);
    expect(shader.fragmentShader).toContain('texture2D( map, parallaxUv )');
    // The step count is clamped here too.
    const capped = physicalShader();
    patchParallaxShader(capped, { heightTexture: 'h', strength: 0.05, steps: 64 });
    expect(capped.uniforms.parallaxSteps.value).toBe(PARALLAX_MAX_STEPS);
    expect(capped.fragmentShader).toContain('#define PARALLAX_MAX_STEPS 16');
  });

  it('reports a material with no parallax record safely', () => {
    expect(setMaterialParallax({ userData: {} }, { enabled: false })).toBeNull();
    expect(setMaterialParallax(null)).toBeNull();
  });
});

/* ----------------------------------------------------------- 5. the library */

describe('the material library with the new maps (M6)', () => {
  it('still builds every material, each with four maps and a parallax record', () => {
    const library = createMaterialLibrary(SMALL);
    expect(library.names).toEqual(MATERIAL_NAMES);
    expect(library.parallax).toEqual({ enabled: true, strength: 1, steps: 12 });
    for (const name of MATERIAL_NAMES) {
      const material = library.get(name);
      expect(material.isMeshStandardMaterial, name).toBe(true);
      expect(material.userData.materialName).toBe(name);
      expect(material.userData.heightMap.isDataTexture, name).toBe(true);
      expect(material.userData.parallax, name).toBeTruthy();
    }
    expect(() => library.dispose()).not.toThrow();
  });

  it('builds the four maps at the right sizes, and the height map tiles', () => {
    const set = createTextureSet('ceiling', SMALL);
    expect(set.sizes).toEqual({ color: 64, roughness: 32, normal: 32 });
    expect(set.heightSize).toBe(32);
    for (const tex of [set.map, set.roughnessMap, set.normalMap, set.heightMap]) {
      expect(tex.wrapS).toBe(THREE.RepeatWrapping);
      expect(tex.wrapT).toBe(THREE.RepeatWrapping);
      expect(tex.isDataTexture).toBe(true);
    }
  });

  it('keeps the colour map on the palette colour and the pattern visible', () => {
    // The colour map still only moves within 0.84..1.12 of the palette colour,
    // but the paint film, the tiles and the seams show up inside that band.
    const spec = materialSpec('plaster');
    const library = createMaterialLibrary(SMALL);
    const material = library.get('plaster');
    const data = material.map.image.data;
    let min = 255;
    let max = 0;
    for (let i = 0; i < data.length; i += 4) {
      min = Math.min(min, data[i]);
      max = Math.max(max, data[i]);
    }
    const r = (spec.color >> 16) & 255;
    expect(min).toBeGreaterThanOrEqual(Math.floor(r * 0.84) - 1);
    expect(max).toBeLessThanOrEqual(Math.min(255, Math.ceil(r * 1.12) + 1));
    expect(max - min).toBeGreaterThan(10);
  });
});

/* ------------------------------------------------------- 6. the noise is intact */

describe('the noise the patterns are built on (M6)', () => {
  it('is unchanged where the patterns use it', () => {
    // valueNoise and fbm still wrap and still stay in range: the patterns
    // depend on both, and so did the maps before them.
    expect(clamp01(1.5)).toBe(1);
    for (let i = 0; i < 16; i++) {
      const t = i / 16;
      expect(valueNoise(t, 0, 6, 3)).toBeCloseTo(valueNoise(t, 1, 6, 3), 12);
      expect(valueNoise(0, t, 6, 3)).toBeCloseTo(valueNoise(1, t, 6, 3), 12);
      expect(fbm(t, 0.3, { period: 4, octaves: 3, seed: 9 })).toBeGreaterThanOrEqual(0);
      expect(fbm(t, 0.3, { period: 4, octaves: 3, seed: 9 })).toBeLessThanOrEqual(1);
    }
  });
});
