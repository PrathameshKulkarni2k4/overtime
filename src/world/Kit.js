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
    // Brushed steel, the same as the surround World.buildLift() stands round it.
    material: { color: 0x8a929b, roughness: 0.35, metalness: 0.9 },
    mount: 'floor',
    detail: 'two leaves parted by a centre seam, a kick plate and two leading-edge strips',
    build: () => [
      box(0.542, 2.18, 0.05, -0.279, 1.09, 0), // left leaf
      box(0.542, 2.18, 0.05, 0.279, 1.09, 0), // right leaf
      box(1.06, 0.16, 0.06, 0, 0.12, 0), // kick plate
      box(0.02, 2.18, 0.062, -0.54, 1.09, 0), // leading edge
      box(0.02, 2.18, 0.062, 0.54, 1.09, 0), // leading edge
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
    detail: 'two jambs, a lintel, architraves both sides and a threshold',
    build: () => [
      box(0.08, 2.05, 0.16, -0.96, 1.025, 0), // jamb
      box(0.08, 2.05, 0.16, 0.96, 1.025, 0), // jamb
      box(2.0, 0.1, 0.16, 0, 2.1, 0), // lintel
      box(0.12, 2.05, 0.03, -0.94, 1.025, 0.085), // architrave, near face
      box(0.12, 2.05, 0.03, 0.94, 1.025, 0.085),
      box(0.12, 2.05, 0.03, -0.94, 1.025, -0.085), // architrave, far face
      box(0.12, 2.05, 0.03, 0.94, 1.025, -0.085),
      box(1.92, 0.1, 0.03, 0, 2.1, 0.085), // head architrave
      box(1.92, 0.1, 0.03, 0, 2.1, -0.085),
      box(1.84, 0.02, 0.16, 0, 0.01, 0), // threshold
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

// ==========================================================================
// The office shell (M7 look pass)
// ==========================================================================
//
// The pieces that make a room read as an office rather than a grey box: the
// lift's brushed-steel surround, the per-floor task object, the reception desk
// and the glazed screens.
//
// Each builder returns a list of `{ material, geometry }`. `material` is a name
// from the art material library (./art/palette.js — plaster, dado, carpet,
// ceiling, metal, glass, laminate, paper), so applyMaterials() dresses the
// piece the same way it dresses the walls; World merges every piece of one
// material into a single mesh, so a whole floor's worth of steel is one draw
// call. Geometry is in the floor's own space, in metres, with the origin on the
// slab at the centre of the cell the piece stands on.

/** One shell piece: its material name and its geometry. */
function part(material, geometry) {
  return { material, geometry };
}

/** Move a list of parts on the slab: an optional quarter turn, then a shift. */
function moveParts(parts, x, z, turn = 0) {
  for (const p of parts) {
    if (turn) p.geometry.rotateY(turn);
    p.geometry.translate(x, 0, z);
  }
  return parts;
}

/**
 * Merge a list of `{ material, geometry }` into one geometry per material —
 * one mesh, one draw call per material for the whole floor.
 * @param {Array<{material:string, geometry:object}>} parts
 * @returns {Array<{material:string, geometry:object}>}
 */
export function mergeByMaterial(parts) {
  const buckets = new Map();
  for (const { material, geometry } of parts) {
    if (!buckets.has(material)) buckets.set(material, []);
    buckets.get(material).push(geometry);
  }
  const out = [];
  for (const [material, list] of buckets) {
    let merged;
    if (list.length === 1) {
      merged = list[0];
    } else {
      merged = mergeGeometries(list, false);
      for (const geometry of list) geometry.dispose();
    }
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    out.push({ material, geometry: merged });
  }
  return out;
}

/**
 * The lift portal: a brushed-steel surround round the opening, a sill plate,
 * the recessed pocket the leaves close over and the lit recess behind them.
 *
 * Local space: the origin is the centre of the lift cell on the slab, and the
 * doorway is on the -z (north) edge of the cell. The leaves themselves are the
 * kit's `liftDoor` prop, placed in the opening by World.placeProps().
 *
 * @param {{cell:number, wallHeight:number, lift:object, shell:object}} o
 * @returns {{parts:Array<object>, indicator:object, recess:object}}
 *   `indicator` is where the floor-number display goes (a canvas texture, so
 *   it is its own mesh); `recess` is the lit pocket behind the leaves.
 */
export function liftPortalParts({ cell, wallHeight, lift, shell }) {
  const depth = shell.liftFrameDepth;           // how deep the surround is
  const back = -cell / 2;                       // the cell's north edge
  const face = back + depth;                    // the surround's front face
  const mid = (back + face) / 2;
  const half = lift.doorWidth / 2 + shell.liftFrameMargin;
  const opening = shell.liftOpening;            // half width of the opening
  const head = lift.doorHeight;                 // underside of the head panel
  const jamb = half - opening;
  const parts = [];

  // The surround: two full-height jambs and the head panel over the opening.
  parts.push(part('metal', box(jamb, wallHeight, depth, -(opening + jamb / 2), wallHeight / 2, mid)));
  parts.push(part('metal', box(jamb, wallHeight, depth, opening + jamb / 2, wallHeight / 2, mid)));
  parts.push(part('metal', box(opening * 2, wallHeight - head, depth, 0, (wallHeight + head) / 2, mid)));
  // The sill plate across the opening: the lift's own threshold.
  parts.push(part('metal', box(opening * 2, shell.liftSill, depth, 0, shell.liftSill / 2, mid)));
  // A rebate round the opening: the shadow line a steel lift doorway carries.
  parts.push(part('metal', box(0.03, head - shell.liftSill, 0.03, -(opening - 0.015), (head + shell.liftSill) / 2, face + 0.015)));
  parts.push(part('metal', box(0.03, head - shell.liftSill, 0.03, opening - 0.015, (head + shell.liftSill) / 2, face + 0.015)));
  parts.push(part('metal', box(opening * 2, 0.03, 0.03, 0, head - 0.015, face + 0.015)));

  // The lit recess: a warm panel inside the pocket, behind the leaves, so the
  // car's light leaks through the seam between them and round their edges.
  const recess = new THREE.PlaneGeometry(opening * 2 - 0.04, head - 0.06);
  recess.translate(0, head / 2, back + 0.012);

  // The floor indicator: a bezel on the head panel and the display it frames.
  const indicator = {
    width: shell.liftIndicator.width,
    height: shell.liftIndicator.height,
    x: 0,
    y: shell.liftIndicator.y,
    // The display hangs a hair in front of its bezel, not inside it.
    z: face + 0.033,
  };
  parts.push(part('metal', box(
    indicator.width + shell.liftIndicator.bezel * 2,
    indicator.height + shell.liftIndicator.bezel * 2,
    0.03,
    0,
    indicator.y,
    face + 0.015,
  )));

  return { parts, indicator, recess };
}

/**
 * The call panel beside the lift door: the plate, a bezel round the button and
 * the button itself, all one mesh so Game can flash the whole thing (see
 * Game.setLiftPanel). Its centre is the point the player holds E on, which is
 * World.liftButton — the x/z Game and CONFIG.lift.panelOffset agree on.
 *
 * @param {{lift:object, shell:object, cell:number}} o
 * @returns {{geometry:object, x:number, y:number, z:number}}
 */
export function liftCallPanelGeometry({ lift, shell, cell }) {
  // The plate is mounted on the surround's front face, so it reads against the
  // steel rather than sitting inside it.
  const z = -cell / 2 + shell.liftFrameDepth;
  const x = lift.panelOffset;
  const y = lift.panelY;
  const plate = [
    box(lift.panelWidth, lift.panelHeight, 0.04, x, y, z + 0.02), // the plate
    box(lift.panelWidth * 0.72, lift.panelHeight * 0.42, 0.014, x, y + lift.panelHeight * 0.12, z + 0.046), // button
    box(lift.panelWidth * 0.5, 0.012, 0.01, x, y - lift.panelHeight * 0.32, z + 0.044), // status strip
  ];
  const geometry = mergeGeometries(plate, false);
  for (const g of plate) g.dispose();
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return { geometry, x, y, z };
}

/**
 * The task object for a floor, in the task cell's own space: a filing cabinet
 * on 2 (HR), a desk with a stamp on 3 (Finance), a server rack on 4 (IT) and a
 * signing pad on 5 (Executive).
 *
 * The footprint stays inside the cell (`task.width` by `task.depth` is the
 * envelope, and the cell is 2 m), so nothing new stands in the way of the
 * player or the Manager.
 *
 * @param {{floor:number, task:object}} o
 * @returns {Array<{material:string, geometry:object}>}
 */
export function taskObjectParts({ floor, task }) {
  const w = task.width;
  const d = task.depth;
  switch (floor) {
    case 2: return filingCabinetTask(w, d);
    case 3: return deskTask(w, d);
    case 4: return rackTask(w, d);
    case 5: return padTask(w, d);
    default: return cabinetTask(w, d);
  }
}

/** Floor 2 — the archive's filing cabinet: three drawers, handles, label holders. */
function filingCabinetTask(w, d) {
  const h = 1.3;
  const parts = [
    part('metal', box(w, h - 0.08, d, 0, (h - 0.08) / 2 + 0.03, 0)), // body
    part('metal', box(w + 0.02, 0.04, d + 0.02, 0, h - 0.02, 0)), // top cap
    part('metal', box(w - 0.04, 0.04, d - 0.04, 0, 0.02, 0)), // plinth
  ];
  for (const y of [0.3, 0.68, 1.06]) {
    parts.push(part('metal', box(w - 0.06, 0.34, 0.02, 0, y, d / 2 + 0.005))); // drawer front
    parts.push(part('metal', box(0.2, 0.025, 0.03, 0, y, d / 2 + 0.02))); // handle
    parts.push(part('paper', box(0.12, 0.05, 0.008, 0, y + 0.13, d / 2 + 0.016))); // label holder
  }
  return parts;
}

/** Floor 3 — the desk the stamp is kept on: a top, two ends, a modesty panel. */
function deskTask(w, d) {
  const h = 0.78;
  const parts = [
    part('laminate', box(w, 0.05, d, 0, h - 0.025, 0)), // top
    part('laminate', box(w, 0.02, d - 0.04, 0, h - 0.06, 0)), // under-rail
    part('laminate', box(0.05, h - 0.05, d - 0.04, -w / 2 + 0.03, (h - 0.05) / 2, 0)), // end panel
    part('laminate', box(0.05, h - 0.05, d - 0.04, w / 2 - 0.03, (h - 0.05) / 2, 0)), // end panel
    part('laminate', box(w - 0.14, 0.32, 0.03, 0, h - 0.24, -d / 2 + 0.04)), // modesty panel
    // The stamp: a block on a handle, and the ink pad beside it.
    part('metal', box(0.07, 0.03, 0.07, 0.18, h + 0.015, 0.06)),
    part('metal', cylinder(0.022, 0.022, 0.075, 0.18, h + 0.03, 0.06)),
    part('metal', box(0.12, 0.018, 0.09, 0.0, h + 0.009, 0.06)), // ink pad
    part('paper', box(0.2, 0.006, 0.28, -0.19, h + 0.003, 0.02)), // the sheet being stamped
  ];
  return parts;
}

/** Floor 4 — the server rack: cabinet, cap, plinth, vents, LEDs and handles. */
function rackTask(w, d) {
  const h = 1.6;
  const parts = [
    part('metal', box(w, h - 0.1, d, 0, (h - 0.1) / 2 + 0.04, 0)), // cabinet
    part('metal', box(w + 0.03, 0.05, d + 0.03, 0, h - 0.025, 0)), // top cap
    part('metal', box(w - 0.06, 0.04, d - 0.06, 0, 0.02, 0)), // plinth
  ];
  for (const y of [0.4, 0.85, 1.3]) {
    parts.push(part('metal', box(w - 0.14, 0.06, 0.02, 0, y, d / 2 + 0.005))); // vent
  }
  for (const x of [-0.18, -0.06, 0.06, 0.18]) {
    parts.push(part('glow', box(0.03, 0.02, 0.012, x, 0.62, d / 2 + 0.006))); // status LED
  }
  parts.push(part('metal', box(0.03, 0.28, 0.03, -0.12, 1.05, d / 2 + 0.012))); // handle
  parts.push(part('metal', box(0.03, 0.28, 0.03, 0.12, 1.05, d / 2 + 0.012))); // handle
  return parts;
}

/** Floor 5 — the signing pad: a low table, the pad, the page and a pen. */
function padTask(w, d) {
  const h = 0.9;
  const parts = [
    part('laminate', box(w, 0.05, d, 0, h - 0.025, 0)), // top
    part('laminate', box(0.08, h - 0.05, 0.08, -w / 2 + 0.1, (h - 0.05) / 2, -d / 2 + 0.1)), // leg
    part('laminate', box(0.08, h - 0.05, 0.08, w / 2 - 0.1, (h - 0.05) / 2, -d / 2 + 0.1)), // leg
    part('laminate', box(0.08, h - 0.05, 0.08, -w / 2 + 0.1, (h - 0.05) / 2, d / 2 - 0.1)), // leg
    part('laminate', box(0.08, h - 0.05, 0.08, w / 2 - 0.1, (h - 0.05) / 2, d / 2 - 0.1)), // leg
    part('laminate', box(w - 0.14, 0.03, d - 0.14, 0, h - 0.15, 0)), // stretcher
    part('paper', box(0.28, 0.022, 0.2, -0.04, h + 0.011, 0.02)), // the signing pad
    part('paper', box(0.21, 0.005, 0.28, -0.04, h + 0.028, 0.02)), // the page on it
    part('metal', box(0.14, 0.012, 0.012, 0.24, h + 0.006, 0.06)), // the pen
  ];
  return parts;
}

/** Floor 1's fallback (the printer is floor 1's task and lives in Props.js). */
function cabinetTask(w, d) {
  return [
    part('metal', box(w, 0.95, d, 0, 0.475, 0)),
    part('metal', box(w + 0.02, 0.04, d + 0.02, 0, 0.97, 0)),
    part('metal', box(w - 0.08, 0.3, 0.02, 0, 0.55, d / 2 + 0.005)),
    part('metal', box(0.2, 0.025, 0.03, 0, 0.55, d / 2 + 0.02)),
  ];
}

/**
 * The reception desk on floor 1: a counter with a raised front, a worktop, a
 * steel kick plate and a nameplate. It stands on its own cell and its
 * footprint is inside it.
 * @param {{reception:object}} o
 */
export function receptionDeskParts({ reception }) {
  const w = reception.width;
  const h = reception.height;
  const d = reception.depth;
  return [
    part('laminate', box(w, h - 0.06, 0.08, 0, (h - 0.06) / 2 + 0.06, d / 2 - 0.04)), // front panel
    part('laminate', box(w, 0.06, d, 0, h - 0.03, 0)), // worktop
    part('laminate', box(0.08, h - 0.06, d - 0.1, -w / 2 + 0.04, (h - 0.06) / 2 + 0.06, 0)), // end
    part('laminate', box(0.08, h - 0.06, d - 0.1, w / 2 - 0.04, (h - 0.06) / 2 + 0.06, 0)), // end
    part('metal', box(w, 0.12, 0.05, 0, 0.06, d / 2 - 0.02)), // kick plate
    part('paper', box(0.3, 0.09, 0.012, 0, h - 0.2, d / 2 + 0.005)), // nameplate
    part('metal', box(0.34, 0.012, 0.012, 0, h + 0.006, -d / 2 + 0.12)), // desk pen
  ];
}

/**
 * A glazed screen set against a wall face: a glass pane in a steel frame,
 * standing on the floor and reaching to the head of the door. Authored facing
 * +z, so World turns it to face out of its wall with the same quarter turn it
 * turns every other wall-mounted piece.
 * @param {{width:number, height:number, frame:number}} o
 */
export function glazingParts({ width, height, frame }) {
  return [
    part('glass', box(width - frame * 2, height - frame * 2, 0.02, 0, height / 2, 0)), // pane
    part('metal', box(width, frame, 0.06, 0, height - frame / 2, 0)), // head
    part('metal', box(width, frame, 0.06, 0, frame / 2, 0)), // sill
    part('metal', box(frame, height, 0.06, -width / 2 + frame / 2, height / 2, 0)), // stile
    part('metal', box(frame, height, 0.06, width / 2 - frame / 2, height / 2, 0)), // stile
  ];
}

/**
 * The suspended-ceiling light panel under a ceiling lamp: the diffuser of the
 * kit's `ceilingLamp` prop, glowing. Hung just under the prop's own diffuser
 * plate so the two read as one fitting.
 * @param {number} width
 * @param {number} depth
 */
export function lightPanelGeometry(width, depth) {
  const g = new THREE.PlaneGeometry(width, depth);
  g.rotateX(Math.PI / 2);
  return g;
}

// ------------------------------------------------------------ Q13: CCTV dome

/**
 * Paint a geometry one flat vertex colour, so a part can carry its own colour
 * inside a merged, single-material mesh. The head of the dome is built this
 * way: the lens is painted `lensColor` and the LED white, and the head's one
 * material colour is then the LED's state colour — white x colour is the LED,
 * near-black x colour is the lens.
 * @param {object} geometry
 * @param {number|string} hex
 */
function painted(geometry, hex) {
  const colour = new THREE.Color(hex);
  const count = geometry.getAttribute('position').count;
  const array = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    array[i * 3] = colour.r;
    array[i * 3 + 1] = colour.g;
    array[i * 3 + 2] = colour.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(array, 3));
  return geometry;
}

/**
 * Q13: the body of a ceiling CCTV dome — the flange that sits against the
 * ceiling and the housing skirt the head hangs under. One geometry, one
 * material, one draw call for the whole floor's worth of domes.
 *
 * Local space: the origin is the mount plane on the ceiling, and the dome
 * hangs down -Y from it.
 *
 * @param {object} cfg the CONFIG.cctv block
 * @returns {object} a THREE.BufferGeometry
 */
export function cctvBodyGeometry(cfg) {
  const sides = cfg.sides;
  const parts = [];

  // The flange against the ceiling. Capped underneath, so looking up into the
  // skirt from the room never sees a hole.
  const flange = new THREE.CylinderGeometry(cfg.flangeRadius, cfg.flangeRadius, cfg.flangeHeight, sides, 1, false);
  flange.translate(0, -cfg.flangeHeight / 2, 0);
  parts.push(flange);

  // The housing skirt: open, tapering a little, the head hanging inside it.
  const skirt = new THREE.CylinderGeometry(cfg.skirtRadius, cfg.skirtRadius * 0.94, cfg.skirtHeight, sides, 1, true);
  skirt.translate(0, -cfg.flangeHeight - cfg.skirtHeight / 2, 0);
  parts.push(skirt);

  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/**
 * Q13: the head of the dome — the lens ball, the barrel in front of it and the
 * LED dot on its brow. The head is the part that turns, so its origin is the
 * pivot it turns about (the centre of the lens ball), and its lens looks down
 * -Z.
 *
 * Vertex-coloured: everything but the LED is painted `lensColor`, the LED is
 * painted white, so the one material colour the dome writes per frame is the
 * LED's state colour and nothing else on the head takes it.
 *
 * @param {object} cfg the CONFIG.cctv block
 * @returns {object} a THREE.BufferGeometry with a `color` attribute
 */
export function cctvHeadGeometry(cfg) {
  const r = cfg.headRadius;

  // The lens ball: the eye.
  const ball = painted(
    new THREE.SphereGeometry(r, cfg.headSegments, cfg.headRows),
    cfg.lensColor,
  );

  // The barrel: a short tube in front of the ball, along -Z.
  const barrel = new THREE.CylinderGeometry(cfg.barrelRadius, cfg.barrelRadius * 1.12, cfg.barrelLength, cfg.barrelSides, 1, true);
  barrel.rotateX(Math.PI / 2);
  barrel.translate(0, 0, -(r * 0.9));
  painted(barrel, cfg.lensColor);

  // The LED: a small dot on the brow of the ball, so it faces where the lens
  // faces. White, so the material colour is what shows.
  const led = new THREE.SphereGeometry(cfg.ledRadius, cfg.ledSegments, cfg.ledRows);
  led.translate(0, r * 0.55, -(r * 0.83));
  painted(led, 0xffffff);

  const parts = [ball, barrel, led];
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

// --------------------------------------------------- Q14: cubicle partition

/**
 * Q14: the cubicle partition — a fabric screen about a metre tall that stands
 * on the north edge of its cell, so a run of them reads as the dividers of an
 * open-plan desk cluster and a player can duck behind one.
 *
 * One geometry, one material: the fabric panel is painted `fabricColor` and the
 * rails and feet `frameColor` as vertex colours, so a whole floor's worth of
 * screens is one InstancedMesh and one draw call (World.buildPartitions).
 *
 * Five boxes, 60 triangles: a screen is a silhouette, not a model.
 *
 * Local space: the origin is the centre of the cell on the slab, the panel runs
 * along X on the cell's north edge (z = -cell / 2), and a quarter turn about Y
 * turns it onto any other edge.
 *
 * @param {object} cfg the CONFIG.cubicles block
 * @param {number} cell the cell size in metres
 * @returns {object} a THREE.BufferGeometry with a `color` attribute
 */
export function partitionScreenGeometry(cfg, cell) {
  const { width, height, railHeight, thickness, footWidth, footDepth } = cfg;
  const z = -(cell / 2) + thickness / 2;
  const base = 0.08; // the panel starts just above the bottom rail

  // The fabric: one panel, floor to rail.
  const fabric = [
    painted(box(width, height - base, thickness, 0, base + (height - base) / 2, z), cfg.fabricColor),
  ];

  // The frame: the cap rail, the bottom rail and the two feet that stand it up.
  const frame = [
    painted(box(width, railHeight, thickness + 0.03, 0, height + railHeight / 2, z), cfg.frameColor),
    painted(box(width, 0.06, thickness + 0.02, 0, 0.05, z), cfg.frameColor),
    painted(box(footWidth, 0.05, footDepth, -(width / 2 - footWidth / 2), 0.025, z), cfg.frameColor),
    painted(box(footWidth, 0.05, footDepth, width / 2 - footWidth / 2, 0.025, z), cfg.frameColor),
  ];

  const parts = [...fabric, ...frame];
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/**
 * Q17: the noticeboard — the framed sheet the building's rules are pinned to.
 *
 * One box, 12 triangles, and one material: the frame and the paper are both in
 * the canvas texture the board is dressed with (src/vfx/paperwork.js), so the
 * whole board is one draw call. The box's front face carries the paper, and the
 * other five faces are pinned to the texture's dark border, so the board reads
 * as a framed sheet from the side and never shows a smeared copy of the rules.
 *
 * Local space: the origin is the centre of the board, +Z is the face that looks
 * into the room, and the board is hung at CONFIG.paperwork.board.hangHeight.
 *
 * @param {object} cfg the CONFIG.paperwork.board block
 * @returns {THREE.BufferGeometry}
 */
export function noticeboardGeometry(cfg) {
  const board = box(cfg.width, cfg.height, cfg.depth, 0, 0, 0);
  // BoxGeometry lays its faces out four vertices each, in the order +X, -X,
  // +Y, -Y, +Z, -Z: the front (+Z) face is vertices 16..19 and keeps its UVs.
  const uv = board.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    if (i >= 16 && i < 20) continue;
    uv.setXY(i, 0.02, 0.02);
  }
  uv.needsUpdate = true;
  board.computeBoundingSphere();
  board.computeBoundingBox();
  return board;
}

/**
 * Q17: the badge reader beside the lift door — a small plate on the wall with a
 * read face, a pilot light and the conduit that drops out of the bottom of it.
 *
 * Three boxes, 36 triangles, vertex-coloured, so the plate is one material and
 * one draw call. Local space: the origin is the centre of the reader on the
 * wall plane, +Z looks into the room, and the back face sits against the wall.
 *
 * R3: the pilot light is NOT in here. It was a fourth painted box, merged into
 * the one geometry, and a merged box cannot be lit on its own — so it is
 * `badgeReaderLedGeometry` below, a mesh and a material of its own that
 * World.buildBadgeReader parents to this plate and World.updateBadgeReader
 * lights on the beep.
 *
 * @param {object} cfg the CONFIG.paperwork.badge block
 * @returns {THREE.BufferGeometry} a THREE.BufferGeometry with a `color` attribute
 */
export function badgeReaderGeometry(cfg) {
  const parts = [
    painted(box(cfg.width, cfg.height, cfg.depth, 0, 0, 0), cfg.bodyColor),
    // The read face: the pad a badge is held against, proud of the plate.
    painted(
      box(cfg.width * 0.68, cfg.height * 0.4, 0.012, 0, cfg.height * 0.2, cfg.depth / 2 + 0.006),
      cfg.faceColor,
    ),
    // The conduit dropping out of the bottom into the wall.
    painted(
      box(cfg.width * 0.22, cfg.height * 0.34, cfg.depth * 0.7, 0, -cfg.height * 0.66, -cfg.depth * 0.08),
      cfg.bodyColor,
    ),
  ];
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/**
 * R3: the badge reader's pilot light — the one box on the plate that has to be
 * able to light on its own, so it is a mesh and a material of its own rather
 * than a fourth painted box merged into `badgeReaderGeometry`.
 *
 * One box, 12 triangles, and its own emissive material in
 * World.buildBadgeReader. The geometry is already at its place on the plate
 * (low on it, proud of the face), so the mesh hangs off the plate's own mesh at
 * the origin and inherits its position and turn: no second transform to keep in
 * step. Local space is the plate's: +Z looks into the room.
 *
 * @param {object} cfg the CONFIG.paperwork.badge block
 * @returns {THREE.BufferGeometry} a THREE.BufferGeometry (a plain box, 12 triangles)
 */
export function badgeReaderLedGeometry(cfg) {
  const size = cfg.width * 0.18;
  return box(size, size, 0.01, 0, -cfg.height * 0.28, cfg.depth / 2 + 0.005);
}

/**
 * Q16: the floor number drawn onto the indicator's own canvas. Split out of
 * floorIndicatorTexture() so the counter can be redrawn on the display the
 * player is looking at as the car passes each floor - the same canvas, the
 * same lamp, no new texture and no new mesh.
 * @param {object} ctx a 2d context
 * @param {number} width the canvas width in pixels
 * @param {number} height the canvas height in pixels
 * @param {number} floor 1..5
 */
export function drawFloorIndicator(ctx, width, height, floor) {
  if (!ctx) return;
  ctx.fillStyle = '#0a0d10';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#1d2126';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, width - 4, height - 4);
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 62px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(floor), width / 2, height / 2 + 4);
}

/**
 * The floor-number display above the lift door, drawn to a canvas: the one
 * texture the look pass adds. Returns null where there is no DOM (the tests
 * build the world in node), and the caller falls back to a plain lit panel.
 * @param {number} floor 1..5
 * @returns {object|null} a THREE.CanvasTexture
 */
export function floorIndicatorTexture(floor) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  let canvas;
  try {
    canvas = document.createElement('canvas');
  } catch {
    return null;
  }
  canvas.width = 128;
  canvas.height = 80;
  const ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) return null;
  drawFloorIndicator(ctx, canvas.width, canvas.height, floor);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export { part, moveParts };
