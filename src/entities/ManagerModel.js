/**
 * The Manager's body: a low-poly man in a suit, built from three.js primitives
 * and animated by transforms only (no skeleton, no glTF, no skinning).
 *
 * Design notes
 * ------------
 *  - About 1.8 m tall, feet on y = 0, facing +z (the same +z Manager.facingYaw
 *    turns the mesh to).
 *  - Two materials, both MeshStandardMaterial with vertex colours: the suit
 *    material for cloth, skin, hair and shoes, and the shirt material (which
 *    carries a small emissive so the pale shirt and the tie read in the dark).
 *    No glowing eyes, no monster: he is a man in a suit.
 *  - Geometry is merged per animated node per material, so the whole man is a
 *    handful of draw calls and well under the 2500-triangle budget.
 *  - The walk is procedural: a phase in radians that advances with the
 *    distance he has walked, so his feet do not slide at any speed.
 *
 *   const model = createManagerModel();      // model.group is the root
 *   model.update(dt, moving, speed);         // one frame
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The palette: dark charcoal suit, pale shirt, dark tie, plain skin. */
export const MANAGER_COLORS = Object.freeze({
  suit: 0x23262e,
  lapel: 0x30353f,
  shirt: 0xd2d7de,
  tie: 0x15171d,
  skin: 0xb08a6c,
  hair: 0x191512,
  shoe: 0x101114,
  socket: 0x0a0b0f,
});

/** Metres walked in one full two-step cycle (left step + right step). */
export const WALK_CYCLE_METRES = 1.55;

/** Where the joints sit, in metres above the floor. */
export const MANAGER_JOINTS = Object.freeze({
  hip: 0.92,
  knee: 0.5,
  waist: 0.98,
  shoulder: 1.455,
  elbow: 1.155,
  neck: 1.55,
  head: 1.68,
  height: 1.8,
});

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                     */
/* ------------------------------------------------------------------ */

/** Paint a geometry one flat colour through a `color` vertex attribute. */
function tint(geometry, hex) {
  const c = new THREE.Color(hex);
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** mergeGeometries() needs every input indexed (or none of them). */
function indexed(geometry) {
  if (!geometry.index) {
    const count = geometry.attributes.position.count;
    const index = new Uint32Array(count);
    for (let i = 0; i < count; i++) index[i] = i;
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
  }
  return geometry;
}

function box(w, h, d, x = 0, y = 0, z = 0) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}

function cylinder(rTop, rBottom, height, segments, x = 0, y = 0, z = 0, open = true) {
  return new THREE.CylinderGeometry(rTop, rBottom, height, segments, 1, open).translate(x, y, z);
}

function sphere(radius, widthSegments, heightSegments, x = 0, y = 0, z = 0) {
  return new THREE.SphereGeometry(radius, widthSegments, heightSegments).translate(x, y, z);
}

/**
 * A downward-pointing triangle standing in the XY plane, facing +z: the white
 * shirt showing in the open jacket.
 */
function triangle(width, height) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, -height);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

/**
 * Collects geometry for one animated node and bakes it into at most one mesh
 * per material when the node is finished.
 */
class PartBuilder {
  constructor() {
    this.buckets = new Map();
  }

  /** @param {THREE.BufferGeometry} geometry @param {number} color @param {'suit'|'shirt'} [material] */
  add(geometry, color, material = 'suit') {
    tint(indexed(geometry), color);
    if (!this.buckets.has(material)) this.buckets.set(material, []);
    this.buckets.get(material).push(geometry);
    return this;
  }

  /**
   * Merge everything added so far into meshes on `node`.
   * @param {THREE.Object3D} node
   * @param {{suit: THREE.Material, shirt: THREE.Material}} materials
   * @param {string} name
   * @returns {THREE.Mesh[]}
   */
  build(node, materials, name) {
    const meshes = [];
    for (const [key, geometries] of this.buckets) {
      const merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
      if (geometries.length > 1) for (const g of geometries) g.dispose();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, materials[key]);
      // Named `manager-*` so the art library's applyMaterials() never mistakes
      // one of these for a world material.
      mesh.name = `manager-${name}-${key}`;
      node.add(mesh);
      meshes.push(mesh);
    }
    this.buckets.clear();
    return meshes;
  }
}

