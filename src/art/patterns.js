/**
 * The surface patterns (M6): recognisable materials, not just noise.
 *
 * Every function here is pure and wraps at the texture edge, exactly like the
 * noise in ./noise.js: sample at x = 0 and at x = 1 and you get the same
 * value, so a map built from it tiles seamlessly. Nothing here touches the DOM
 * or three.js.
 *
 * Each pattern writes two numbers into `out`:
 *
 *   out[0]  the height, 0..1  — the brick face, the carpet loop, the panel
 *   out[1]  the shade,  0..1  — the tone the colour map takes
 *
 * Coordinates are in tile space: x and y run 0..1 across one texture.
 *
 * A note on the seam. The maps are sampled at pixel centres, so the sample at
 * x = 0 sits half a pixel *inside* the tile and the sample at x = 1 sits half
 * a pixel *before* the edge. A pattern therefore only tiles cleanly when its
 * features straddle the edge symmetrically: every pattern below either puts a
 * feature's centre exactly on x = 0 (a joint, a tuft boundary, a panel seam)
 * or the middle of a face there (a brick's centre), and the two half pixels
 * either side then read the same value. That is what `phase` does in
 * brickCourses() and weavePattern(), and it is what the seam test proves.
 */

import { clamp01, smoothstep, hash2i, wrapIndex, valueNoise, fbm, fibreNoise, rollerNoise, scratchNoise } from './noise.js';

const TAU = Math.PI * 2;

/** Two integers' worth of "this cell, and that cell" — a stable per-cell tone. */
function cellTone(ix, iy, seed) {
  return hash2i(ix | 0, iy | 0, seed | 0);
}

/**
 * Running-bond brick or block courses: staggered bricks, recessed mortar
 * joints and a bevel on every brick face.
 *
 * The courses are shifted half a brick on alternate rows, which is what makes
 * the pattern read as brickwork rather than as a grid.
 *
 * @param {number} x 0..1
 * @param {number} y 0..1
 * @param {number[]} out [height, shade]
 * @param {{rows?:number, cols?:number, mortar?:number, bevel?:number,
 *          bond?:number, seed?:number, tone?:number, bulge?:number}} [opts]
 *   rows: courses across the tile; cols: bricks across the tile;
 *   mortar: half the joint's width, in tile units; bevel: how far the face
 *   rounds off inside the joint, in tile units; bond: the stagger, in bricks;
 *   tone: how much one brick differs from the next (0..1).
 */
export function brickCourses(x, y, out, opts = {}) {
  const rows = Math.max(2, Math.round(opts.rows ?? 8));
  const cols = Math.max(1, Math.round(opts.cols ?? 4));
  const mortar = Math.max(0, opts.mortar ?? 0.006);
  const bevel = Math.max(0, opts.bevel ?? 0.016);
  const bond = opts.bond ?? 0.5;
  const seed = opts.seed ?? 0;
  const tone = clamp01(opts.tone ?? 0.35);
  const bulge = clamp01(opts.bulge ?? 0.14);

  const v = y * rows;
  const iy = Math.floor(v);
  const fy = v - iy;
  const row = wrapIndex(iy, rows);
  // + 0.5: the tile edge falls in the middle of a brick on the even courses
  // and exactly on a joint on the odd ones, so both sides of the edge match.
  const u = x * cols + (row % 2) * bond + 0.5;
  const ix = Math.floor(u);
  const fx = u - ix;
  const col = wrapIndex(ix, cols);

  // Distance to the nearest joint, in tile units.
  const dx = Math.min(fx, 1 - fx) / cols;
  const dy = Math.min(fy, 1 - fy) / rows;
  const d = Math.min(dx, dy);

  const face = smoothstep(mortar, mortar + bevel, d);
  // A brick is not a plate: its middle stands a little proud of its edges.
  const crown = 1 - bulge * (1 - smoothstep(mortar + bevel, mortar + bevel + 0.05, d));
  const own = cellTone(col, row, seed + 1);
  const lift = 1 - 0.12 * tone + 0.24 * tone * own;

  out[0] = clamp01(face * crown * lift);
  out[1] = clamp01(face * (0.55 + 0.45 * own) + (1 - face) * 0.12);
}

