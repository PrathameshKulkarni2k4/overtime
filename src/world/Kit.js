import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * The prop kit for Overtime (M4, environment art).
 *
 * Fourteen props, each built from boxes and cylinders, each merged into one
 * geometry with one material so a whole floor's worth of a prop is a single
 * InstancedMesh, and each carrying a contact-shadow quad so it does not float.
 * Every prop stays under the 300-triangle kit budget: the detail lives in the
 * texture, the silhouette is what has to read.
 *
 * Geometry is authored with the origin on the floor at the centre of the
 * footprint (the ceiling lamp hangs from its origin instead), so a prop is
 * placed by a cell centre and a rotation and nothing else.
 */

/** The triangle ceiling for one prop. */
export const TRIANGLE_BUDGET = 300;

/** How many sides a kit cylinder has. Eight reads round at arm's length. */
const SIDES = 8;

/** A box centred at (x, y, z), in metres. */
function box(width, height, depth, x, y, z) {
  const g = new THREE.BoxGeometry(width, height, depth);
  g.translate(x, y, z);
  return g;
}

/**
 * A cylinder standing on y, centred at (x, z).
 * @param {number} radiusTop
 * @param {number} radiusBottom
 * @param {number} height
 * @param {number} x
 * @param {number} y the height of the cylinder's bottom
 * @param {number} z
 * @param {boolean} [open] leave the caps off when they are hidden
 */
function cylinder(radiusTop, radiusBottom, height, x, y, z, open = false) {
  const g = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, SIDES, 1, open);
  g.translate(x, y + height / 2, z);
  return g;
}

/**
 * The kit, in the order of the prop list. `build` returns the boxes and
 * cylinders of one prop, in its own space; `size` is the bounding size in
 * metres and is what the dressing plan places by.
 */
