import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';

import {
  PALETTE,
  PALETTE_HEX,
  PALETTE_NAMES,
  MATERIALS,
  MATERIAL_NAMES,
  MATERIAL_BY_NAME,
  isMaterialName,
  materialSpec,
} from '../src/art/palette.js';

import {
  clamp01,
  wrapIndex,
  hash2i,
  valueNoise,
  fbm,
  fibreNoise,
  rollerNoise,
  gridNoise,
  scratchNoise,
} from '../src/art/noise.js';

import { SAMPLERS } from '../src/art/patterns.js';

import {
  TEXTURE_SIZES,
  hasDOM,
  sampleField,
  heightToNormal,
  buildColorMap,
  buildRoughnessMap,
  buildNormalMap,
  createDataTexture,
  createTextureSet,
  disposeTextureSet,
} from '../src/art/textures.js';

import {
  MATERIAL_KEY,
  createMaterialLibrary,
  applyMaterials,
  materialNameOf,
  setMaterial,
} from '../src/art/materials.js';

/* ------------------------------------------------------------- helpers */

// A 64 / 32 / 32 library: the same code path as the full 1024 / 512 / 512 set,
// sixteen times smaller, so the whole suite stays under a second.
const SMALL = { scale: 1 / 16 };

const hex = (n) => `#${n.toString(16).padStart(6, '0').toUpperCase()}`;

/* ------------------------------------------------------------- palette */

describe('the palette', () => {
  it('keeps the eight colours of the design book, and adds the office surfaces', () => {
    // The book's eight are unchanged: nothing that draws a lamp, a torch, an
    // alert or a page may move.
    expect(PALETTE).toMatchObject({
      void: 0x05070a,
      wall: 0x8c97a3,
      dado: 0x3b4652,
      carpet: 0x2a2f36,
      lamp: 0xffe2b0,
      torch: 0xe8eef5,
      alert: 0xa63a2b,
      paper: 0xe9e6e0,
    });
    expect(PALETTE_NAMES.slice(0, 8)).toEqual([
      'void',
      'wall',
      'dado',
      'carpet',
      'lamp',
      'torch',
      'alert',
      'paper',
    ]);
    // M8: the surfaces of a corporate office at night.
    for (const name of ['steel', 'glassTint', 'carpetGreen', 'vinyl', 'panelLight', 'veneer']) {
      expect(PALETTE_NAMES, `${name} is in the palette`).toContain(name);
    }
    expect(Object.keys(PALETTE_HEX)).toEqual(PALETTE_NAMES);
  });

  it('is all cool greys, a green-grey carpet and an off-white ceiling', () => {
    // A corporate office at night: no saturated colour anywhere in the set.
    const lum = (c) => 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255);
    const sat = (c) => {
      const r = (c >> 16) & 255;
      const g = (c >> 8) & 255;
      const b = c & 255;
      return Math.max(r, g, b) - Math.min(r, g, b);
    };
    expect(sat(PALETTE.carpetGreen), 'the carpet is grey, not green').toBeLessThan(30);
    expect(((PALETTE.carpetGreen >> 8) & 255)).toBeGreaterThan(PALETTE.carpetGreen & 255);
    expect(lum(PALETTE.vinyl), 'the vinyl floor is pale').toBeGreaterThan(150);
    expect(lum(PALETTE.panelLight), 'the light panel is near white').toBeGreaterThan(200);
    expect(lum(PALETTE.steel)).toBeLessThan(lum(PALETTE.vinyl));
    expect(sat(PALETTE.glassTint), 'the glass is a tint, not a colour').toBeLessThan(40);
  });

  it('gives every palette colour the same hex in both tables', () => {
    for (const name of PALETTE_NAMES) {
      expect(PALETTE_HEX[name]).toBe(hex(PALETTE[name]));
    }
  });
});

