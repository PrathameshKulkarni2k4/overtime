/**
 * Procedural noise for the Overtime material library (M4).
 *
 * Every function here is pure: same arguments, same number out, no state, no
 * DOM, no three.js. Each one returns a value in 0..1 and — this is the point —
 * wraps at the texture edge: sample at x = 0 and at x = 1 and you get the same
 * value, so a map built from it tiles seamlessly.
 *
 * Coordinates are in tile space: x and y run over 0..1 across one texture.
 * `period` is how many noise cells span the tile, and it is always an integer,
 * which is what makes the wrap exact rather than merely close.
 */

/** Clamp to 0..1. */
export function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Linear blend. */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Smoothstep from 0 at edge0 to 1 at edge1. */
export function smoothstep(edge0, edge1, v) {
  if (edge1 === edge0) return v < edge0 ? 0 : 1;
  const t = clamp01((v - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Wrap an integer index into 0..period-1. */
export function wrapIndex(i, period) {
  const p = Math.round(period);
  if (p <= 0) return 0;
  const m = i % p;
  return m < 0 ? m + p : m;
}

/**
 * Integer hash of a lattice point, to a value in [0, 1). Deterministic across
 * runs and machines: it is integer arithmetic only, never Math.random.
 */
export function hash2i(ix, iy, seed = 0) {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Value noise on a lattice that wraps.
 *
 * @param {number} x 0..1 across the tile (any value works; it wraps)
 * @param {number} y 0..1 across the tile
 * @param {number} period cells across the tile in x (an integer)
 * @param {number} seed
 * @param {number} [periodY] cells across the tile in y; defaults to `period`.
 *   Set it different from `period` for stretched (anisotropic) noise.
 * @returns {number} 0..1
 */
export function valueNoise(x, y, period = 8, seed = 0, periodY = period) {
  const px = Math.max(1, Math.round(period));
  const py = Math.max(1, Math.round(periodY));
  const fx = x * px;
  const fy = y * py;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  // Quintic-ish fade, so the lattice does not show as a grid.
  const sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
  const sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
  const x0 = wrapIndex(ix, px);
  const x1 = wrapIndex(ix + 1, px);
  const y0 = wrapIndex(iy, py);
  const y1 = wrapIndex(iy + 1, py);
  const a = hash2i(x0, y0, seed);
  const b = hash2i(x1, y0, seed);
  const c = hash2i(x0, y1, seed);
  const d = hash2i(x1, y1, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}

/**
 * Fractal sum of value noise. Each octave doubles the frequency (keeping the
 * period an integer, so every octave still wraps) and halves the amplitude.
 *
 * @param {number} x
 * @param {number} y
 * @param {{period?:number, periodY?:number, octaves?:number, seed?:number,
 *          gain?:number, lacunarity?:number}} [opts]
 * @returns {number} 0..1
 */
export function fbm(x, y, opts = {}) {
  const period = Math.max(1, Math.round(opts.period ?? 4));
  const octaves = Math.max(1, Math.round(opts.octaves ?? 4));
  const seed = opts.seed ?? 0;
  const gain = opts.gain ?? 0.5;
  const lacunarity = Math.max(1, Math.round(opts.lacunarity ?? 2));
  const ratio = opts.periodY === undefined ? 1 : opts.periodY / period;

  let sum = 0;
  let amp = 1;
  let norm = 0;
  let px = period;
  let py = Math.max(1, Math.round(period * ratio));
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x, y, px, seed + o * 101, py);
    norm += amp;
    amp *= gain;
    px *= lacunarity;
    py *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Fibre noise for carpet: short strands lying mostly along one axis, crossed by
 * a sparser set of strands the other way, over a low mottle of the pile.
 * @returns {number} 0..1
 */
export function fibreNoise(x, y, opts = {}) {
  const period = Math.max(2, Math.round(opts.period ?? 96));
  const seed = opts.seed ?? 0;
  const stretch = Math.max(1, Math.round(opts.stretch ?? 3));
  // Long strands along x (a small x period, a large y period) ...
  const along = valueNoise(x, y, period / stretch, seed + 7, period);
  // ... crossed by a sparser set along y ...
  const across = valueNoise(x, y, period, seed + 31, period / stretch);
  // ... and the pile they sit on.
  const pile = fbm(x, y, { period: 6, octaves: 3, seed: seed + 59 });
  const strands = Math.max(along, across * 0.72);
  return clamp01(0.62 * strands + 0.38 * pile);
}

/**
 * Roller noise for painted plaster: the soft stipple a roller leaves, over a
 * slow unevenness in the paint film. Smooth, low contrast — it is the normal
 * map that carries it, not the colour.
 * @returns {number} 0..1
 */
export function rollerNoise(x, y, opts = {}) {
  const period = Math.max(1, Math.round(opts.period ?? 6));
  const seed = opts.seed ?? 0;
  const film = fbm(x, y, { period, octaves: 3, seed });
  // The roller's own stipple: a mid-frequency band, softened.
  const stipple = valueNoise(x, y, period * 6, seed + 17, period * 6);
  const fine = valueNoise(x, y, period * 22, seed + 29, period * 22);
  return clamp01(0.5 + (film - 0.5) * 0.55 + (stipple - 0.5) * 0.3 + (fine - 0.5) * 0.15);
}

/**
 * A grid: tile or panel seams. Returns 0 in the seam and about 1 inside a
 * tile, with each tile carrying a little of its own shade so a field of them
 * does not read as one flat plane. Wraps when `cells` is an integer.
 *
 * @param {{cells?:number, seam?:number, seed?:number, tileShade?:number}} [opts]
 *   cells: tiles across the tile; seam: seam half-width in tile units;
 *   tileShade: how much (0..1) each tile's own brightness varies.
 * @returns {number} 0..1
 */
export function gridNoise(x, y, opts = {}) {
  const cells = Math.max(1, Math.round(opts.cells ?? 4));
  const seam = Math.max(0, opts.seam ?? 0.02);
  const seed = opts.seed ?? 0;
  const tileShade = clamp01(opts.tileShade ?? 0.12);

  const u = x * cells;
  const v = y * cells;
  const ix = Math.floor(u);
  const iy = Math.floor(v);
  const fx = u - ix;
  const fy = v - iy;
  // Distance to the nearest seam of this tile, in tile units: 0 at the seam.
  const dx = Math.min(fx, 1 - fx);
  const dy = Math.min(fy, 1 - fy);
  const d = Math.min(dx, dy);
  const inside = seam > 0 ? smoothstep(0, seam, d) : 1;
  const own = 1 - tileShade + tileShade * hash2i(wrapIndex(ix, cells), wrapIndex(iy, cells), seed + 3);
  return clamp01(inside * own);
}

/**
 * The scratch pass for brushed metal: thin ridges running along one axis,
 * crossed by a few the other way. Ridges come from folding value noise over on
 * itself (1 - |2v - 1|) and raising it to a power, which keeps the pattern
 * continuous and therefore tileable.
 *
 * @param {{period?:number, seed?:number, lines?:number, sharpness?:number,
 *          cross?:number}} [opts] lines: ridge bands along x; sharpness: how
 *   thin the ridges are; cross: how strong the cross-hatch is (0..1).
 * @returns {number} 0..1
 */
export function scratchNoise(x, y, opts = {}) {
  const lines = Math.max(1, Math.round(opts.lines ?? 6));
  const seed = opts.seed ?? 0;
  const sharpness = Math.max(1, opts.sharpness ?? 6);
  const cross = clamp01(opts.cross ?? 0.35);

  // Brushed along x: many bands in y, few in x, so the ridges come out long.
  const a = valueNoise(x, y, lines, seed + 5, lines * 12);
  const ridgeA = Math.pow(1 - Math.abs(2 * a - 1), sharpness);
  // A second, sparser pass across it.
  const b = valueNoise(x, y, lines * 12, seed + 41, lines);
  const ridgeB = Math.pow(1 - Math.abs(2 * b - 1), sharpness);
  return clamp01(ridgeA * (1 - cross) + cross * Math.max(ridgeA, ridgeB * 0.8));
}
