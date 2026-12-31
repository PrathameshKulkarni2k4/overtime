import * as THREE from 'three';
import { makeDotTexture, mulberry32 } from './textures.js';

/**
 * Dust motes: `cfg.count` additive points in the room, each drifting on a sine
 * of its own phase. One draw call, unlit, no shadows.
 *
 * @param {{minX:number,maxX:number,minZ:number,maxZ:number}} bounds the room, world metres
 * @param {object} cfg the resolved `dustMotes` block
 * @param {number} [seed]
 * @returns {{object:THREE.Points, count:number, setStrength:Function,
 *            update:Function, dispose:Function}}
 */
export function buildDustMotes(bounds, cfg, seed = 2024) {
  const count = Math.max(0, Math.floor(cfg.count));
  const rand = mulberry32(seed);

  const base = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const speed = new Float32Array(count);
  const positions = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const x = bounds.minX + rand() * (bounds.maxX - bounds.minX);
    const z = bounds.minZ + rand() * (bounds.maxZ - bounds.minZ);
    const y = cfg.minY + rand() * (cfg.maxY - cfg.minY);
    base[i * 3] = x;
    base[i * 3 + 1] = y;
    base[i * 3 + 2] = z;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    phase[i] = rand() * Math.PI * 2;
    speed[i] = cfg.speedMin + rand() * (cfg.speedMax - cfg.speedMin); // a little variety in the drift
  }

  const geometry = new THREE.BufferGeometry();
  const attribute = new THREE.BufferAttribute(positions, 3);
  attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attribute);

  const texture = makeDotTexture(cfg.textureSize);
  const material = new THREE.PointsMaterial({
    color: cfg.color,
    size: cfg.size,
    map: texture,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
    fog: false,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'vfx-dust-motes';
  points.frustumCulled = false;
  points.renderOrder = 1;

  let strength = 0;
  let puff = 0;

  return {
    object: points,
    count,
    /** The strength, times the puff a noise event kicks up. */
    setStrength(value) {
      strength = Math.max(0, value);
      material.opacity = strength;
      points.visible = strength > 0;
    },
    /** A puff: the motes drift further for a moment. 0..1. */
    puff(value) {
      puff = Math.max(0, Math.min(1, value));
    },
    update(dt, time) {
      if (!points.visible) return;
      const amp = cfg.amplitude * (1 + cfg.puffGain * puff);
      for (let i = 0; i < count; i++) {
        const p = time * cfg.speed * speed[i] + phase[i];
        positions[i * 3] = base[i * 3] + Math.sin(p) * cfg.drift;
        positions[i * 3 + 1] = base[i * 3 + 1] + Math.sin(p) * amp;
        positions[i * 3 + 2] = base[i * 3 + 2] + Math.cos(p) * cfg.drift;
      }
      attribute.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

/**
 * The room a floor's dust fills: the floor's own bounds if the caller gave
 * them, otherwise the lamps' box opened out by `roomMargin`.
 * @param {Array<{x:number,z:number}>} lamps world metres
 * @param {object} cfg the resolved `dustMotes` block
 * @param {{minX:number,maxX:number,minZ:number,maxZ:number}} [bounds]
 * @returns {{minX:number,maxX:number,minZ:number,maxZ:number}}
 */
export function dustBounds(lamps, cfg, bounds) {
  if (bounds && typeof bounds.minX === 'number') {
    return { minX: bounds.minX, maxX: bounds.maxX, minZ: bounds.minZ, maxZ: bounds.maxZ };
  }
  if (!lamps || lamps.length === 0) {
    return { minX: -cfg.roomMargin, maxX: cfg.roomMargin, minZ: -cfg.roomMargin, maxZ: cfg.roomMargin };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const lamp of lamps) {
    minX = Math.min(minX, lamp.x);
    maxX = Math.max(maxX, lamp.x);
    minZ = Math.min(minZ, lamp.z);
    maxZ = Math.max(maxZ, lamp.z);
  }
  return {
    minX: minX - cfg.roomMargin,
    maxX: maxX + cfg.roomMargin,
    minZ: minZ - cfg.roomMargin,
    maxZ: maxZ + cfg.roomMargin,
  };
}