describe('the material list', () => {
  it('has the eight book materials and the three office surfaces', () => {
    expect(MATERIAL_NAMES).toEqual([
      'carpet',
      'plaster',
      'dado',
      'ceiling',
      'laminate',
      'metal',
      'glass',
      'paper',
      'ceilingPanel',
      'carpetTile',
      'vinyl',
    ]);
    expect(MATERIALS).toHaveLength(MATERIAL_NAMES.length);
    expect(Object.keys(MATERIAL_BY_NAME)).toHaveLength(MATERIAL_NAMES.length);
    // Every name a material is asked for by is a name the library has.
    for (const name of ['glass', 'ceilingPanel', 'metal', 'carpetTile', 'laminate', 'vinyl']) {
      expect(isMaterialName(name), name).toBe(true);
    }
  });

  it('draws every material colour from the palette', () => {
    const values = Object.values(PALETTE);
    for (const spec of MATERIALS) {
      expect(values).toContain(spec.color);
      expect(PALETTE[spec.colorName]).toBe(spec.color);
      expect(PALETTE_NAMES).toContain(spec.colorName);
    }
  });

  it('gives each material a colour, a roughness and a texture set', () => {
    for (const spec of MATERIALS) {
      expect(typeof spec.color).toBe('number');
      expect(typeof spec.roughness).toBe('number');
      expect(spec.roughness).toBeGreaterThanOrEqual(0);
      expect(spec.roughness).toBeLessThanOrEqual(1);
      expect(typeof spec.metalness).toBe('number');
      expect(spec.metalness).toBeGreaterThanOrEqual(0);
      expect(spec.metalness).toBeLessThanOrEqual(1);
      expect(typeof spec.transparent).toBe('boolean');
      expect(typeof spec.textureSet).toBe('string');
      // Every texture set it names has a noise recipe behind it.
      expect(Object.keys(SAMPLERS)).toContain(spec.textureSet);
    }
  });

  it('is metal at 0.9 metalness, glass transparent, and only those', () => {
    expect(MATERIAL_BY_NAME.metal.metalness).toBe(0.9);
    expect(MATERIAL_BY_NAME.glass.transparent).toBe(true);
    expect(MATERIAL_BY_NAME.glass.opacity).toBeLessThan(1);
    for (const spec of MATERIALS) {
      if (spec.name !== 'glass') expect(spec.transparent).toBe(false);
      if (spec.name !== 'metal') expect(spec.metalness).toBe(0);
    }
  });

  it('looks a material up by name and rejects a name it does not know', () => {
    expect(isMaterialName('carpet')).toBe(true);
    expect(isMaterialName('marble')).toBe(false);
    expect(isMaterialName(undefined)).toBe(false);
    expect(materialSpec('metal').color).toBe(PALETTE.steel);
    expect(() => materialSpec('marble')).toThrow(/unknown material/);
  });
});

/* ---------------------------------------------------------------- noise */

const NOISE = {
  valueNoise: (x, y) => valueNoise(x, y, 6, 3),
  fbm: (x, y) => fbm(x, y, { period: 4, octaves: 4, seed: 3 }),
  fibreNoise: (x, y) => fibreNoise(x, y, { period: 64, seed: 3 }),
  rollerNoise: (x, y) => rollerNoise(x, y, { period: 6, seed: 3 }),
  gridNoise: (x, y) => gridNoise(x, y, { cells: 4, seed: 3 }),
  scratchNoise: (x, y) => scratchNoise(x, y, { lines: 5, seed: 3 }),
};

const SAMPLES = [];
for (let i = 0; i < 24; i++) {
  for (let j = 0; j < 24; j++) SAMPLES.push([i / 24, j / 24]);
}

