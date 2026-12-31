import * as THREE from 'three';

/**
 * Copy one template geometry to many positions and merge the copies into a
 * single BufferGeometry, so a room's shafts are one draw call and not one per
 * lamp.
 * @param {THREE.BufferGeometry} template indexed geometry with position, normal, uv
 * @param {Array<{x:number,y:number,z:number}>} translations one per copy
 * @returns {THREE.BufferGeometry}
 */
export function mergeTranslated(template, translations) {
  const pos = template.attributes.position;
  const nor = template.attributes.normal;
  const uv = template.attributes.uv;
  const col = template.attributes.color;
  const index = template.index;
  const count = pos.count;
  const n = Math.max(1, translations.length);

  const outPos = new Float32Array(count * n * 3);
  const outNor = new Float32Array(count * n * 3);
  const outUv = new Float32Array(count * n * 2);
  const outCol = col ? new Float32Array(count * n * 4) : null;
  const outIndex = index ? new Uint32Array(index.count * n) : null;

  for (let k = 0; k < n; k++) {
    const t = translations[k] || { x: 0, y: 0, z: 0 };
    for (let i = 0; i < count; i++) {
      const o = k * count + i;
      outPos[o * 3] = pos.getX(i) + t.x;
      outPos[o * 3 + 1] = pos.getY(i) + t.y;
      outPos[o * 3 + 2] = pos.getZ(i) + t.z;
      outNor[o * 3] = nor.getX(i);
      outNor[o * 3 + 1] = nor.getY(i);
      outNor[o * 3 + 2] = nor.getZ(i);
      outUv[o * 2] = uv.getX(i);
      outUv[o * 2 + 1] = uv.getY(i);
      if (outCol) {
        outCol[o * 4] = col.getX(i);
        outCol[o * 4 + 1] = col.getY(i);
        outCol[o * 4 + 2] = col.getZ(i);
        outCol[o * 4 + 3] = col.getW(i);
      }
    }
    if (outIndex) {
      for (let j = 0; j < index.count; j++) {
        outIndex[k * index.count + j] = index.getX(j) + k * count;
      }
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(outNor, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  if (outCol) merged.setAttribute('color', new THREE.BufferAttribute(outCol, 4));
  if (outIndex) merged.setIndex(new THREE.BufferAttribute(outIndex, 1));
  merged.computeBoundingSphere();
  return merged;
}
