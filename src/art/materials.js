/**
 * The material library (M4): the eight THREE.MeshStandardMaterial objects, one
 * per name, each wearing the three maps from ./textures.js.
 *
 * Build them once and share them. A material is a GPU program plus three
 * textures; making one per mesh would cost the frame budget for nothing.
 *
 * Wiring, in full:
 *
 *   import { createMaterialLibrary, applyMaterials } from './art/index.js';
 *   const library = createMaterialLibrary();          // once, at start-up
 *   applyMaterials(scene, library);                   // after a floor is built
 *
 * A mesh takes a material when it names one, either as
 * `mesh.userData.materialName` or as `mesh.name`; any other mesh is left
 * alone. `applyMaterials` returns how many meshes it dressed, so a test can
 * prove the scene was reached.
 *
 * Works in node: three's MeshStandardMaterial is plain JS, so the tests can
 * build the library and read it back.
 */

import * as THREE from 'three';
import { MATERIALS, MATERIAL_NAMES, MATERIAL_BY_NAME, isMaterialName, materialSpec } from './palette.js';
import { createTextureSet, disposeTextureSet } from './textures.js';

/** The key on a mesh's userData that names its material. */
export const MATERIAL_KEY = 'materialName';

/**
 * Build one MeshStandardMaterial for a material spec.
 *
 * @param {object} spec a spec from ./palette.js
 * @param {object} [textures] its texture set from ./textures.js
 * @returns {THREE.MeshStandardMaterial}
 */
export function createMaterial(spec, textures = null) {
  const material = new THREE.MeshStandardMaterial({
    color: spec.color,
    roughness: spec.roughness,
    metalness: spec.metalness,
    transparent: spec.transparent,
    opacity: spec.opacity,
    map: textures?.map ?? null,
    roughnessMap: textures?.roughnessMap ?? null,
    normalMap: textures?.normalMap ?? null,
  });
  material.name = spec.name;
  // The maps carry the whole relief, so the scale stays at one.
  if (material.normalMap) material.normalScale.set(1, 1);
  // Glass: see through it, and do not let it write depth over what is behind.
  if (spec.transparent) material.depthWrite = false;
  material.userData.materialName = spec.name;
  material.needsUpdate = true;
  return material;
}

/**
 * Build the eight materials and their textures.
 *
 * @param {{scale?:number, anisotropy?:number, colorSize?:number,
 *          roughnessSize?:number, normalSize?:number,
 *          names?:string[]}} [options] `scale` shrinks all three map sizes
 *   (0.5 gives 512 / 256 / 256) for a machine that cannot spare the full set.
 * @returns {{materials: Record<string, THREE.MeshStandardMaterial>,
 *            names: string[], textures: Record<string, object>,
 *            get(name:string): THREE.MeshStandardMaterial|undefined,
 *            has(name:string): boolean,
 *            apply(root:object, options?:object): number,
 *            dispose(): void, revive(): void}}
 */
export function createMaterialLibrary(options = {}) {
  const names = options.names ?? MATERIAL_NAMES;
  const materials = {};
  const textures = {};

  for (const name of names) {
    const spec = materialSpec(name);
    const set = createTextureSet(name, options);
    textures[name] = set;
    materials[name] = createMaterial(spec, set);
  }

  const library = {
    materials,
    names: [...names],
    textures,
    get(name) {
      return materials[name];
    },
    has(name) {
      return Object.prototype.hasOwnProperty.call(materials, name);
    },
    /** See applyMaterials(). */
    apply(root, applyOptions = {}) {
      return applyMaterials(root, library, applyOptions);
    },
    /** Free every material and every texture. */
    dispose() {
      for (const name of Object.keys(materials)) {
        materials[name].dispose();
        disposeTextureSet(textures[name]);
      }
    },
    /**
     * Undo a dispose of the shared materials — World.dispose() disposes the
     * material of every mesh in its group, and those are these shared ones.
     * The texel data is still in JS memory, so marking the maps dirty is
     * enough to have three upload them again.
     */
    revive() {
      for (const name of Object.keys(materials)) {
        const material = materials[name];
        material.needsUpdate = true;
        material.map && (material.map.needsUpdate = true);
        material.roughnessMap && (material.roughnessMap.needsUpdate = true);
        material.normalMap && (material.normalMap.needsUpdate = true);
      }
      return library;
    },
  };

  return library;
}

/**
 * The material name a mesh asks for, by the convention: `userData.materialName`
 * first, then the mesh's own name. Returns null when it names no material.
 *
 * @param {object} mesh
 * @param {object} library
 * @returns {string|null}
 */
export function materialNameOf(mesh, library) {
  const fromData = mesh?.userData?.[MATERIAL_KEY];
  if (isMaterialName(fromData) && library.has(fromData)) return fromData;
  if (isMaterialName(mesh?.name) && library.has(mesh.name)) return mesh.name;
  return null;
}

/**
 * Dress a scene's meshes with the library, by material name.
 *
 * Walks the whole tree. A mesh whose `userData.materialName` (or whose `name`)
 * is one of the eight gets that material; everything else is left as it is.
 * An InstancedMesh is a Mesh, so it is dressed too.
 *
 * @param {THREE.Object3D} root a scene, a group, or any object
 * @param {object} library from createMaterialLibrary
 * @param {{assign?:(mesh:object)=>string|null, include?:string[]}} [options]
 *   `assign` replaces the naming convention with your own; `include` limits
 *   the walk to those material names.
 * @returns {number} how many meshes were dressed
 */
export function applyMaterials(root, library, options = {}) {
  if (!root || !library) return 0;
  const assign = options.assign ?? ((mesh) => materialNameOf(mesh, library));
  const include = options.include ? new Set(options.include) : null;
  let count = 0;

  const visit = (node) => {
    if (node?.isMesh) {
      const name = assign(node);
      if (name && library.has(name) && (!include || include.has(name))) {
        node.material = library.get(name);
        count++;
      }
    }
  };

  if (typeof root.traverse === 'function') root.traverse(visit);
  else visit(root);

  return count;
}

/**
 * Dress one mesh directly.
 *
 * @param {object} mesh
 * @param {object} library
 * @param {string} name a material name
 * @returns {object} the mesh
 */
export function setMaterial(mesh, library, name) {
  const material = library.get(name);
  if (!material) throw new Error(`unknown material "${name}"`);
  mesh.material = material;
  return mesh;
}

/**
 * A one-call build for the wiring: the library, with the eight materials
 * already keyed by name.
 *
 * @param {object} [options] as createMaterialLibrary
 */
export function buildMaterials(options = {}) {
  return createMaterialLibrary(options);
}

export { MATERIALS, MATERIAL_NAMES, MATERIAL_BY_NAME, isMaterialName, materialSpec };
