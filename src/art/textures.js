/**
 * The procedural texture generator (M4).
 *
 * Builds, from the noise in ./noise.js and nothing else, a colour map, a
 * roughness map and a normal map for each of the eight materials. No image file
 * is downloaded, shipped or decoded: every texel is computed here.
 *
 *   colour     1024 px, tiling, sRGB
 *   roughness   512 px, tiling, linear
 *   normal      512 px, tiling, derived from the same height field
 *
 * Seamless by construction: every noise wraps at the edge, so the map wraps.
 *
 * Works in the browser and in node. It builds THREE.DataTexture objects, which
 * are plain typed arrays and need no canvas, so there is no `document` here at
 * all and the tests can import this module and build a small map.
 *
 * Typical use (the wiring):
 *
 *   import { createTextureSet, TEXTURE_SIZES } from './art/textures.js';
 *   const { map, roughnessMap, normalMap } = createTextureSet('carpet');
 */

import * as THREE from 'three';
import { materialSpec } from './palette.js';
import { SAMPLERS, clamp01 } from './noise.js';

/** The sizes the design book fixes, in pixels. */
export const TEXTURE_SIZES = Object.freeze({ color: 1024, roughness: 512, normal: 512 });

/** True when there is a DOM to draw into. The generator does not need one. */
export function hasDOM() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

/**
 * Sample a texture set's recipe over a size x size grid.
 *
 * @param {string} textureSet a texture set name ('carpet', 'plaster', ...)
 * @param {number} size pixels per side
 * @returns {{height: Float32Array, shade: Float32Array, size: number}}
 *   height: the height field, 0..1, used for the normal map and the roughness;
 *   shade: the colour variation, 0..1, used for the colour map.
 */
export function sampleField(textureSet, size) {
  const sampler = SAMPLERS[textureSet];
  if (!sampler) {
    throw new Error(
      `unknown texture set "${textureSet}" (known: ${Object.keys(SAMPLERS).join(', ')})`,
    );
  }
  const n = Math.max(1, Math.round(size));
  const height = new Float32Array(n * n);
  const shade = new Float32Array(n * n);
  const out = [0, 0];
  const inv = 1 / n;
  for (let y = 0; y < n; y++) {
    const v = (y + 0.5) * inv;
    const row = y * n;
    for (let x = 0; x < n; x++) {
      sampler((x + 0.5) * inv, v, out);
      height[row + x] = out[0];
      shade[row + x] = out[1];
    }
  }
  return { height, shade, size: n };
}

/**
 * Turn a height field into a tangent-space normal map.
 *
 * Central differences on the wrapped grid: the neighbours of the last column
 * are the first column, so the normal map tiles exactly as the height does.
 *
 * @param {Float32Array} height size*size heights, 0..1, row-major
 * @param {number} size pixels per side
 * @param {number} [strength] how hard to tilt; 1 is the recipe's own scale
 * @returns {Uint8Array} RGBA bytes, the normal encoded as n * 0.5 + 0.5
 */
