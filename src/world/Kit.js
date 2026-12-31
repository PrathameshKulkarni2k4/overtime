import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * The prop kit for Overtime (M6, environment art).
 *
 * Fourteen furniture props and fourteen dressing props. Each is built from
 * boxes and cylinders, each merged into one geometry with one material so a
 * whole floor's worth of a prop is a single InstancedMesh, and each carrying a
 * contact-shadow quad so it does not float. Every prop stays under the
 * 300-triangle kit budget: the silhouette is what has to read, the detail is a
 * bevelled or segmented part rather than a single box.
 *
 * Geometry is authored with the origin on the floor at the centre of the
 * footprint (the ceiling lamp hangs from its origin instead, and a wall prop
 * is centred on its own origin and hung at the height the kit names), so a
 * prop is placed by a cell and a rotation and nothing else.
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

/** A box turned about the vertical axis by `turn` radians, centred at (x, y, z). */
function boxTurned(width, height, depth, x, y, z, turn) {
  const g = new THREE.BoxGeometry(width, height, depth);
  g.rotateY(turn);
  g.translate(x, y, z);
  return g;
}

/**
 * A bevelled box: the body, plus a slightly inset cap on top. Two boxes, but
 * the silhouette gets a chamfer where a single box would show a hard corner.
 * `y` is the centre of the whole thing, as in `box`.
 */
