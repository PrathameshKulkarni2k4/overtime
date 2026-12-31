import * as THREE from 'three';

/**
 * The effects layer's two textures, both generated in code so the module has
 * no asset to load and runs in node (a DataTexture needs no canvas).
 */

/** A small seeded PRNG, so the noise is the same every run. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t) => t * t * (3 - 2 * t);

/**
 * A tileable value-noise field on a `lattice` x `lattice` grid, sampled to
 * `size` x `size`. Wraps, so the texture repeats without a seam.
 * @param {number} size pixels across
 * @param {number} lattice grid cells across
 * @param {() => number} rand the PRNG
 * @returns {Float32Array} size*size values, 0..1
 */
export function valueNoise(size, lattice, rand) {
  const grid = new Float32Array(lattice * lattice);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * lattice;
      const fy = (y / size) * lattice;
      const x0 = Math.floor(fx) % lattice;
      const y0 = Math.floor(fy) % lattice;
      const x1 = (x0 + 1) % lattice;
      const y1 = (y0 + 1) % lattice;
      const tx = smooth(fx - Math.floor(fx));
      const ty = smooth(fy - Math.floor(fy));
      const a = grid[y0 * lattice + x0];
      const b = grid[y0 * lattice + x1];
      const c = grid[y1 * lattice + x0];
      const d = grid[y1 * lattice + x1];
      const top = a + (b - a) * tx;
      const bottom = c + (d - c) * tx;
      out[y * size + x] = top + (bottom - top) * ty;
    }
  }
  return out;
}

/**
 * RGBA pixels for the scrolling shaft noise: white, with the noise in alpha.
 * @param {number} size
 * @param {number} seed
 * @returns {Uint8Array} size*size*4
 */
export function makeNoiseData(size, seed) {
  const rand = mulberry32(seed);
  const coarse = valueNoise(size, 4, rand);
  const fine = valueNoise(size, 9, rand);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const n = coarse[i] * 0.65 + fine[i] * 0.35;
    const v = Math.round(Math.min(1, Math.max(0, n)) * 255);
    data[i * 4] = 255;
    data[i * 4 + 1] = 255;
    data[i * 4 + 2] = 255;
    data[i * 4 + 3] = v;
  }
  return data;
}

/**
 * The scrolling noise texture the light shaft cones sample.
 * @param {number} [size]
 * @param {number} [seed]
 * @returns {THREE.DataTexture}
 */
export function makeNoiseTexture(size = 64, seed = 1337) {
  const tex = new THREE.DataTexture(makeNoiseData(size, seed), size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * RGBA pixels for a soft round dot: the dust mote sprite.
 * @param {number} size
 * @returns {Uint8Array} size*size*4
 */
export function makeDotData(size = 16) {
  const data = new Uint8Array(size * size * 4);
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c) / c;
      const fall = Math.max(0, 1 - d);
      const v = Math.round(fall * fall * 255);
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = v;
    }
  }
  return data;
}

/**
 * The dust mote sprite.
 * @param {number} [size]
 * @returns {THREE.DataTexture}
 */
export function makeDotTexture(size = 16) {
  const tex = new THREE.DataTexture(makeDotData(size), size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Give a cone geometry a vertical alpha ramp in its vertex colours: transparent
 * at the lamp and at the floor, brightest part-way down the beam. MeshBasicMaterial
 * with `vertexColors` uses a 4-component colour attribute as RGBA.
 * @param {THREE.BufferGeometry} geometry apex at the origin, base one `height` down
 * @param {number} height
 * @param {number} peak the ramp's exponent; lower is fuller
 * @param {'y'|'z'} [axis] the beam runs down -y (a shaft) or down -z (the torch)
 * @returns {THREE.BufferGeometry} the same geometry
 */
export function writeBeamFade(geometry, height, peak, axis = 'y') {
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const along = axis === 'z' ? pos.getZ(i) : pos.getY(i);
    const t = Math.min(1, Math.max(0, -along / height));
    const alpha = Math.pow(Math.sin(Math.PI * t), peak);
    colors[i * 4] = 1;
    colors[i * 4 + 1] = 1;
    colors[i * 4 + 2] = 1;
    colors[i * 4 + 3] = alpha;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return geometry;
}