/**
 * A tiled grid with grout: the suspended ceiling, and anything else built out
 * of square tiles. Each tile carries its own tone, sits a hair off its
 * neighbours and dishes very slightly in the middle.
 *
 * @param {{cells?:number, grout?:number, bevel?:number, seed?:number,
 *          tone?:number, dish?:number}} [opts] cells: tiles across the tile;
 *   grout: half the grout's width in tile units; bevel: the chamfer inside the
 *   grout, in tile units; tone: per-tile shade variation (0..1); dish: how
 *   much the middle of a tile sags.
 */
export function tileGrid(x, y, out, opts = {}) {
  const cells = Math.max(1, Math.round(opts.cells ?? 4));
  const grout = Math.max(0, opts.grout ?? 0.012);
  const bevel = Math.max(0, opts.bevel ?? 0.022);
  const seed = opts.seed ?? 0;
  const tone = clamp01(opts.tone ?? 0.22);
  const dish = clamp01(opts.dish ?? 0.12);

  const u = x * cells;
  const v = y * cells;
  const ix = Math.floor(u);
  const iy = Math.floor(v);
  const fx = u - ix;
  const fy = v - iy;
  const col = wrapIndex(ix, cells);
  const row = wrapIndex(iy, cells);

  // The grout is centred on the tile boundary, which is exactly x = 0.
  const dx = Math.min(fx, 1 - fx) / cells;
  const dy = Math.min(fy, 1 - fy) / cells;
  const d = Math.min(dx, dy);
  const face = smoothstep(grout, grout + bevel, d);

  const own = cellTone(col, row, seed + 5);
  const r = Math.sqrt((fx - 0.5) * (fx - 0.5) + (fy - 0.5) * (fy - 0.5)) * 1.4142;
  const sag = 1 - dish * (1 - smoothstep(0.15, 1.0, r));

  out[0] = clamp01(face * sag * (0.9 + 0.1 * own));
  out[1] = clamp01(face * (0.6 + 0.4 * own) + (1 - face) * 0.1);
}

/**
 * A tufted loop pile: the carpet. Loops sit in staggered rows, each one a
 * small dome, and the pile carries a fibre grain over the top of them.
 *
 * `cols` and `rows` are deliberately not a power of two: a tuft count that
 * divides the sample grid evenly would alias against it.
 *
 * @param {{cols?:number, rows?:number, seed?:number, tone?:number}} [opts]
 */
export function weavePattern(x, y, out, opts = {}) {
  const cols = Math.max(2, Math.round(opts.cols ?? 44));
  const rows = Math.max(2, Math.round(opts.rows ?? 44));
  const seed = opts.seed ?? 0;
  const tone = clamp01(opts.tone ?? 0.3);

  const v = y * rows;
  const iy = Math.floor(v);
  const fy = v - iy;
  const row = wrapIndex(iy, rows);
  // Same half-loop phase as the brick courses, so the tile edge is either the
  // top of a loop or the gap between two of them, and both sides match.
  const u = x * cols + (row % 2) * 0.5 + 0.5;
  const ix = Math.floor(u);
  const fx = u - ix;
  const col = wrapIndex(ix, cols);

  const dx = fx - 0.5;
  const dy = fy - 0.5;
  const r = Math.sqrt(dx * dx + dy * dy) * 2;
  const loop = 1 - smoothstep(0.2, 0.95, r);

  const own = cellTone(col, row, seed + 3);
  // Alternate the loop's lean row by row so the pile reads as woven, not
  // as a field of identical bumps.
  const lean = 0.5 + 0.5 * Math.sin((fx * Math.PI) * (row % 2 === 0 ? 1 : -1));

  out[0] = clamp01(loop * (0.86 + 0.14 * own));
  out[1] = clamp01(0.34 + 0.4 * loop + 0.16 * own + 0.1 * lean);
}