describe('the noise functions', () => {
  it('are deterministic: the same arguments give the same number', () => {
    for (const [name, fn] of Object.entries(NOISE)) {
      for (const [x, y] of SAMPLES.slice(0, 40)) {
        const a = fn(x, y);
        const b = fn(x, y);
        expect(a, `${name}(${x}, ${y})`).toBe(b);
      }
    }
  });

  it('stay in 0..1 everywhere on the tile', () => {
    for (const [name, fn] of Object.entries(NOISE)) {
      for (const [x, y] of SAMPLES) {
        const v = fn(x, y);
        expect(v, `${name}(${x}, ${y})`).toBeGreaterThanOrEqual(0);
        expect(v, `${name}(${x}, ${y})`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('wrap at the texture edge: x = 0 is x = 1, and y = 0 is y = 1', () => {
    for (const [name, fn] of Object.entries(NOISE)) {
      for (let i = 0; i < 24; i++) {
        const t = i / 24;
        expect(fn(t, 0), `${name} y wrap at ${t}`).toBeCloseTo(fn(t, 1), 12);
        expect(fn(0, t), `${name} x wrap at ${t}`).toBeCloseTo(fn(1, t), 12);
      }
    }
  });

  it('is not the same field for a different seed', () => {
    const a = valueNoise(0.37, 0.61, 6, 1);
    const b = valueNoise(0.37, 0.61, 6, 2);
    expect(a).not.toBe(b);
    const c = fbm(0.37, 0.61, { period: 4, octaves: 4, seed: 1 });
    const d = fbm(0.37, 0.61, { period: 4, octaves: 4, seed: 2 });
    expect(c).not.toBe(d);
  });

  it('actually varies across the tile: none of them is a constant', () => {
    for (const [name, fn] of Object.entries(NOISE)) {
      let min = Infinity;
      let max = -Infinity;
      for (const [x, y] of SAMPLES) {
        const v = fn(x, y);
        if (v < min) min = v;
        if (v > max) max = v;
      }
      expect(max - min, `${name} spread`).toBeGreaterThan(0.05);
    }
  });

  it('folds the period into the lattice, so an integer period tiles exactly', () => {
    // A period of 1 means one cell across the tile: the value is constant in x.
    const a = valueNoise(0.1, 0.5, 1, 0);
    const b = valueNoise(0.9, 0.5, 1, 0);
    expect(a).toBe(b);
    // wrapIndex and hash2i are the two pieces under it.
    expect(wrapIndex(-1, 4)).toBe(3);
    expect(wrapIndex(4, 4)).toBe(0);
    expect(wrapIndex(9, 4)).toBe(1);
    const h = hash2i(7, -3, 5);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThan(1);
    expect(h).toBe(hash2i(7, -3, 5));
    expect(clamp01(-2)).toBe(0);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(0.25)).toBe(0.25);
  });

  it('grid noise is 0 in the seam and about 1 inside a tile', () => {
    const seam = gridNoise(0, 0.5, { cells: 4, seam: 0.05 });
    expect(seam).toBe(0);
    const inside = gridNoise(0.125, 0.125, { cells: 4, seam: 0.05, tileShade: 0 });
    expect(inside).toBeCloseTo(1, 6);
    // Four cells across: the seam falls on every quarter, and nowhere else.
    for (let c = 1; c < 4; c++) expect(gridNoise(c / 4, 0.3, { cells: 4 })).toBe(0);
    expect(gridNoise(0.25, 0.25, { cells: 4 })).toBe(0);
  });

  it('scratch noise puts thin ridges in the field, and they tile', () => {
    let hits = 0;
    for (let i = 0; i < 200; i++) {
      if (scratchNoise(0.13, i / 200, { lines: 5, sharpness: 8 }) > 0.5) hits++;
    }
    expect(hits).toBeGreaterThan(0);
    expect(hits).toBeLessThan(200);
  });

  it('every texture set has a sampler, and every sampler stays in range', () => {
    expect(Object.keys(SAMPLERS).sort()).toEqual([...MATERIAL_NAMES].sort());
    const out = [0, 0];
    for (const [name, sampler] of Object.entries(SAMPLERS)) {
      for (const [x, y] of SAMPLES) {
        sampler(x, y, out);
        expect(out[0], `${name} height at ${x},${y}`).toBeGreaterThanOrEqual(0);
        expect(out[0], `${name} height at ${x},${y}`).toBeLessThanOrEqual(1);
        expect(out[1], `${name} shade at ${x},${y}`).toBeGreaterThanOrEqual(0);
        expect(out[1], `${name} shade at ${x},${y}`).toBeLessThanOrEqual(1);
      }
    }
  });
});

/* ------------------------------------------------------------ the maps */

describe('the normal map', () => {
  it('leaves a flat height field pointing straight up: (128, 128, 255)', () => {
    const size = 8;
    const flat = new Float32Array(size * size).fill(0.5);
    const normal = heightToNormal(flat, size, 1);
    for (let i = 0; i < size * size; i++) {
      expect([normal[i * 4], normal[i * 4 + 1], normal[i * 4 + 2], normal[i * 4 + 3]]).toEqual([
        128, 128, 255, 255,
      ]);
    }
  });

  it('tilts a ramp the right way and keeps every normal a unit vector', () => {
    const size = 16;
    const ramp = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) ramp[y * size + x] = x / size;
    }
    const normal = heightToNormal(ramp, size, 1);
    // Height rises with x, so the normal leans towards -x: R below 128, G at 128.
    const i = (size * 4 + 4) * 4;
    expect(normal[i]).toBeLessThan(128);
    expect(normal[i + 1]).toBe(128);
    expect(normal[i + 2]).toBeGreaterThan(240);

    for (let p = 0; p < size * size; p++) {
      const nx = normal[p * 4] / 127.5 - 1;
      const ny = normal[p * 4 + 1] / 127.5 - 1;
      const nz = normal[p * 4 + 2] / 127.5 - 1;
      expect(Math.sqrt(nx * nx + ny * ny + nz * nz)).toBeCloseTo(1, 1);
      expect(normal[p * 4 + 2]).toBeGreaterThanOrEqual(128);
    }
  });

  it('is derived from the height field, not from a second noise', () => {
    const size = 16;
    const a = new Float32Array(size * size).fill(0.5);
    const b = new Float32Array(size * size).fill(0.5);
    // One bump in the middle of b, and only there.
    b[8 * size + 8] = 1;
    const na = heightToNormal(a, size, 1);
    const nb = heightToNormal(b, size, 1);
    let changed = 0;
    for (let p = 0; p < size * size; p++) {
      if (na[p * 4] !== nb[p * 4] || na[p * 4 + 1] !== nb[p * 4 + 1]) changed++;
    }
    // The bump tilts its four neighbours and nothing else.
    expect(changed).toBe(4);
  });

  it('reads its neighbours across the edge, so the map tiles', () => {
    const size = 32;
    // A height field that is periodic in x: a sine, one wavelength per tile.
    const wave = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        wave[y * size + x] = 0.5 + 0.25 * Math.sin((2 * Math.PI * x) / size);
      }
    }
    const normal = heightToNormal(wave, size, 1);
    const tilt = (x) => normal[(4 * size + x) * 4] - 128;

    // Column 0 uses column size-1 as its left neighbour, so its slope is the
    // slope the surface really has there: close to column 1's, not a jump.
    expect(Math.abs(tilt(0) - tilt(1))).toBeLessThan(4);
    // A clamped (non-wrapping) normal map would have had no slope at all here.
    expect(Math.abs(tilt(0))).toBeGreaterThan(4);
  });
});