function bevelBox(width, height, depth, x, y, z, bevel = 0.03) {
  const b = Math.min(bevel, height / 3, width / 4, depth / 4);
  return [
    box(width, height - b, depth, x, y - b / 2, z),
    box(width - b * 2, b, depth - b * 2, x, y + height / 2 - b / 2, z),
  ];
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

/** A disc: a cylinder lying on its side, its axis along z, centred at (x, y, z). */
function disc(radius, thickness, x, y, z) {
  const g = new THREE.CylinderGeometry(radius, radius, thickness, SIDES, 1, false);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/**
 * The kit, in the order of the prop list. `build` returns the boxes and
 * cylinders of one prop, in its own space; `size` is the bounding size in
 * metres and is what the dressing plan places by.
 *
 * `mount` is 'floor' (stands on a cell), 'ceiling' (hangs from the ceiling
 * plane at its origin) or 'wall' (fixed to a wall face, centred on its origin,
 * hung at `hangHeight` metres).
 */
export const PROP_KIT = [
  // ------------------------------------------------------------ furniture
  {
    id: 'desk',
    name: 'desk',
    // The brief's one fixed size: 1.2 x 0.7 x 0.75 m.
    size: { width: 1.2, height: 0.75, depth: 0.7 },
    material: { color: 0x6b5a44, roughness: 0.8 },
    mount: 'floor',
    detail: 'drawer pedestal, two drawer fronts with handles, modesty panel, cable grommet',
    build: () => [
      box(1.2, 0.04, 0.7, 0, 0.73, 0), // top slab
      box(1.14, 0.02, 0.62, 0, 0.7, 0), // top under-rail, the bevel read
      box(0.38, 0.68, 0.58, -0.4, 0.34, 0), // drawer pedestal
      box(0.34, 0.2, 0.03, -0.4, 0.55, 0.29), // upper drawer front
      box(0.12, 0.02, 0.03, -0.4, 0.55, 0.315), // upper handle
      box(0.34, 0.3, 0.03, -0.4, 0.22, 0.29), // lower drawer front
      box(0.12, 0.02, 0.03, -0.4, 0.22, 0.315), // lower handle
      box(0.06, 0.68, 0.58, 0.57, 0.34, 0), // right panel
      box(0.74, 0.3, 0.04, 0.1, 0.5, -0.26), // modesty panel
      cylinder(0.03, 0.03, 0.02, 0.42, 0.75, -0.26), // cable grommet
    ],
  },
  {
    id: 'officeChair',
    name: 'office chair',
    size: { width: 0.56, height: 0.95, depth: 0.56 },
    material: { color: 0x2b3038, roughness: 0.9 },
    mount: 'floor',
    detail: 'five-star base on casters, gas column, back with a top rail, two armrests',
    build: () => {
      const parts = [
        box(0.48, 0.08, 0.46, 0, 0.46, 0), // seat
        box(0.46, 0.42, 0.06, 0, 0.74, -0.21), // back
        box(0.42, 0.05, 0.05, 0, 0.93, -0.21), // back top rail
        box(0.05, 0.16, 0.05, -0.25, 0.58, -0.06), // armrest post
        box(0.05, 0.16, 0.05, 0.25, 0.58, -0.06),
        box(0.07, 0.04, 0.26, -0.25, 0.68, -0.04), // armrest pad
        box(0.07, 0.04, 0.26, 0.25, 0.68, -0.04),
        cylinder(0.035, 0.035, 0.36, 0, 0.06, 0), // gas column
        cylinder(0.06, 0.06, 0.06, 0, 0.02, 0), // base hub
      ];
      // The five-star base: one arm and one caster per star point.
      for (let i = 0; i < 5; i++) {
        const turn = (i / 5) * Math.PI * 2;
        const dx = Math.sin(turn);
        const dz = Math.cos(turn);
        parts.push(boxTurned(0.05, 0.04, 0.3, dx * 0.16, 0.055, dz * 0.16, turn));
        parts.push(box(0.06, 0.05, 0.06, dx * 0.28, 0.025, dz * 0.28));
      }
      return parts;
    },
  },
  {
    id: 'monitor',
    name: 'monitor',
    size: { width: 0.55, height: 0.42, depth: 0.22 },
    material: { color: 0x1e2329, roughness: 0.6 },
    mount: 'floor',
    detail: 'bezel with a screen face set into it, neck and a wide foot',
    build: () => [
      box(0.55, 0.34, 0.03, 0, 0.25, 0), // bezel
      box(0.5, 0.29, 0.012, 0, 0.25, 0.02), // screen face
      box(0.55, 0.02, 0.05, 0, 0.07, 0.01), // chin
      box(0.07, 0.14, 0.05, 0, 0.08, -0.02), // neck
      box(0.32, 0.02, 0.2, 0, 0.01, 0.02), // foot
      box(0.1, 0.03, 0.08, 0, 0.035, 0), // foot stem
    ],
  },
  {
    id: 'filingCabinet',
    name: 'filing cabinet',
    size: { width: 0.45, height: 1.3, depth: 0.6 },
    material: { color: 0x4b525b, roughness: 0.75 },
    mount: 'floor',
    detail: 'three segmented drawer fronts, handles and label holders, top cap',
    build: () => {
      const parts = [
        box(0.45, 1.2, 0.6, 0, 0.64, 0), // body
        box(0.47, 0.04, 0.62, 0, 1.28, 0), // top cap
        box(0.41, 0.04, 0.56, 0, 0.02, 0), // plinth
      ];
      for (const y of [0.35, 0.73, 1.11]) {
        parts.push(box(0.4, 0.34, 0.02, 0, y, 0.31)); // drawer front
        parts.push(box(0.18, 0.025, 0.025, 0, y, 0.33)); // handle
        parts.push(box(0.1, 0.04, 0.01, 0, y + 0.13, 0.325)); // label holder
      }
      return parts;
    },
  },
  {
    id: 'bookshelf',
    name: 'bookshelf',
    size: { width: 1.0, height: 1.8, depth: 0.35 },
    material: { color: 0x5a4634, roughness: 0.85 },
    mount: 'floor',
    detail: 'four shelves, two sides, a back panel and books standing on two shelves',
    build: () => [
      box(1.0, 1.8, 0.03, 0, 0.9, -0.16), // back
      box(0.04, 1.8, 0.35, -0.48, 0.9, 0), // side
      box(0.04, 1.8, 0.35, 0.48, 0.9, 0), // side
      box(1.0, 0.03, 0.33, 0, 0.02, 0), // shelf
      box(1.0, 0.03, 0.33, 0, 0.6, 0),
      box(1.0, 0.03, 0.33, 0, 1.2, 0),
      box(1.0, 0.03, 0.33, 0, 1.78, 0),
      // Books: four standing on the middle shelf, two on the one above.
      box(0.06, 0.26, 0.22, -0.38, 0.745, 0.02),
      box(0.05, 0.24, 0.22, -0.3, 0.735, 0.02),
      box(0.07, 0.28, 0.22, -0.22, 0.755, 0.02),
      box(0.05, 0.22, 0.22, -0.14, 0.725, 0.02),
      box(0.06, 0.25, 0.22, 0.3, 1.345, 0.02),
      box(0.05, 0.23, 0.22, 0.38, 1.335, 0.02),
    ],
  },
  {
    id: 'sofa',
    name: 'sofa',
    size: { width: 1.6, height: 0.8, depth: 0.8 },
    material: { color: 0x3d4450, roughness: 0.95 },
    mount: 'floor',
    detail: 'two seat cushions, two back cushions, two arms, four feet',
    build: () => [
      box(1.6, 0.3, 0.8, 0, 0.25, 0), // base
      box(1.6, 0.45, 0.18, 0, 0.575, -0.31), // back
      box(0.18, 0.3, 0.8, -0.71, 0.55, 0), // arm
      box(0.18, 0.3, 0.8, 0.71, 0.55, 0), // arm
      box(0.58, 0.12, 0.6, -0.32, 0.46, 0.05), // seat cushion
      box(0.58, 0.12, 0.6, 0.32, 0.46, 0.05),
      box(0.56, 0.3, 0.1, -0.32, 0.62, -0.2), // back cushion
      box(0.56, 0.3, 0.1, 0.32, 0.62, -0.2),
      box(0.08, 0.1, 0.08, -0.68, 0.05, 0.3), // foot
      box(0.08, 0.1, 0.08, 0.68, 0.05, 0.3),
      box(0.08, 0.1, 0.08, -0.68, 0.05, -0.3),
      box(0.08, 0.1, 0.08, 0.68, 0.05, -0.3),
    ],
  },
  {
    id: 'liftDoor',
    name: 'lift door',
    // Narrower than the 1.6 m grey door frame so the call panel beside it stays clear.
    size: { width: 1.1, height: 2.18, depth: 0.1 },
    material: { color: 0x2b3138, roughness: 0.5 },
    mount: 'floor',
    detail: 'two leaves, a header, two jamb strips and a sill',
    build: () => [
      box(0.5, 2.1, 0.08, -0.26, 1.05, 0), // left leaf
      box(0.5, 2.1, 0.08, 0.26, 1.05, 0), // right leaf
      box(1.1, 0.08, 0.12, 0, 2.14, 0), // header
      box(0.04, 2.12, 0.12, -0.53, 1.06, 0), // jamb
      box(0.04, 2.12, 0.12, 0.53, 1.06, 0), // jamb
      box(1.1, 0.02, 0.12, 0, 0.01, 0), // sill
    ],
  },
  {
    id: 'printer',
    name: 'printer',
    size: { width: 0.8, height: 1.0, depth: 0.6 },
    material: { color: 0x4a5058, roughness: 0.8 },
    mount: 'floor',
    detail: 'segmented body, scanner lid, output tray, paper drawer and control panel',
    build: () => [
      box(0.78, 0.6, 0.58, 0, 0.3, 0), // lower body
      box(0.8, 0.3, 0.6, 0, 0.75, 0), // upper body
      box(0.76, 0.1, 0.56, 0, 0.95, 0), // scanner lid
      box(0.6, 0.03, 0.3, 0, 0.62, 0.42), // output tray
      box(0.7, 0.3, 0.03, 0, 0.3, 0.3), // paper drawer
      box(0.2, 0.03, 0.03, 0, 0.42, 0.32), // drawer handle
      box(0.24, 0.05, 0.12, 0.24, 0.92, 0.28), // control panel
    ],
  },
  {
    id: 'serverRack',
    name: 'server rack',
    size: { width: 0.7, height: 1.8, depth: 0.8 },
    material: { color: 0x1c2228, roughness: 0.7 },
    mount: 'floor',
    detail: 'three vents, four LED nubs, two door handles, top cap and plinth',
    build: () => [
      box(0.7, 1.74, 0.8, 0, 0.91, 0), // cabinet
      box(0.72, 0.06, 0.82, 0, 1.77, 0), // top cap
      box(0.64, 0.04, 0.74, 0, 0.02, 0), // plinth
      box(0.56, 0.07, 0.03, 0, 0.45, 0.41), // vent
      box(0.56, 0.07, 0.03, 0, 0.95, 0.41),
      box(0.56, 0.07, 0.03, 0, 1.45, 0.41),
      box(0.035, 0.02, 0.02, -0.18, 0.62, 0.41), // LED nub
      box(0.035, 0.02, 0.02, -0.1, 0.62, 0.41),
      box(0.035, 0.02, 0.02, 0.1, 0.62, 0.41),
      box(0.035, 0.02, 0.02, 0.18, 0.62, 0.41),
      box(0.03, 0.3, 0.03, -0.12, 1.05, 0.41), // door handle
      box(0.03, 0.3, 0.03, 0.12, 1.05, 0.41),
    ],
  },
  {
    id: 'waterCooler',
    name: 'water cooler',
    size: { width: 0.4, height: 1.2, depth: 0.4 },
    material: { color: 0x9aa3ac, roughness: 0.7 },
    mount: 'floor',
    detail: 'bottle with a neck ring, tap, drip tray, cup tube, plinth',
    build: () => [
      box(0.4, 0.85, 0.4, 0, 0.425, 0), // cabinet
      box(0.36, 0.04, 0.36, 0, 0.02, 0), // plinth
      cylinder(0.14, 0.12, 0.32, 0, 0.85, 0), // bottle
      cylinder(0.05, 0.05, 0.03, 0, 1.17, 0), // bottle cap
      box(0.12, 0.05, 0.1, 0, 0.6, 0.22), // tap
      box(0.26, 0.03, 0.06, 0, 0.5, 0.22), // drip tray
      cylinder(0.04, 0.04, 0.14, -0.16, 0.5, 0.12), // cup tube
    ],
  },
  {
    id: 'plant',
    name: 'plant',
    size: { width: 0.5, height: 1.1, depth: 0.5 },
    material: { color: 0x3f6b45, roughness: 0.95 },
    mount: 'floor',
    detail: 'tapered pot with a rim, trunk, two tiers of foliage',
    build: () => [
      cylinder(0.22, 0.16, 0.34, 0, 0, 0), // pot
      cylinder(0.24, 0.22, 0.05, 0, 0.34, 0), // rim
      cylinder(0.035, 0.05, 0.3, 0, 0.39, 0), // trunk
      cylinder(0.07, 0.3, 0.34, 0, 0.62, 0), // lower foliage
      cylinder(0.04, 0.24, 0.2, 0, 0.88, 0), // upper foliage
    ],
  },
  {
    id: 'phone',
    name: 'phone',
    size: { width: 0.22, height: 0.1, depth: 0.22 },
    material: { color: 0x2a2f36, roughness: 0.6 },
    mount: 'floor',
    detail: 'keypad plate, handset with two ends',
    build: () => [
      box(0.2, 0.05, 0.22, 0, 0.025, 0), // base
      box(0.16, 0.02, 0.1, 0, 0.05, 0.05), // keypad
      box(0.22, 0.05, 0.07, 0, 0.06, -0.07), // handset
      box(0.05, 0.03, 0.07, -0.09, 0.085, -0.07), // earpiece
      box(0.05, 0.03, 0.07, 0.09, 0.085, -0.07), // mouthpiece
    ],
  },
  {
    id: 'whiteboard',
    name: 'whiteboard',
    // Free-standing on a stand, so it stands on a floor cell like every other prop.
    size: { width: 1.2, height: 1.9, depth: 0.12 },
    material: { color: 0xd8dde2, roughness: 0.6 },
    mount: 'floor',
    detail: 'framed board on two legs with feet, a marker tray and two markers',
    build: () => [
      box(1.2, 0.8, 0.05, 0, 1.45, 0), // board
      box(1.24, 0.04, 0.07, 0, 1.87, 0), // top rail
      box(1.24, 0.04, 0.07, 0, 1.03, 0), // bottom rail
      box(1.1, 0.03, 0.1, 0, 1.0, 0.05), // marker tray
      box(0.05, 1.05, 0.05, -0.5, 0.525, 0), // leg
      box(0.05, 1.05, 0.05, 0.5, 0.525, 0), // leg
      box(0.09, 0.04, 0.34, -0.5, 0.02, 0), // foot
      box(0.09, 0.04, 0.34, 0.5, 0.02, 0), // foot
      box(0.1, 0.03, 0.03, -0.2, 1.03, 0.06), // marker
      box(0.1, 0.03, 0.03, 0.2, 1.03, 0.06), // marker
    ],
  },
  {
    id: 'ceilingLamp',
    name: 'ceiling lamp housing',
    size: { width: 0.6, height: 0.12, depth: 0.6 },
    material: { color: 0x3b424c, roughness: 0.7 },
    // Hangs from its origin, which sits on the ceiling plane.
    mount: 'ceiling',
    detail: 'housing, diffuser plate, two tubes and two mounting brackets',
    build: () => [
      box(0.6, 0.06, 0.6, 0, -0.03, 0), // housing
      box(0.5, 0.02, 0.5, 0, -0.07, 0), // diffuser
      cylinder(0.05, 0.05, 0.06, -0.14, -0.13, 0), // tube
      cylinder(0.05, 0.05, 0.06, 0.14, -0.13, 0), // tube
      box(0.08, 0.02, 0.08, -0.22, -0.07, 0), // bracket
      box(0.08, 0.02, 0.08, 0.22, -0.07, 0), // bracket
    ],
  },

  // ------------------------------------------------------- dressing props
  {
    id: 'mug',
    name: 'mug',
    size: { width: 0.12, height: 0.1, depth: 0.12 },
    material: { color: 0x8c97a3, roughness: 0.5 },
    mount: 'floor',
    detail: 'tapered cup with a handle',
    build: () => [
      cylinder(0.045, 0.04, 0.1, 0, 0, 0), // cup
      box(0.03, 0.07, 0.02, 0.055, 0.05, 0), // handle
    ],
  },
  {
    id: 'paperStack',
    name: 'paper stack',
    size: { width: 0.22, height: 0.06, depth: 0.3 },
    material: { color: 0xe9e6e0, roughness: 0.9 },
    mount: 'floor',
    detail: 'four sheets, each a little out of true',
    build: () => [
      box(0.22, 0.015, 0.3, 0, 0.008, 0),
      box(0.21, 0.015, 0.29, 0.01, 0.023, -0.005),
      box(0.22, 0.015, 0.3, -0.008, 0.038, 0.004),
      box(0.2, 0.01, 0.28, 0.006, 0.05, -0.01),
    ],
  },
  {
    id: 'keyboard',
    name: 'keyboard',
    size: { width: 0.44, height: 0.04, depth: 0.16 },
    material: { color: 0x1e2329, roughness: 0.6 },
    mount: 'floor',
    detail: 'case with three key rows',
    build: () => [
      box(0.44, 0.02, 0.16, 0, 0.01, 0), // case
      box(0.4, 0.012, 0.035, 0, 0.026, -0.045), // key row
      box(0.4, 0.012, 0.035, 0, 0.026, 0), // key row
      box(0.4, 0.012, 0.035, 0, 0.026, 0.045), // key row
    ],
  },
  {
    id: 'stickyNote',
    name: 'sticky note',
    size: { width: 0.08, height: 0.02, depth: 0.08 },
    material: { color: 0xffe2b0, roughness: 0.9 },
    mount: 'floor',
    detail: 'a pad with one sheet lifting off it',
    build: () => [
      box(0.08, 0.015, 0.08, 0, 0.008, 0), // pad
      box(0.07, 0.008, 0.06, 0.006, 0.019, 0.01), // lifting sheet
    ],
  },
  {
    id: 'wallClock',
    name: 'wall clock',
    size: { width: 0.36, height: 0.36, depth: 0.06 },
    material: { color: 0xd8dde2, roughness: 0.6 },
    mount: 'wall',
    // Hung with its centre this far above the slab.
    hangHeight: 2.05,
    detail: 'rim, face and two hands',
    build: () => [
      disc(0.18, 0.05, 0, 0, 0), // rim
      disc(0.155, 0.02, 0, 0, 0.03), // face
      box(0.015, 0.07, 0.008, 0.015, 0.02, 0.045), // hour hand
      box(0.012, 0.11, 0.008, -0.01, 0.03, 0.045), // minute hand
    ],
  },
  {
    id: 'exitSign',
    name: 'exit sign',
    size: { width: 0.44, height: 0.18, depth: 0.06 },
    material: { color: 0xa63a2b, roughness: 0.5, emissive: 0xa63a2b, emissiveIntensity: 0.9 },
    mount: 'wall',
    hangHeight: 2.28,
    detail: 'lit box with a glowing face and two hanging brackets',
    build: () => [
      box(0.44, 0.18, 0.05, 0, 0, 0), // body
      box(0.36, 0.12, 0.02, 0, 0, 0.03), // face
      box(0.03, 0.06, 0.03, -0.16, 0.11, -0.01), // bracket
      box(0.03, 0.06, 0.03, 0.16, 0.11, -0.01), // bracket
    ],
  },
  {
    id: 'fireExtinguisher',
    name: 'fire extinguisher',
    size: { width: 0.2, height: 0.55, depth: 0.2 },
    material: { color: 0xa63a2b, roughness: 0.5 },
    mount: 'floor',
    detail: 'cylinder body, neck, valve head, hose and a base ring',
    build: () => [
      cylinder(0.09, 0.09, 0.42, 0, 0.05, 0), // body
      cylinder(0.035, 0.035, 0.06, 0, 0.47, 0), // neck
      box(0.08, 0.05, 0.1, 0, 0.5, 0.02), // valve head
      box(0.03, 0.22, 0.03, 0.075, 0.3, 0.05), // hose
      box(0.2, 0.05, 0.2, 0, 0.025, 0), // base ring
    ],
  },
  {
    id: 'coatStand',
    name: 'coat stand',
    size: { width: 0.5, height: 1.75, depth: 0.5 },
    material: { color: 0x5a4634, roughness: 0.85 },
    mount: 'floor',
    detail: 'weighted base, pole, top knob and three hooks',
    build: () => {
      const parts = [
        cylinder(0.24, 0.26, 0.04, 0, 0, 0), // base
        cylinder(0.025, 0.025, 1.66, 0, 0.04, 0), // pole
        cylinder(0.04, 0.03, 0.05, 0, 1.7, 0), // knob
      ];
      for (let i = 0; i < 3; i++) {
        const turn = (i / 3) * Math.PI * 2;
        parts.push(boxTurned(0.03, 0.03, 0.16, Math.sin(turn) * 0.08, 1.55, Math.cos(turn) * 0.08, turn));
      }
      return parts;
    },
  },
  {
    id: 'bin',
    name: 'bin',
    size: { width: 0.3, height: 0.4, depth: 0.3 },
    material: { color: 0x4b525b, roughness: 0.75 },
    mount: 'floor',
    detail: 'tapered body with a rim',
    build: () => [
      cylinder(0.15, 0.12, 0.36, 0, 0, 0), // body
      cylinder(0.16, 0.15, 0.04, 0, 0.36, 0), // rim
    ],
  },
  {
    id: 'floorLamp',
    name: 'floor lamp',
    size: { width: 0.4, height: 1.6, depth: 0.4 },
    material: { color: 0xffe2b0, roughness: 0.7 },
    mount: 'floor',
    detail: 'weighted base, pole, tapered shade and a top ring',
    build: () => [
      cylinder(0.18, 0.2, 0.03, 0, 0, 0), // base
      cylinder(0.02, 0.02, 1.25, 0, 0.03, 0), // pole
      cylinder(0.13, 0.22, 0.28, 0, 1.28, 0), // shade
      cylinder(0.14, 0.14, 0.03, 0, 1.55, 0), // top ring
    ],
  },
  {
    id: 'doorFrame',
    name: 'door frame',
    // Spans one cell: the jambs sit on the cell's side walls, the passage runs through it.
    size: { width: 2.0, height: 2.2, depth: 0.16 },
    material: { color: 0x3b4652, roughness: 0.6 },
    mount: 'floor',
    detail: 'two jambs, a lintel and two architrave strips',
    build: () => [
      box(0.08, 2.05, 0.16, -0.96, 1.025, 0), // jamb
      box(0.08, 2.05, 0.16, 0.96, 1.025, 0), // jamb
      box(2.0, 0.1, 0.16, 0, 2.1, 0), // lintel
      box(0.12, 2.05, 0.03, -0.94, 1.025, 0.085), // architrave
      box(0.12, 2.05, 0.03, 0.94, 1.025, 0.085), // architrave
    ],
  },
  {
    id: 'skirting',
    name: 'skirting strip',
    // One cell wide: the strip runs along the base of the wall face it is placed on.
    size: { width: 2.0, height: 0.1, depth: 0.03 },
    material: { color: 0x3b4652, roughness: 0.6 },
    mount: 'floor',
    detail: 'a strip with a bevelled top edge',
    build: () => [
      box(2.0, 0.09, 0.025, 0, 0.045, 0), // strip
      box(2.0, 0.015, 0.02, 0, 0.097, 0), // top bevel
    ],
  },
  {
    id: 'cardboardBox',
    name: 'cardboard box',
    size: { width: 0.5, height: 0.4, depth: 0.4 },
    material: { color: 0x6b5a44, roughness: 0.95 },
    mount: 'floor',
    detail: 'open box with two folded flaps and a tape run',
    build: () => [
      box(0.5, 0.36, 0.4, 0, 0.18, 0), // body
      box(0.5, 0.03, 0.14, 0, 0.375, -0.13), // flap
      box(0.5, 0.03, 0.14, 0, 0.375, 0.13), // flap
      box(0.08, 0.02, 0.4, 0, 0.4, 0), // tape
    ],
  },
  {
    id: 'cableRun',
    name: 'cable run',
    size: { width: 0.6, height: 0.06, depth: 1.6 },
    material: { color: 0x1c2228, roughness: 0.8 },
    mount: 'floor',
    detail: 'three cables taped down the floor with two clips',
    build: () => [
      box(0.05, 0.03, 1.6, -0.08, 0.015, 0), // cable
      box(0.05, 0.03, 1.6, 0.08, 0.015, 0), // cable
      boxTurned(0.05, 0.03, 1.5, 0.01, 0.015, 0, 0.14), // cable crossing
      box(0.24, 0.02, 0.06, 0, 0.01, -0.5), // clip
      box(0.24, 0.02, 0.06, 0, 0.01, 0.5), // clip
    ],
  },
];

/** The kit by id. */
export const PROPS = Object.fromEntries(PROP_KIT.map((p) => [p.id, p]));

/** The prop ids, in kit order. */
export const PROP_IDS = PROP_KIT.map((p) => p.id);

/** The fourteen furniture props the brief's first list names. */
export const FURNITURE_IDS = PROP_IDS.slice(0, 14);

/** The dressing props added on top of the furniture. */
export const DRESSING_IDS = PROP_IDS.slice(14);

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

/** The merged geometry of a prop, built on first use and kept. */
function cachedGeometry(id) {
  if (!geometryCache.has(id)) {
    const parts = PROPS[id].build();
    const merged = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    geometryCache.set(id, merged);
  }
  return geometryCache.get(id);
}

/** The merged geometry of a prop, as a fresh copy the caller owns. */
function propGeometry(id) {
  return cachedGeometry(id).clone();
}

/**
 * Build every prop's merged geometry now, so that a floor's build time is the
 * cost of cloning and instancing and never the cost of merging a prop the
 * floor happens to be the first to carry. Called once when the kit loads.
 */
export function warmKit() {
  for (const id of PROP_IDS) cachedGeometry(id);
  return geometryCache.size;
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
  const material = new THREE.MeshStandardMaterial({ ...prop.material });
  return {
    id,
    name: prop.name,
    size: prop.size,
    mount: prop.mount,
    hangHeight: prop.hangHeight ?? 0,
    geometry,
    material,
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
      detail: prop.detail,
      shadow: shadowSize(prop.id),
    };
    built.geometry.dispose();
    built.material.dispose();
    built.shadowGeometry.dispose();
    built.shadowMaterial.dispose();
    return row;
  });
}

// The merged geometry of the whole kit is built once, here, so that no floor
// build pays for a prop it happens to be the first to carry.
warmKit();