export const PROP_KIT = [
  {
    id: 'desk',
    name: 'desk',
    // The brief's one fixed size: 1.2 x 0.7 x 0.75 m.
    size: { width: 1.2, height: 0.75, depth: 0.7 },
    material: { color: 0x6b5a44, roughness: 0.8 },
    mount: 'floor',
    build: () => [
      box(1.2, 0.05, 0.7, 0, 0.725, 0), // top
      box(0.4, 0.7, 0.6, -0.38, 0.35, 0), // drawer pedestal
      box(0.06, 0.7, 0.6, 0.57, 0.35, 0), // right panel
      box(0.7, 0.32, 0.04, 0.1, 0.52, -0.28), // modesty panel
    ],
  },
  {
    id: 'officeChair',
    name: 'office chair',
    size: { width: 0.56, height: 0.95, depth: 0.56 },
    material: { color: 0x2b3038, roughness: 0.9 },
    mount: 'floor',
    build: () => [
      box(0.5, 0.09, 0.5, 0, 0.45, 0), // seat
      box(0.5, 0.5, 0.07, 0, 0.72, -0.22), // back
      cylinder(0.04, 0.04, 0.4, 0, 0.02, 0), // gas column
      cylinder(0.28, 0.28, 0.05, 0, 0, 0), // star base
    ],
  },
  {
    id: 'monitor',
    name: 'monitor',
    size: { width: 0.55, height: 0.42, depth: 0.22 },
    material: { color: 0x1e2329, roughness: 0.6 },
    mount: 'floor',
    build: () => [
      box(0.55, 0.34, 0.04, 0, 0.25, 0), // screen
      box(0.06, 0.14, 0.06, 0, 0.07, 0), // neck
      box(0.3, 0.03, 0.2, 0, 0.015, 0.02), // foot
    ],
  },
  {
    id: 'filingCabinet',
    name: 'filing cabinet',
    size: { width: 0.45, height: 1.3, depth: 0.6 },
    material: { color: 0x4b525b, roughness: 0.75 },
    mount: 'floor',
    build: () => [
      box(0.45, 1.3, 0.6, 0, 0.65, 0), // body
      box(0.2, 0.03, 0.03, 0, 0.42, 0.315), // drawer handle
      box(0.2, 0.03, 0.03, 0, 0.72, 0.315),
      box(0.2, 0.03, 0.03, 0, 1.02, 0.315),
    ],
  },
  {
    id: 'bookshelf',
    name: 'bookshelf',
    size: { width: 1.0, height: 1.8, depth: 0.35 },
    material: { color: 0x5a4634, roughness: 0.85 },
    mount: 'floor',
    build: () => [
      box(1.0, 1.8, 0.04, 0, 0.9, -0.155), // back
      box(0.04, 1.8, 0.35, -0.48, 0.9, 0), // side
      box(0.04, 1.8, 0.35, 0.48, 0.9, 0), // side
      box(1.0, 0.04, 0.35, 0, 0.02, 0), // shelf
      box(1.0, 0.04, 0.35, 0, 0.6, 0),
      box(1.0, 0.04, 0.35, 0, 1.2, 0),
      box(1.0, 0.04, 0.35, 0, 1.78, 0),
    ],
  },
  {
    id: 'sofa',
    name: 'sofa',
    size: { width: 1.6, height: 0.8, depth: 0.8 },
    material: { color: 0x3d4450, roughness: 0.95 },
    mount: 'floor',
    build: () => [
      box(1.6, 0.35, 0.8, 0, 0.175, 0), // base
      box(1.6, 0.5, 0.2, 0, 0.55, -0.3), // back
      box(0.2, 0.28, 0.8, -0.7, 0.44, 0), // arm
      box(0.2, 0.28, 0.8, 0.7, 0.44, 0), // arm
    ],
  },
  {
    id: 'liftDoor',
    name: 'lift door',
    // Narrower than the 1.6 m grey door frame so the call panel beside it stays clear.
    size: { width: 1.1, height: 2.18, depth: 0.1 },
    material: { color: 0x2b3138, roughness: 0.5 },
    mount: 'floor',
    build: () => [
      box(0.53, 2.1, 0.1, -0.27, 1.05, 0), // left leaf
      box(0.53, 2.1, 0.1, 0.27, 1.05, 0), // right leaf
      box(1.1, 0.08, 0.12, 0, 2.14, 0), // header
    ],
  },
  {
    id: 'printer',
    name: 'printer',
    size: { width: 0.8, height: 1.0, depth: 0.6 },
    material: { color: 0x4a5058, roughness: 0.8 },
    mount: 'floor',
    build: () => [
      box(0.8, 0.8, 0.6, 0, 0.4, 0), // body
      box(0.8, 0.2, 0.6, 0, 0.9, 0), // top
      box(0.6, 0.04, 0.28, 0, 0.55, 0.4), // output tray
    ],
  },
  {
    id: 'serverRack',
    name: 'server rack',
    size: { width: 0.7, height: 1.8, depth: 0.8 },
    material: { color: 0x1c2228, roughness: 0.7 },
    mount: 'floor',
    build: () => [
      box(0.7, 1.8, 0.8, 0, 0.9, 0), // cabinet
      box(0.6, 0.06, 0.03, 0, 0.45, 0.41), // vent
      box(0.6, 0.06, 0.03, 0, 0.95, 0.41),
      box(0.6, 0.06, 0.03, 0, 1.45, 0.41),
    ],
  },
  {
    id: 'waterCooler',
    name: 'water cooler',
    size: { width: 0.4, height: 1.2, depth: 0.4 },
    material: { color: 0x9aa3ac, roughness: 0.7 },
    mount: 'floor',
    build: () => [
      box(0.4, 0.85, 0.4, 0, 0.425, 0), // cabinet
      cylinder(0.14, 0.14, 0.35, 0, 0.85, 0), // bottle
      box(0.12, 0.06, 0.1, 0, 0.62, 0.22), // tap
    ],
  },
  {
    id: 'plant',
    name: 'plant',
    size: { width: 0.5, height: 1.1, depth: 0.5 },
    material: { color: 0x3f6b45, roughness: 0.95 },
    mount: 'floor',
    build: () => [
      cylinder(0.22, 0.16, 0.35, 0, 0, 0), // pot
      cylinder(0.06, 0.28, 0.6, 0, 0.35, 0), // foliage
    ],
  },
  {
    id: 'phone',
    name: 'phone',
    size: { width: 0.22, height: 0.1, depth: 0.22 },
    material: { color: 0x2a2f36, roughness: 0.6 },
    mount: 'floor',
    build: () => [
      box(0.2, 0.05, 0.22, 0, 0.025, 0), // base
      box(0.22, 0.05, 0.07, 0, 0.075, -0.06), // handset
    ],
  },
  {
    id: 'whiteboard',
    name: 'whiteboard',
    // Free-standing on a stand, so it stands on a floor cell like every other prop.
    size: { width: 1.2, height: 1.9, depth: 0.12 },
    material: { color: 0xd8dde2, roughness: 0.6 },
    mount: 'floor',
    build: () => [
      box(1.2, 0.8, 0.05, 0, 1.45, 0), // board
      box(1.2, 0.05, 0.1, 0, 1.0, 0.02), // marker tray
      box(0.05, 1.05, 0.05, -0.5, 0.525, 0), // leg
      box(0.05, 1.05, 0.05, 0.5, 0.525, 0), // leg
    ],
  },
  {
    id: 'ceilingLamp',
    name: 'ceiling lamp housing',
    size: { width: 0.6, height: 0.12, depth: 0.6 },
    material: { color: 0x3b424c, roughness: 0.7 },
    // Hangs from its origin, which sits on the ceiling plane.
    mount: 'ceiling',
    build: () => [
      box(0.6, 0.08, 0.6, 0, -0.04, 0), // housing
      cylinder(0.08, 0.08, 0.12, 0, -0.16, 0, true), // tube
    ],
  },
];