/**
 * Panel seams: the dado. Large panels, each with a routed joint between it and
 * the next, a chamfer on the panel's edge, and a shallow dish across the face.
 *
 * @param {{cols?:number, rows?:number, seam?:number, chamfer?:number,
 *          seed?:number, tone?:number}} [opts] seam: half the joint's width in
 *   tile units; chamfer: the bevel inside it, in tile units.
 */
export function panelSeams(x, y, out, opts = {}) {
  const cols = Math.max(1, Math.round(opts.cols ?? 2));
  const rows = Math.max(1, Math.round(opts.rows ?? 2));
  const seam = Math.max(0, opts.seam ?? 0.006);
  const chamfer = Math.max(0, opts.chamfer ?? 0.02);
  const seed = opts.seed ?? 0;
  const tone = clamp01(opts.tone ?? 0.14);

  const u = x * cols;
  const v = y * rows;
  const ix = Math.floor(u);
  const iy = Math.floor(v);
  const fx = u - ix;
  const fy = v - iy;
  const col = wrapIndex(ix, cols);
  const row = wrapIndex(iy, rows);

  const dx = Math.min(fx, 1 - fx) / cols;
  const dy = Math.min(fy, 1 - fy) / rows;
  const d = Math.min(dx, dy);

  // The joint: dead flat in the middle, chamfered up to the panel face.
  const face = smoothstep(seam, seam + chamfer, d);
  // A routed groove runs just inside the seam, a little below the face.
  const groove = smoothstep(seam + chamfer, seam + chamfer + 0.012, d)
    * (1 - smoothstep(seam + chamfer + 0.012, seam + chamfer + 0.03, d));
  const dish = 1 - 0.1 * (1 - smoothstep(0.1, 0.9, Math.min(fx, 1 - fx) * 2))
    * (1 - smoothstep(0.1, 0.9, Math.min(fy, 1 - fy) * 2));

  const own = cellTone(col, row, seed + 7);
  out[0] = clamp01(face * dish * (1 - 0.22 * groove) * (0.92 + 0.08 * own));
  out[1] = clamp01(face * (0.72 + 0.28 * own) + (1 - face) * 0.08);
}

/**
 * Brushed metal: long, fine ridges along x, a few coarser scratches across
 * them, and a slow mottle in the sheet itself.
 *
 * @param {{lines?:number, seed?:number, sharpness?:number, cross?:number}} [opts]
 */
export function brushedMetal(x, y, out, opts = {}) {
  const lines = Math.max(1, Math.round(opts.lines ?? 6));
  const seed = opts.seed ?? 0;
  const sharpness = Math.max(1, opts.sharpness ?? 6);
  const cross = clamp01(opts.cross ?? 0.3);

  // The brush: bands across y, very long along x.
  const band = valueNoise(x, y, lines, seed + 5, lines * 14);
  const ridge = Math.pow(1 - Math.abs(2 * band - 1), sharpness);
  // A coarser pass the other way, so the surface is not perfectly directional.
  const across = valueNoise(x, y, lines * 10, seed + 41, lines * 2);
  const ridgeB = Math.pow(1 - Math.abs(2 * across - 1), sharpness);
  // The sheet's own slow waviness.
  const mottle = fbm(x, y, { period: 3, periodY: 2, octaves: 3, seed: seed + 13 });

  const grain = clamp01(ridge * (1 - cross) + cross * Math.max(ridge, ridgeB * 0.8));
  out[0] = clamp01(0.18 + 0.55 * grain + 0.27 * mottle);
  out[1] = clamp01(0.62 + 0.26 * grain + 0.12 * mottle);
}

/**
 * Laminate grain: the growth rings of a veneer, stretched along x and warped
 * so the bands wander the way wood does, with the pores of the grain on top.
 *
 * The warp is a wrapping noise and the ring count is an integer, so the bands
 * close up exactly at the tile edge.
 *
 * @param {{rings?:number, seed?:number, warp?:number, pores?:number}} [opts]
 */
