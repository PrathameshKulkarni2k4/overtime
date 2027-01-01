import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';

/**
 * The floor 1 job objects: the multifunction printer, the terminal you file at
 * and the report page that drops when the print job finishes.
 *
 * Both are built as a few merged meshes — one per material, so a whole printer
 * is three draw calls rather than a dozen — and both stand at the x/z the task
 * system reads: CONFIG.props.printer and CONFIG.props.terminal. Nothing here
 * moves them.
 *
 * Every structural piece names a material from the art library (./art/palette)
 * so applyMaterials() can dress it; the screen and the status light are left
 * unnamed so they keep glowing.
 */

/** A box centred at (x, y, z), in the prop's own frame. */
function box(width, height, depth, x, y, z) {
  const g = new THREE.BoxGeometry(width, height, depth);
  g.translate(x, y, z);
  return g;
}

/** A cylinder standing on y, centred at (x, z). */
function cylinder(radius, height, x, y, z) {
  const g = new THREE.CylinderGeometry(radius, radius, height, 8);
  g.translate(x, y + height / 2, z);
  return g;
}

/** Merge a list of geometries into one and free the parts. */
function merge(parts) {
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/**
 * One prop: a mesh per material group. `groups` is a list of
 * `{ material, geometries, name }`; `name` is the art material library name the
 * mesh asks for, or null to keep the colour it was given.
 * @param {THREE.Scene} scene
 * @param {Array<{material:object, geometries:Array, name:string|null}>} groups
 * @param {{x:number, z:number}} at
 * @returns {Array<THREE.Mesh>} the meshes, in group order
 */
function assemble(scene, groups, at) {
  return groups.map(({ material, geometries, name }) => {
    const mesh = new THREE.Mesh(merge(geometries), material);
    if (name) mesh.userData.materialName = name;
    mesh.position.set(at.x, 0, at.z);
    scene.add(mesh);
    return mesh;
  });
}

export class Props {
  constructor(scene) {
    this.scene = scene;
    this.printerParts = this.buildPrinter();
    this.terminalParts = this.buildTerminal();
    this.printer = this.printerParts[0];
    this.terminal = this.terminalParts[0];
    this.page = this.buildPage();
    // Every mesh of the floor-1 props, so hiding the props hides all of them:
    // the terminal screen and the printer top are separate boxes on the scene
    // and were left floating on floors 2-5 (the cyan slab the owner saw).
    this.floorOneMeshes = [...this.printerParts, ...this.terminalParts, this.page];
    this.interactables = [
      {
        id: CONFIG.task.printer.id,
        x: CONFIG.props.printer.x,
        z: CONFIG.props.printer.z,
        holdSeconds: CONFIG.task.printer.holdSeconds,
        noiseRadius: CONFIG.task.printer.noiseRadius,
        warmupSeconds: CONFIG.task.printer.warmupSeconds,
        dropSeconds: CONFIG.task.printer.dropSeconds,
        pickupNoise: CONFIG.task.printer.pickupNoise,
      },
      {
        id: CONFIG.task.terminalId,
        x: CONFIG.props.terminal.x,
        z: CONFIG.props.terminal.z,
        holdSeconds: CONFIG.task.fileHoldSeconds,
        noiseRadius: CONFIG.interact.workNoise,
        warmupSeconds: CONFIG.task.terminalWarmupSeconds,
        dropSeconds: CONFIG.task.fileHoldSeconds,
        pickupNoise: CONFIG.task.terminalPickupNoise,
      },
    ];
  }

  /**
   * The printer: a floor-standing multifunction copier — a drawer cabinet, the
   * engine above it, the scanner lid and the document feeder on top, the output
   * slot with its tray sticking out of the front, a control panel with a small
   * screen, and a status light that is lit.
   *
   * Sits at CONFIG.props.printer.x/z; every piece is inside the width, height
   * and depth the config gives the prop, bar the output tray.
   */
  buildPrinter() {
    const p = CONFIG.props.printer;
    const body = new THREE.MeshStandardMaterial({ color: p.body, roughness: 0.72, metalness: 0.15 });
    const top = new THREE.MeshStandardMaterial({ color: p.top, roughness: 0.55, metalness: 0.2 });
    const paper = new THREE.MeshStandardMaterial({ color: CONFIG.props.page.color, roughness: 0.9 });
    const glow = new THREE.MeshStandardMaterial({
      color: 0x7fe08a,
      emissive: new THREE.Color(0x3c8f4f),
      emissiveIntensity: 1.1,
      roughness: 0.4,
    });
    const screen = new THREE.MeshStandardMaterial({
      color: CONFIG.lift.panelColor,
      emissive: new THREE.Color(CONFIG.lift.panelColor),
      emissiveIntensity: 0.8,
      roughness: 0.35,
    });

    const w = p.width;
    const d = p.depth;
    const front = d / 2;

    // The chassis: the cabinet, the engine above it and the scanner lid.
    const chassis = [
      box(w, 0.60, d, 0, 0.30, 0), // drawer cabinet
      box(w - 0.04, 0.30, d - 0.04, 0, 0.75, 0), // engine
      box(w - 0.06, 0.04, d - 0.06, 0, 0.92, 0), // scanner lid
      box(w - 0.2, 0.03, d - 0.26, 0, 0.955, -0.06), // document feeder tray
      box(0.3, 0.03, 0.16, w / 2 - 0.24, 0.94, 0.12), // control panel console
    ];

    // The lighter fascia: the two paper drawers and their handles, the tray.
    const fascia = [
      box(w - 0.08, 0.26, 0.02, 0, 0.16, front + 0.005), // paper drawer
      box(w - 0.08, 0.26, 0.02, 0, 0.45, front + 0.005), // paper drawer
      box(0.2, 0.02, 0.03, 0, 0.16, front + 0.02), // handle
      box(0.2, 0.02, 0.03, 0, 0.45, front + 0.02), // handle
      box(0.5, 0.02, 0.16, 0, 0.665, front + 0.07), // output tray
      box(0.12, 0.006, 0.07, w / 2 - 0.24, 0.958, 0.12), // control panel face
    ];

    // The output slot: a dark recess across the front of the engine.
    const slot = [
      box(0.46, 0.05, 0.03, 0, 0.70, front - 0.01),
      box(0.44, 0.02, 0.02, 0, 0.725, front - 0.005),
    ];

    // The paper: the stack in the document feeder and the sheet in the output tray.
    const sheets = [
      box(0.44, 0.012, 0.28, 0, 0.976, -0.06), // feeder stack
      box(0.42, 0.008, 0.26, 0, 0.679, front + 0.07), // the sheet waiting in the tray
    ];

    // The lit bits: the status light and the control panel's little screen.
    const lit = [
      box(0.04, 0.02, 0.02, -(w / 2 - 0.1), 0.95, front - 0.06), // status light
    ];
    const panelLit = [
      box(0.1, 0.004, 0.05, w / 2 - 0.24, 0.962, 0.12), // panel screen
    ];

    return assemble(this.scene, [
      { material: body, geometries: chassis, name: 'metal' },
      { material: top, geometries: fascia, name: 'metal' },
      { material: top, geometries: slot, name: null },
      { material: glow, geometries: lit, name: null },
      { material: screen, geometries: panelLit, name: null },
      { material: paper, geometries: sheets, name: 'paper' },
    ], { x: p.x, z: p.z });
  }

  /**
   * The terminal: a screen and a keyboard on a stand, so it reads as a
   * workstation you walk up to rather than a box with a glowing slab.
   *
   * Sits at CONFIG.props.terminal.x/z.
   */
  buildTerminal() {
    const t = CONFIG.props.terminal;
    const body = new THREE.MeshStandardMaterial({ color: t.body, roughness: 0.6, metalness: 0.2 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1e2329, roughness: 0.6 });
    const screen = new THREE.MeshStandardMaterial({
      color: t.screen,
      emissive: new THREE.Color(t.screen),
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });

    const w = t.width;
    const d = t.depth;

    // The stand: a weighted foot, a column and the shelf the keyboard sits on.
    const stand = [
      box(w * 0.86, 0.05, d * 0.86, 0, 0.025, 0), // foot
      box(0.12, 0.56, 0.12, 0, 0.33, 0), // column
      box(w, 0.05, d, 0, 0.635, 0), // shelf
      box(0.06, 0.1, 0.05, 0, 0.71, -d * 0.25), // monitor neck
    ];

    // The monitor: bezel and the screen face set into it.
    const monitor = [
      box(w * 0.82, 0.24, 0.04, 0, 0.78, -d * 0.25), // bezel
    ];
    const screenFace = [
      box(w * 0.72, 0.19, 0.01, 0, 0.78, -d * 0.25 + 0.025), // screen
    ];

    // The keyboard on the shelf, with three key rows.
    const keyboard = [
      box(0.42, 0.02, 0.14, 0, 0.67, d * 0.22), // case
      box(0.38, 0.008, 0.03, 0, 0.684, d * 0.22 - 0.04), // key row
      box(0.38, 0.008, 0.03, 0, 0.684, d * 0.22), // key row
      box(0.38, 0.008, 0.03, 0, 0.684, d * 0.22 + 0.04), // key row
    ];

    return assemble(this.scene, [
      { material: body, geometries: stand, name: 'laminate' },
      { material: dark, geometries: monitor, name: null },
      { material: dark, geometries: keyboard, name: null },
      { material: screen, geometries: screenFace, name: null },
    ], { x: t.x, z: t.z });
  }

  buildPage() {
    const p = CONFIG.props.page;
    const page = new THREE.Mesh(
      new THREE.BoxGeometry(p.width, p.height * 0.02, p.height),
      new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.9 }),
    );
    page.userData.materialName = 'paper';
    page.position.set(CONFIG.props.printer.x + p.offsetX, p.y, CONFIG.props.printer.z);
    page.visible = false;
    this.scene.add(page);
    return page;
  }

  /** Drop the printed report page where the player can pick it up. */
  dropPage() {
    this.page.visible = true;
  }
}