describe('the generated maps', () => {
  it('builds a colour map, a roughness map and a normal map per material', () => {
    for (const name of MATERIAL_NAMES) {
      const set = createTextureSet(name, SMALL);
      expect(set.map.isDataTexture).toBe(true);
      expect(set.roughnessMap.isDataTexture).toBe(true);
      expect(set.normalMap.isDataTexture).toBe(true);
      expect(set.sizes).toEqual({ color: 64, roughness: 32, normal: 32 });
      expect(set.map.image.width).toBe(64);
      expect(set.roughnessMap.image.width).toBe(32);
      expect(set.normalMap.image.width).toBe(32);
    }
  });

  it('fixes the book sizes: colour 1024, roughness 512, normal 512', () => {
    expect(TEXTURE_SIZES).toEqual({ color: 1024, roughness: 512, normal: 512 });
  });

  it('wraps every map, so the texture tiles', () => {
    for (const name of MATERIAL_NAMES) {
      const texture = createTextureSet(name, SMALL).map;
      expect(texture.wrapS).toBe(THREE.RepeatWrapping);
      expect(texture.wrapT).toBe(THREE.RepeatWrapping);
      expect(texture.generateMipmaps).toBe(true);
    }
  });

  it('makes the height field continuous across the seam', () => {
    for (const name of MATERIAL_NAMES) {
      const { height, size } = sampleField(name, 64);
      let seam = 0;
      let inner = 0;
      for (let y = 0; y < size; y++) {
        seam = Math.max(seam, Math.abs(height[y * size] - height[y * size + size - 1]));
        inner = Math.max(inner, Math.abs(height[y * size + 1] - height[y * size]));
      }
      // The jump from the last column back to the first is no bigger than an
      // ordinary step inside the texture: the edge is not a visible line.
      expect(seam, `${name} seam`).toBeLessThanOrEqual(inner * 1.5 + 1e-6);
      expect(inner, `${name} has relief`).toBeGreaterThan(0);
    }
  });

  it('keeps the colour map on the material palette colour', () => {
    for (const spec of MATERIALS) {
      const { data, size } = buildColorMap(spec, 32);
      expect(data.length).toBe(size * size * 4);
      const [r, g, b] = [(spec.color >> 16) & 255, (spec.color >> 8) & 255, spec.color & 255];
      const low = [r, g, b].map((c) => Math.floor(c * 0.84) - 1);
      const high = [r, g, b].map((c) => Math.min(255, Math.ceil(c * 1.12) + 1));
      let flat = true;
      const first = [data[0], data[1], data[2]];
      for (let i = 0; i < size * size; i++) {
        const px = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
        expect(data[i * 4 + 3]).toBe(255);
        for (let c = 0; c < 3; c++) {
          expect(px[c], `${spec.name} channel ${c} at ${i}`).toBeGreaterThanOrEqual(low[c]);
          expect(px[c], `${spec.name} channel ${c} at ${i}`).toBeLessThanOrEqual(high[c]);
        }
        if (px[0] !== first[0] || px[1] !== first[1] || px[2] !== first[2]) flat = false;
      }
      expect(flat, `${spec.name} colour map is not a flat fill`).toBe(false);
    }
  });

  it('keeps the roughness map around the material roughness, in grey', () => {
    for (const spec of MATERIALS) {
      const { data, size } = buildRoughnessMap(spec, 32);
      const lo = Math.round((spec.roughness - 0.11) * 255) - 1;
      const hi = Math.round((spec.roughness + 0.11) * 255) + 1;
      for (let i = 0; i < size * size; i++) {
        const [r, g, b, a] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3]];
        expect(r).toBe(g);
        expect(g).toBe(b);
        expect(a).toBe(255);
        expect(r).toBeGreaterThanOrEqual(lo);
        expect(r).toBeLessThanOrEqual(hi);
      }
    }
  });

  it('gives every material real relief in its normal map', () => {
    for (const spec of MATERIALS) {
      const { data, size } = buildNormalMap(spec, 32);
      let varies = false;
      for (let i = 0; i < size * size; i++) {
        expect(data[i * 4 + 2]).toBeGreaterThanOrEqual(128);
        if (data[i * 4] !== 128 || data[i * 4 + 1] !== 128) varies = true;
      }
      expect(varies, `${spec.name} normal map is not flat`).toBe(true);
    }
  });

  it('tags the colour map as sRGB and the data maps as linear', () => {
    const set = createTextureSet('carpet', SMALL);
    expect(set.map.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(set.roughnessMap.colorSpace).toBe(THREE.NoColorSpace);
    expect(set.normalMap.colorSpace).toBe(THREE.NoColorSpace);
    expect(set.map.format).toBe(THREE.RGBAFormat);
    expect(set.map.image.data).toBeInstanceOf(Uint8Array);
  });

  it('rejects a texture set it does not know', () => {
    expect(() => createTextureSet('marble')).toThrow(/unknown material/);
    expect(() => sampleField('marble', 8)).toThrow(/unknown texture set/);
  });

  it('wraps raw bytes in a tiling DataTexture', () => {
    const texture = createDataTexture(new Uint8Array(4 * 4 * 4).fill(128), 4, { name: 'x' });
    expect(texture.isDataTexture).toBe(true);
    expect(texture.wrapS).toBe(THREE.RepeatWrapping);
    expect(texture.wrapT).toBe(THREE.RepeatWrapping);
    expect(texture.image.width).toBe(4);
    expect(texture.name).toBe('x');
    expect(() => disposeTextureSet({ map: texture })).not.toThrow();
    expect(() => disposeTextureSet(null)).not.toThrow();
  });
});