export function heightToNormal(height, size, strength = 1) {
  const n = Math.max(1, Math.round(size));
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    const row = y * n;
    const up = ((y + 1) % n) * n;
    const down = ((y - 1 + n) % n) * n;
    for (let x = 0; x < n; x++) {
      const left = (x - 1 + n) % n;
      const right = (x + 1) % n;
      const dx = (height[row + right] - height[row + left]) * strength;
      const dy = (height[up + x] - height[down + x]) * strength;
      // Tangent space, +Y up the texture: a rising surface tilts the normal
      // back down the slope.
      let nx = -dx;
      let ny = -dy;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      nx *= inv;
      ny *= inv;
      const i = (row + x) * 4;
      out[i] = Math.round((nx * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Read a 0xRRGGBB colour into its three channels, 0..255. */
export function channels(color) {
  return [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];
}

/**
 * The colour map: the material's palette colour, darkened and lightened by the
 * recipe's shade field. Never a flat fill, never off the palette.
 *
 * @param {object} spec a material spec from ./palette.js
 * @param {number} size pixels per side
 * @returns {{data: Uint8Array, size: number}}
 */
export function buildColorMap(spec, size) {
  const n = Math.max(1, Math.round(size));
  const { shade } = sampleField(spec.textureSet, n);
  const [r, g, b] = channels(spec.color);
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    // 0.84 .. 1.12 of the palette colour: a visible grain, still the same hue.
    const k = 0.84 + 0.28 * clamp01(shade[i]);
    const o = i * 4;
    data[o] = Math.min(255, Math.round(r * k));
    data[o + 1] = Math.min(255, Math.round(g * k));
    data[o + 2] = Math.min(255, Math.round(b * k));
    data[o + 3] = 255;
  }
  return { data, size: n };
}

/**
 * The roughness map: the material's roughness moved a little by the same
 * height field, so scratches and seams read differently to the light.
 * three reads the green channel of a roughnessMap, so all three carry it.
 *
 * @param {object} spec a material spec from ./palette.js
 * @param {number} size pixels per side
 * @returns {{data: Uint8Array, size: number}}
 */
export function buildRoughnessMap(spec, size) {
  const n = Math.max(1, Math.round(size));
  const { height } = sampleField(spec.textureSet, n);
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const value = clamp01(spec.roughness + (height[i] - 0.5) * 0.22);
    const byte = Math.round(value * 255);
    const o = i * 4;
    data[o] = byte;
    data[o + 1] = byte;
    data[o + 2] = byte;
    data[o + 3] = 255;
  }
  return { data, size: n };
}

/**
 * The normal map: the height field of the same texture set, turned into a
 * tangent-space normal map at the normal size.
 *
 * @param {object} spec a material spec from ./palette.js
 * @param {number} size pixels per side
 * @returns {{data: Uint8Array, size: number}}
 */
export function buildNormalMap(spec, size) {
  const n = Math.max(1, Math.round(size));
  const { height } = sampleField(spec.textureSet, n);
  // The strength is quoted for the 512 px normal map; a bigger map has smaller
  // steps per pixel, so scale with the size to keep the same relief.
  const strength = spec.normalStrength * (n / TEXTURE_SIZES.normal);
  return { data: heightToNormal(height, n, strength), size: n };
}

/**
 * Wrap RGBA bytes in a tiling THREE.DataTexture.
 *
 * @param {Uint8Array} data
 * @param {number} size
 * @param {{colorSpace?:string, anisotropy?:number, name?:string}} [options]
 * @returns {THREE.DataTexture}
 */
export function createDataTexture(data, size, options = {}) {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = options.colorSpace ?? THREE.NoColorSpace;
  texture.anisotropy = options.anisotropy ?? 1;
  texture.name = options.name ?? '';
  texture.needsUpdate = true;
  return texture;
}

/**
 * Build the three maps of one material.
 *
 * @param {string} name a material name from ./palette.js
 * @param {{colorSize?:number, roughnessSize?:number, normalSize?:number,
 *          scale?:number, anisotropy?:number}} [options] `scale` multiplies all
 *   three sizes (0.5 gives 512 / 256 / 256) for a machine that cannot spare the
 *   full set.
 * @returns {{name:string, map:THREE.DataTexture, roughnessMap:THREE.DataTexture,
 *            normalMap:THREE.DataTexture, sizes:{color:number, roughness:number,
 *            normal:number}}}
 */
export function createTextureSet(name, options = {}) {
  const spec = materialSpec(name);
  const scale = options.scale ?? 1;
  const colorSize = Math.max(4, Math.round((options.colorSize ?? TEXTURE_SIZES.color) * scale));
  const roughnessSize = Math.max(4, Math.round((options.roughnessSize ?? TEXTURE_SIZES.roughness) * scale));
  const normalSize = Math.max(4, Math.round((options.normalSize ?? TEXTURE_SIZES.normal) * scale));

  const color = buildColorMap(spec, colorSize);
  const roughness = buildRoughnessMap(spec, roughnessSize);
  const normal = buildNormalMap(spec, normalSize);

  return {
    name,
    sizes: { color: colorSize, roughness: roughnessSize, normal: normalSize },
    map: createDataTexture(color.data, colorSize, {
      colorSpace: THREE.SRGBColorSpace,
      anisotropy: options.anisotropy,
      name: `${name}.color`,
    }),
    roughnessMap: createDataTexture(roughness.data, roughnessSize, {
      colorSpace: THREE.NoColorSpace,
      anisotropy: options.anisotropy,
      name: `${name}.roughness`,
    }),
    normalMap: createDataTexture(normal.data, normalSize, {
      colorSpace: THREE.NoColorSpace,
      anisotropy: options.anisotropy,
      name: `${name}.normal`,
    }),
  };
}

/**
 * Build the texture sets for a list of materials (all eight by default).
 *
 * @param {string[]} [names]
 * @param {object} [options] as createTextureSet
 * @returns {Record<string, object>} material name -> its texture set
 */
export function createTextureSets(names, options = {}) {
  const list = names ?? Object.keys(SAMPLERS);
  const sets = {};
  for (const name of list) sets[name] = createTextureSet(name, options);
  return sets;
}

/** Free the GPU memory of one texture set. */
export function disposeTextureSet(set) {
  if (!set) return;
  set.map?.dispose?.();
  set.roughnessMap?.dispose?.();
  set.normalMap?.dispose?.();
}