export function woodGrain(x, y, out, opts = {}) {
  const rings = Math.max(2, Math.round(opts.rings ?? 14));
  const seed = opts.seed ?? 0;
  const warp = opts.warp ?? 0.85;
  const pores = clamp01(opts.pores ?? 0.35);

  // The rings run along x, so they are counted across y.
  const bend = fbm(x, y, { period: 2, periodY: 3, octaves: 3, seed: seed + 21 });
  const slow = fbm(x, y, { period: 1, periodY: 6, octaves: 2, seed: seed + 22 });
  const t = y * rings + bend * warp + slow * 0.35;
  const f = t - Math.floor(t);
  // A ring: sharp on one flank, soft on the other, like a real growth ring.
  const ring = Math.pow(1 - Math.abs(2 * f - 1), 1.6);
  // The pores: very fine lines along the grain.
  const pore = fibreNoise(x, y, { period: 120, seed: seed + 23, stretch: 6 });

  out[0] = clamp01(0.22 + 0.5 * ring + pores * (0.35 * pore - 0.12));
  out[1] = clamp01(0.42 + 0.4 * ring + 0.18 * pore);
}

/**
 * Paper: a felt of crossing fibres with flecks in it.
 * @param {{period?:number, seed?:number}} [opts]
 */
export function paperFelt(x, y, out, opts = {}) {
  const seed = opts.seed ?? 0;
  const fibre = fibreNoise(x, y, { period: 96, seed: seed + 81, stretch: 4 });
  const cross = fibreNoise(x, y, { period: 88, seed: seed + 85, stretch: 4 });
  const fleck = fbm(x, y, { period: 48, octaves: 2, seed: seed + 82 });
  const felt = 0.5 * fibre + 0.5 * valueNoise(x, y, 132, seed + 83, 132) * 0.8;
  out[0] = clamp01(0.42 * fibre + 0.28 * cross + 0.3 * felt);
  out[1] = clamp01(0.72 + 0.2 * fibre + 0.08 * fleck);
}

/**
 * The recipes the texture builder samples, by name. Each takes (x, y, out) and
 * writes the height in out[0] and the colour shade in out[1], both 0..1.
 *
 * Every recipe is the same three layers the art book asks for: a pattern that
 * names the material (brick, tile, weave, panel, brush, grain), the fine noise
 * that keeps it from looking stamped, and a slow unevenness across the whole
 * tile so no two bricks or tiles read as a flat plane.
 *
 * Kept here, next to the patterns, so a recipe is testable without building a
 * map.
 */