/** The kit by id. */
export const PROPS = Object.fromEntries(PROP_KIT.map((p) => [p.id, p]));

/** The prop ids, in kit order. */
export const PROP_IDS = PROP_KIT.map((p) => p.id);

/** The number of triangles in a geometry: its index count, or its vertices over three. */
export function triangleCount(geometry) {
  if (!geometry) return 0;
  if (geometry.index) return geometry.index.count / 3;
  const position = geometry.getAttribute('position');
  return position ? position.count / 3 : 0;
}

/** The contact-shadow footprint of a prop: a little wider than the prop itself. */
export function shadowSize(id) {
  const prop = PROPS[id];
  if (!prop) throw new Error(`Unknown prop: ${id}`);
  return { width: prop.size.width * 1.25, depth: prop.size.depth * 1.25 };
}

/** The prop's contact-shadow quad: a flat square lying in the XZ plane. */
export function shadowGeometry(id) {
  const { width, depth } = shadowSize(id);
  const quad = new THREE.PlaneGeometry(width, depth);
  quad.rotateX(-Math.PI / 2);
  return quad;
}

/**
 * The shared contact-shadow material. Double-sided so the same quad works on
 * the ceiling under a hanging lamp.
 */
export function shadowMaterial() {
  return new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * The merged geometry of each prop, built once and cloned per floor so a floor
 * can dispose its own copy without touching the kit's.
 */
const geometryCache = new Map();

/** The merged geometry of a prop, as a fresh copy the caller owns. */
function propGeometry(id) {
  if (!geometryCache.has(id)) {
    const parts = PROPS[id].build();
    const merged = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    geometryCache.set(id, merged);
  }
  return geometryCache.get(id).clone();
}

/**
 * Build one prop: its merged geometry, its one material, its contact-shadow
 * quad, and the triangle count of the geometry.
 * @param {string} id
 */
export function buildProp(id) {
  const prop = PROPS[id];
  if (!prop) throw new Error(`Unknown prop: ${id}`);
  const geometry = propGeometry(id);
  return {
    id,
    name: prop.name,
    size: prop.size,
    mount: prop.mount,
    geometry,
    material: new THREE.MeshStandardMaterial({ ...prop.material }),
    shadowGeometry: shadowGeometry(id),
    shadowMaterial: shadowMaterial(),
    triangles: triangleCount(geometry),
  };
}

/**
 * The prop table: one row per prop with its size in metres, its triangle
 * count, its material colour and its contact-shadow footprint.
 */
export function propTable() {
  return PROP_KIT.map((prop) => {
    const built = buildProp(prop.id);
    const row = {
      id: prop.id,
      name: prop.name,
      width: prop.size.width,
      height: prop.size.height,
      depth: prop.size.depth,
      triangles: built.triangles,
      color: prop.material.color,
      roughness: prop.material.roughness,
      mount: prop.mount,
      shadow: shadowSize(prop.id),
    };
    built.geometry.dispose();
    built.material.dispose();
    built.shadowGeometry.dispose();
    built.shadowMaterial.dispose();
    return row;
  });
}
