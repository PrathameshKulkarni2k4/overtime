/**
 * The material library: one THREE.MeshStandardMaterial per name in
 * ./palette.js, each wearing the maps from ./textures.js.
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
 *
 * M6 adds two things to every material: a height map (the same field the
 * normal map comes from) and, for the wall, the floor and the dado, the
 * parallax occlusion patch on the standard material's fragment shader. Both
 * are switched from the options this file takes, so nothing outside the art
 * module has to change:
 *
 *   createMaterialLibrary({ parallax: { enabled: true, strength: 1, steps: 12 } })
 *   library.setParallax({ enabled: false })     // back to the plain material
 */

import * as THREE from 'three';
import { MATERIALS, MATERIAL_NAMES, MATERIAL_BY_NAME, isMaterialName, materialSpec } from './palette.js';
import { createTextureSet, disposeTextureSet } from './textures.js';
import {
  PARALLAX_DEFAULTS,
  PARALLAX_MATERIALS,
  hasParallax,
  installParallax,
  normalizeParallax,
  setMaterialParallax,
} from './parallax.js';

/** The key on a mesh's userData that names its material. */
export const MATERIAL_KEY = 'materialName';

/**
 * Build one MeshStandardMaterial for a material spec.
 *
 * @param {object} spec a spec from ./palette.js
 * @param {object} [textures] its texture set from ./textures.js
 * @param {{parallax?:object}} [options] `parallax` is the switch described in
 *   ./parallax.js; it only takes effect on the wall, the floor and the dado.
 * @returns {THREE.MeshStandardMaterial}
 */
export function createMaterial(spec, textures = null, options = {}) {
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
  // The normal map carries the relief; the scale turns it up until it reads
  // under a single lamp. Per material, from the palette.
  if (material.normalMap) {
    const scale = spec.normalScale ?? 1;
    material.normalScale.set(scale, scale);
  }
  // Glass: see through it, and do not let it write depth over what is behind.
  if (spec.transparent) material.depthWrite = false;
  material.userData.materialName = spec.name;

  // The height map is not a material slot of three's: the parallax shader
  // reads it as its own uniform, so it lives on userData for the wiring and
  // the tests to find.
  material.userData.heightMap = textures?.heightMap ?? null;

  // A surface that makes its own light — the ceiling light panel. The glow is
  // an emissive colour plus an emissive map on the standard material, so a
  // ceiling of them costs no lights at all; the frame of the panel writes
  // black into the map and stays dark.
  if (spec.emissive !== undefined) {
    material.emissive.setHex(spec.emissive);
    material.emissiveIntensity = spec.emissiveIntensity ?? 1;
    material.emissiveMap = textures?.emissiveMap ?? null;
  }

  const parallax = normalizeParallax(options.parallax ?? PARALLAX_DEFAULTS);
  if (hasParallax(spec.name) && textures?.heightMap) {
    installParallax(material, parallax, textures.heightMap, spec.parallaxDepth ?? 0);
  } else {
    material.userData.parallax = {
      enabled: false,
      strength: parallax.strength,
      steps: parallax.steps,
      depth: spec.parallaxDepth ?? 0,
      applied: false,
      uniforms: null,
    };
  }

  material.needsUpdate = true;
  return material;
}

/**
 * Build the material library and their textures.
 *
 * @param {{scale?:number, anisotropy?:number, colorSize?:number,
 *          roughnessSize?:number, normalSize?:number, heightSize?:number,
 *          parallax?:object, names?:string[]}} [options] `scale` shrinks the
 *   map sizes (0.5 gives 512 / 256 / 256 / 256) for a machine that cannot
 *   spare the full set; `parallax` is the switch from ./parallax.js;
 *   `names` builds a subset of the library.
 * @returns {{materials: Record<string, THREE.MeshStandardMaterial>,
 *            names: string[], textures: Record<string, object>,
 *            parallax: object,
 *            get(name:string): THREE.MeshStandardMaterial|undefined,
 *            has(name:string): boolean,
 *            setParallax(options?:object): object,
 *            apply(root:object, options?:object): number,
 *            dispose(): void, revive(): void}}
 */
export function createMaterialLibrary(options = {}) {
  const names = options.names ?? MATERIAL_NAMES;
  const materials = {};
  const textures = {};
  const parallax = normalizeParallax(options.parallax ?? PARALLAX_DEFAULTS);

  for (const name of names) {
    const spec = materialSpec(name);
    const set = createTextureSet(name, options);
    textures[name] = set;
    materials[name] = createMaterial(spec, set, { parallax });
  }

  const library = {
    materials,
    names: [...names],
    textures,
    /** The parallax switch this library was built with. */
    parallax: { ...parallax },
    get(name) {
      return materials[name];
    },
    has(name) {
      return Object.prototype.hasOwnProperty.call(materials, name);
    },
    /**
     * Turn parallax off (or change its depth and step count) after the
     * library was built. The depth and the steps are uniform values and cost
     * nothing; switching `enabled` changes the program, so those materials are
     * flagged for a recompile.
     *
     * @param {{enabled?:boolean, strength?:number, steps?:number}} [next]
     * @returns {object} the library, so it chains
     */
    setParallax(next = {}) {
      const config = normalizeParallax({
        enabled: next.enabled === undefined ? library.parallax.enabled : next.enabled,
        strength: next.strength === undefined ? library.parallax.strength : next.strength,
        steps: next.steps === undefined ? library.parallax.steps : next.steps,
      });
      library.parallax = config;
      for (const name of Object.keys(materials)) {
        const record = materials[name].userData.parallax;
        if (!record || !record.uniforms) continue;
        setMaterialParallax(materials[name], config);
      }
      return library;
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
        material.userData.heightMap && (material.userData.heightMap.needsUpdate = true);
        material.emissiveMap && (material.emissiveMap.needsUpdate = true);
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
export { PARALLAX_MATERIALS, hasParallax };