export const SAMPLERS = Object.freeze({
  /** Office carpet: a tufted loop pile, with the fibre grain over the loops. */
  carpet(x, y, out) {
    const weave = [0, 0];
    weavePattern(x, y, weave, { cols: 44, rows: 44, seed: 11, tone: 0.3 });
    const fibre = fibreNoise(x, y, { period: 104, seed: 13, stretch: 3 });
    const loops = fbm(x, y, { period: 5, octaves: 3, seed: 12 });
    out[0] = clamp01(0.56 * weave[0] + 0.26 * fibre + 0.18 * loops);
    out[1] = clamp01(0.26 + 0.44 * weave[1] + 0.2 * fibre + 0.1 * loops);
  },

  /** Painted plaster over block work: the bricks show through the paint. */
  plaster(x, y, out) {
    const brick = [0, 0];
    brickCourses(x, y, brick, { rows: 8, cols: 4, mortar: 0.006, bevel: 0.018, seed: 21, tone: 0.4 });
    const roller = rollerNoise(x, y, { period: 5, seed: 22 });
    const fine = fbm(x, y, { period: 36, octaves: 2, seed: 23 });
    out[0] = clamp01(brick[0] * (0.78 + 0.22 * roller) + 0.06 * (fine - 0.5));
    out[1] = clamp01(0.18 + 0.74 * brick[1] + 0.08 * roller);
  },

  /** Dado panel: routed panels with a chamfered joint, paint over the face. */
  dado(x, y, out) {
    const panel = [0, 0];
    panelSeams(x, y, panel, { cols: 2, rows: 2, seam: 0.007, chamfer: 0.022, seed: 31, tone: 0.16 });
    const roller = rollerNoise(x, y, { period: 9, seed: 32 });
    const fine = fbm(x, y, { period: 30, octaves: 2, seed: 33 });
    out[0] = clamp01(panel[0] * (0.74 + 0.26 * roller) + 0.05 * (fine - 0.5));
    out[1] = clamp01(0.14 + 0.8 * panel[1] + 0.06 * roller);
  },

  /** Suspended ceiling: mineral-fibre tiles in a grid, with grout and pinholes. */
  ceiling(x, y, out) {
    const tiles = [0, 0];
    // v1.0.1 item 8: the tile read busy under the sodium lamps, so the grout is
    // thinner and the per-tile tone, speckle and pinholes are quieter.
    tileGrid(x, y, tiles, { cells: 4, grout: 0.008, bevel: 0.016, seed: 41, tone: 0.1, dish: 0.1 });
    const speckle = fbm(x, y, { period: 60, octaves: 2, seed: 42 });
    // The pinholes of a mineral-fibre tile: a few cells of noise dipped out.
    const pinhole = valueNoise(x, y, 120, 43, 120) > 0.86 ? 1 : 0;
    const felt = fibreNoise(x, y, { period: 90, seed: 44, stretch: 3 });
    out[0] = clamp01(
      tiles[0] * (0.78 + 0.1 * speckle + 0.12 * felt) - 0.1 * pinhole * tiles[0],
    );
    out[1] = clamp01(0.1 + 0.86 * tiles[1] * (0.92 + 0.08 * speckle) - 0.05 * pinhole);
  },

  /** Laminate desk: a veneer with its growth rings and pores. */
  laminate(x, y, out) {
    const grain = [0, 0];
    woodGrain(x, y, grain, { rings: 14, seed: 51, warp: 0.9, pores: 0.4 });
    const tooth = fibreNoise(x, y, { period: 112, seed: 52, stretch: 5 });
    out[0] = clamp01(0.8 * grain[0] + 0.2 * tooth);
    out[1] = clamp01(0.12 + 0.82 * grain[1] + 0.06 * tooth);
  },

  /** Brushed metal: the brush marks, the scratches and the sheet's mottle. */
  metal(x, y, out) {
    const brushed = [0, 0];
    brushedMetal(x, y, brushed, { lines: 6, seed: 62, sharpness: 7, cross: 0.3 });
    const scratch = scratchNoise(x, y, { lines: 4, seed: 63, sharpness: 9, cross: 0.25 });
    out[0] = clamp01(0.72 * brushed[0] + 0.28 * scratch);
    out[1] = clamp01(0.62 + 0.34 * brushed[1]);
  },

  /** Glass: nearly flat — the wave a sheet has, the frost grain, a smudge. */
  glass(x, y, out) {
    const wave = fbm(x, y, { period: 2, octaves: 2, seed: 71 });
    const frost = valueNoise(x, y, 70, 73);
    const smudge = fbm(x, y, { period: 9, octaves: 2, seed: 72 });
    out[0] = clamp01(0.5 + (wave - 0.5) * 0.3 + (frost - 0.5) * 0.28);
    out[1] = clamp01(0.9 + 0.1 * smudge);
  },

  /** Paper: a felt of crossing fibres with flecks in it. */
  paper(x, y, out) {
    const felt = [0, 0];
    paperFelt(x, y, felt, { seed: 81 });
    out[0] = clamp01(0.1 + 0.82 * felt[0]);
    out[1] = clamp01(0.1 + 0.82 * felt[1]);
  },
});

/** The texture set names that have a sampler. */
export const SAMPLER_NAMES = Object.freeze(Object.keys(SAMPLERS));