/* --------------------------------------------------------- no DOM, node */

describe('in node, with no DOM', () => {
  it('has no document, and says so', () => {
    expect(typeof document).toBe('undefined');
    expect(hasDOM()).toBe(false);
  });

  it('builds a texture set without a document', () => {
    const set = createTextureSet('plaster', SMALL);
    expect(set.map.image.data.length).toBe(64 * 64 * 4);
    expect(set.normalMap.image.data.length).toBe(32 * 32 * 4);
  });
});

/* ----------------------------------------------------------- the library */

describe('the material library', () => {
  let library;

  beforeAll(() => {
    library = createMaterialLibrary(SMALL);
  });

  it('builds the materials, looked up by name', () => {
    expect(library.names).toEqual(MATERIAL_NAMES);
    expect(Object.keys(library.materials).sort()).toEqual([...MATERIAL_NAMES].sort());
    for (const name of MATERIAL_NAMES) {
      const material = library.get(name);
      expect(material, name).toBeInstanceOf(THREE.MeshStandardMaterial);
      expect(material.name).toBe(name);
      expect(library.has(name)).toBe(true);
    }
    expect(library.get('marble')).toBeUndefined();
    expect(library.has('marble')).toBe(false);
  });

  it('gives each material its palette colour, roughness and metalness', () => {
    for (const spec of MATERIALS) {
      const material = library.get(spec.name);
      expect(material.color.getHex()).toBe(spec.color);
      expect(material.roughness).toBe(spec.roughness);
      expect(material.metalness).toBe(spec.metalness);
      expect(material.transparent).toBe(spec.transparent);
      expect(material.opacity).toBe(spec.opacity);
    }
    expect(library.get('metal').metalness).toBe(0.9);
    expect(library.get('glass').transparent).toBe(true);
  });

  it('hangs all three maps on every material', () => {
    for (const name of MATERIAL_NAMES) {
      const material = library.get(name);
      expect(material.map?.isDataTexture, `${name} map`).toBe(true);
      expect(material.roughnessMap?.isDataTexture, `${name} roughnessMap`).toBe(true);
      expect(material.normalMap?.isDataTexture, `${name} normalMap`).toBe(true);
      // M6: the normal scale is no longer 1 — it is the palette's own number,
      // raised so the bump reads under a single lamp. Glass stays gentle.
      expect(material.normalScale.x).toBe(MATERIAL_BY_NAME[name].normalScale);
      expect(material.normalScale.y).toBe(MATERIAL_BY_NAME[name].normalScale);
      if (name === 'glass') expect(material.normalScale.x).toBeLessThan(1);
      else expect(material.normalScale.x).toBeGreaterThan(1);
    }
  });

  it('gives the glass a see-through material and the rest an opaque one', () => {
    expect(library.get('glass').depthWrite).toBe(false);
    expect(library.get('carpet').depthWrite).toBe(true);
  });
});