/* ------------------------------------------------------------------ */
/* The model                                                            */
/* ------------------------------------------------------------------ */

export class ManagerModel {
  constructor() {
    this.materials = {
      suit: new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.02,
      }),
      shirt: new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.9,
        metalness: 0,
        // The one emissive detail: the pale shirt reads in a dark corridor
        // without lighting him up like a lamp.
        emissive: new THREE.Color(0x8891a0),
        emissiveIntensity: 0.3,
      }),
    };

    /** Root object the scene holds. Its origin is the floor between his feet. */
    this.group = new THREE.Group();
    this.group.name = 'manager-model';

    /** The joints the walk drives. */
    this.parts = {};

    /** Radians of the walk cycle: advances with distance walked. */
    this.phase = 0;
    /** Metres walked since the model was built (test aid). */
    this.distance = 0;
    /** 0 = standing, 1 = full walk. Eased so he settles when he stops. */
    this.amp = 0;

    this.build();
    this.pose();

    this.triangles = countTriangles(this.group);
  }

  build() {
    const C = MANAGER_COLORS;
    const J = MANAGER_JOINTS;
    const m = this.materials;

    /* ---- torso (waist pivot) ---- */
    const torso = new THREE.Group();
    torso.name = 'manager-torso';
    torso.position.y = J.waist;
    this.group.add(torso);
    this.parts.torso = torso;

    const t = new PartBuilder();

    // Jacket body: a tapered cylinder flattened front-to-back.
    const jacket = new THREE.CylinderGeometry(0.205, 0.175, 0.54, 10, 1, true);
    jacket.scale(1, 1, 0.62);
    jacket.translate(0, 0.27, 0);
    jacket.computeVertexNormals();
    t.add(jacket, C.suit);

    // Jacket hem / hips: the same flattened cylinder as the jacket, so the hem
    // runs on down past the waist instead of stopping in a box.
    const hem = new THREE.CylinderGeometry(0.176, 0.166, 0.19, 10, 1, true);
    hem.scale(1, 1, 0.62);
    hem.translate(0, -0.035, 0);
    hem.computeVertexNormals();
    t.add(hem, C.suit);

    // Shoulder caps.
    for (const sx of [-1, 1]) {
      const cap = sphere(0.082, 6, 4, sx * 0.17, 0.475, 0);
      cap.scale(1, 0.85, 0.92);
      cap.computeVertexNormals();
      t.add(cap, C.suit);
    }

    // Neck.
    t.add(cylinder(0.052, 0.058, 0.13, 8, 0, 0.575, 0, true), C.skin);

    // White collar band around the neck.
    t.add(cylinder(0.07, 0.098, 0.075, 8, 0, 0.545, 0, true), C.shirt, 'shirt');

    // The white shirt in the open jacket: a V from the collar to the sternum.
    const shirt = triangle(0.19, 0.27).translate(0, 0.505, 0.131);
    t.add(shirt, C.shirt, 'shirt');

    // The tie: a knot under the collar and a blade down the shirt.
    t.add(box(0.055, 0.05, 0.022, 0, 0.495, 0.139), C.tie);
    t.add(box(0.042, 0.26, 0.014, 0, 0.355, 0.14), C.tie);

    // Lapels: two slanted strips either side of the V, a shade lighter so the
    // jacket reads at 3 m.
    for (const sx of [-1, 1]) {
      const lapel = new THREE.BoxGeometry(0.048, 0.26, 0.022);
      lapel.rotateZ(sx * 0.30);
      lapel.translate(sx * 0.088, 0.36, 0.126);
      t.add(lapel, C.lapel);
    }

    // Jacket front edge under the tie (a small dark placket so the V closes).
    t.add(box(0.055, 0.18, 0.012, 0, 0.19, 0.118), C.suit);

    t.build(torso, m, 'torso');

    /* ---- head (child of the torso, so it bobs with it) ---- */
    const head = new THREE.Group();
    head.name = 'manager-head';
    head.position.y = J.head - J.waist;
    torso.add(head);
    this.parts.head = head;

    const h = new PartBuilder();
    // Skull: a low-poly sphere, a touch taller than wide.
    const skull = new THREE.SphereGeometry(0.105, 10, 7);
    skull.scale(1, 1.18, 1.05);
    skull.computeVertexNormals();
    h.add(skull, C.skin);

    // Hair: a cap over the top and the back of the skull, a hair's breadth
    // larger and pushed back so it leaves a hairline across the forehead.
    const hair = new THREE.SphereGeometry(0.113, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.42);
    hair.scale(1, 1.18, 1.05);
    hair.translate(0, 0.004, -0.022);
    hair.computeVertexNormals();
    h.add(hair, C.hair);

    // Brow ridge: a straight bar, not eyebrows.
    h.add(box(0.148, 0.02, 0.032, 0, 0.086, 0.086), C.skin);

    // Eye sockets: two dark recesses under the brow, kept apart by the bridge
    // of the nose. No eyeballs, no glow.
    for (const sx of [-1, 1]) {
      h.add(box(0.036, 0.016, 0.03, sx * 0.047, 0.058, 0.086), C.socket);
    }

    // Nose: a small four-sided wedge.
    const nose = new THREE.CylinderGeometry(0.011, 0.03, 0.075, 4, 1, false);
    nose.rotateX(Math.PI / 2);
    nose.translate(0, 0.025, 0.098);
    h.add(nose, C.skin);

    // Mouth: one dark line.
    h.add(box(0.06, 0.009, 0.02, 0, -0.018, 0.1), C.socket);

    // Ears.
    for (const sx of [-1, 1]) {
      h.add(box(0.02, 0.052, 0.034, sx * 0.107, 0.028, 0.004), C.skin);
    }

    h.build(head, m, 'head');

    /* ---- arms ---- */
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? -1 : 1;
      const arm = new THREE.Group();
      arm.name = `manager-arm-${side}`;
      arm.position.set(sx * 0.205, J.shoulder - J.waist, 0);
      torso.add(arm);
      this.parts[`arm${side}`] = arm;

      const a = new PartBuilder();
      // Upper arm, hanging from the shoulder pivot.
      a.add(cylinder(0.062, 0.052, 0.30, 8, 0, -0.15, 0, true), C.suit);
      a.build(arm, m, `arm-${side}`);

      const elbow = new THREE.Group();
      elbow.name = `manager-elbow-${side}`;
      elbow.position.y = -0.30;
      arm.add(elbow);
      this.parts[`elbow${side}`] = elbow;

      const f = new PartBuilder();
      // Forearm, with a pale cuff at the wrist.
      f.add(cylinder(0.052, 0.042, 0.27, 8, 0, -0.135, 0, true), C.suit);
      f.add(cylinder(0.044, 0.044, 0.035, 8, 0, -0.255, 0, true), C.shirt, 'shirt');
      // Hand.
      f.add(box(0.075, 0.1, 0.055, 0, -0.325, 0.006), C.skin);
      f.build(elbow, m, `forearm-${side}`);
    }

    /* ---- legs ---- */
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? -1 : 1;
      const leg = new THREE.Group();
      leg.name = `manager-leg-${side}`;
      leg.position.set(sx * 0.095, J.hip, 0);
      this.group.add(leg);
      this.parts[`leg${side}`] = leg;

      const l = new PartBuilder();
      l.add(cylinder(0.088, 0.072, 0.42, 8, 0, -0.21, 0, true), C.suit);
      l.build(leg, m, `thigh-${side}`);

      const knee = new THREE.Group();
      knee.name = `manager-knee-${side}`;
      knee.position.y = -(J.hip - J.knee);
      leg.add(knee);
      this.parts[`knee${side}`] = knee;

      const k = new PartBuilder();
      // Shin / trouser leg.
      k.add(cylinder(0.072, 0.055, 0.42, 8, 0, -0.21, 0, true), C.suit);
      // Shoe: sole on y = 0 when the leg hangs straight.
      k.add(box(0.105, 0.085, 0.265, 0, -0.4575, 0.052), C.shoe);
      k.build(knee, m, `shin-${side}`);
      this.parts[`foot${side}`] = knee;
    }
  }

  /**
   * Put the joints at the pose for the current phase and amplitude.
   */
  pose() {
    const p = this.parts;
    const a = this.amp;
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);

    // Legs: thighs swing opposite each other; the knee bends while that leg
    // swings through (cos is positive), never while it is planted.
    p.legL.rotation.x = -s * 0.62 * a;
    p.legR.rotation.x = s * 0.62 * a;
    p.kneeL.rotation.x = Math.max(0, c) * 0.9 * a;
    p.kneeR.rotation.x = Math.max(0, -c) * 0.9 * a;

    // Arms: opposite to the leg on the same side, with a bent elbow that folds
    // a little more on the forward swing. A small outward tilt clears the hips.
    p.armL.rotation.x = s * 0.42 * a;
    p.armR.rotation.x = -s * 0.42 * a;
    p.armL.rotation.z = -0.075;
    p.armR.rotation.z = 0.075;
    p.elbowL.rotation.x = -(0.2 + 0.22 * Math.max(0, -s)) * a;
    p.elbowR.rotation.x = -(0.2 + 0.22 * Math.max(0, s)) * a;

    // Torso: a slight forward lean, a counter-twist against the legs, and a bob
    // that drops him a couple of centimetres when his feet are apart.
    p.torso.position.y = MANAGER_JOINTS.waist - 0.028 * Math.abs(s) * a;
    p.torso.rotation.x = 0.045 * a;
    p.torso.rotation.y = -s * 0.075 * a;

    // Head stays level and looks ahead.
    p.head.rotation.x = -0.04 * a;
    p.head.rotation.y = s * 0.05 * a;
  }

  /**
   * One frame of the walk.
   *
   * The phase advances by the distance he actually walked, so the same stride
   * lands on the same part of the cycle at any speed and his feet do not
   * slide. When `moving` is false the phase freezes and the swing eases out to
   * a stand.
   *
   * @param {number} dt seconds
   * @param {boolean} [moving] true on a frame he actually walked
   * @param {number} [speed] his speed in m/s
   * @returns {number} the phase, in radians
   */
  update(dt, moving = false, speed = 0) {
    const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const walking = Boolean(moving) && d > 0;
    if (walking) {
      const v = Number.isFinite(speed) && speed > 0 ? speed : 1.5;
      const walked = v * d;
      this.distance += walked;
      this.phase += (walked / WALK_CYCLE_METRES) * Math.PI * 2;
      if (this.phase > Math.PI * 2) this.phase -= Math.PI * 2;
    }
    // Frame-rate independent ease towards the full walk or the stand.
    const k = 1 - Math.exp(-d * 9);
    this.amp += ((walking ? 1 : 0) - this.amp) * k;
    if (!walking && this.amp < 0.002) this.amp = 0;
    this.pose();
    return this.phase;
  }

  /** Free the geometry and the two materials. */
  dispose() {
    this.group.traverse((node) => {
      if (node.isMesh) node.geometry.dispose();
    });
    this.materials.suit.dispose();
    this.materials.shirt.dispose();
  }
}

/**
 * Count the triangles under an object (three counts a triangle per three
 * indices, or per three vertices when the geometry is not indexed).
 * @param {THREE.Object3D} root
 * @returns {number}
 */
export function countTriangles(root) {
  let triangles = 0;
  root.traverse((node) => {
    if (!node.isMesh) return;
    const geometry = node.geometry;
    if (!geometry) return;
    if (geometry.index) triangles += geometry.index.count / 3;
    else if (geometry.attributes.position) triangles += geometry.attributes.position.count / 3;
  });
  return Math.round(triangles);
}

/** @returns {ManagerModel} */
export function createManagerModel() {
  return new ManagerModel();
}