describe('dressing a scene by material name', () => {
  let library;
  beforeAll(() => {
    library = createMaterialLibrary(SMALL);
  });

  const box = () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());

  it('dresses a mesh that names a material, and leaves the rest alone', () => {
    const scene = new THREE.Scene();
    const floor = box();
    floor.userData[MATERIAL_KEY] = 'carpet';
    const wall = box();
    wall.name = 'plaster';
    const plain = box();
    plain.name = 'something-else';
    scene.add(floor, wall, plain);

    expect(applyMaterials(scene, library)).toBe(2);
    expect(floor.material).toBe(library.get('carpet'));
    expect(wall.material).toBe(library.get('plaster'));
    expect(plain.material.isMeshBasicMaterial).toBe(true);
  });

  it('dresses an InstancedMesh too, and reaches into groups', () => {
    const scene = new THREE.Scene();
    const group = new THREE.Group();
    const walls = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial(),
      4,
    );
    walls.userData[MATERIAL_KEY] = 'plaster';
    group.add(walls);
    scene.add(group);

    expect(applyMaterials(scene, library)).toBe(1);
    expect(walls.material).toBe(library.get('plaster'));
  });

  it('reports the name a mesh asks for, or null', () => {
    const mesh = box();
    expect(materialNameOf(mesh, library)).toBeNull();
    mesh.userData[MATERIAL_KEY] = 'metal';
    expect(materialNameOf(mesh, library)).toBe('metal');
    mesh.userData[MATERIAL_KEY] = 'marble';
    expect(materialNameOf(mesh, library)).toBeNull();
    mesh.name = 'ceiling';
    expect(materialNameOf(mesh, library)).toBe('ceiling');
  });

  it('takes a custom naming rule, and can be limited to one material', () => {
    const scene = new THREE.Scene();
    const a = box();
    a.userData.kind = 'floor';
    const b = box();
    b.userData.kind = 'wall';
    scene.add(a, b);

    const assign = (mesh) => (mesh.userData.kind === 'floor' ? 'carpet' : 'plaster');
    expect(applyMaterials(scene, library, { assign })).toBe(2);
    expect(a.material).toBe(library.get('carpet'));
    expect(b.material).toBe(library.get('plaster'));

    const c = box();
    c.userData.kind = 'floor';
    expect(applyMaterials(c, library, { assign, include: ['plaster'] })).toBe(0);
    expect(c.material.isMeshBasicMaterial).toBe(true);
  });

  it('can be called through the library, and one mesh at a time', () => {
    const scene = new THREE.Scene();
    const mesh = box();
    mesh.userData[MATERIAL_KEY] = 'paper';
    scene.add(mesh);
    expect(library.apply(scene)).toBe(1);
    expect(mesh.material).toBe(library.get('paper'));

    const other = box();
    setMaterial(other, library, 'dado');
    expect(other.material).toBe(library.get('dado'));
    expect(() => setMaterial(other, library, 'marble')).toThrow(/unknown material/);
  });

  it('survives a dispose and a revive', () => {
    // three counts uploads with `version`: marking a material or a texture
    // needsUpdate bumps it, which is what makes the renderer upload it again.
    const material = library.get('carpet');
    const before = material.version;
    const mapBefore = material.map.version;
    expect(() => library.revive()).not.toThrow();
    expect(material.version).toBe(before + 1);
    expect(material.map.version).toBe(mapBefore + 1);
    expect(library.revive()).toBe(library);
  });

  it('shares one material across the meshes that name it', () => {
    const scene = new THREE.Scene();
    const a = box();
    const b = box();
    a.userData[MATERIAL_KEY] = 'carpet';
    b.userData[MATERIAL_KEY] = 'carpet';
    scene.add(a, b);
    applyMaterials(scene, library);
    expect(a.material).toBe(b.material);
  });
});

describe('disposing the library', () => {
  it('frees the materials and the textures without throwing', () => {
    const library = createMaterialLibrary(SMALL);
    expect(() => library.dispose()).not.toThrow();
  });
});
