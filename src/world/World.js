import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { FLOOR_1, FLOOR_1_PATROL } from './layouts/floor1.js';
import { FLOOR_2, FLOOR_2_PATROL, FLOOR_2_META } from './layouts/floor2.js';
import { FLOOR_3, FLOOR_3_PATROL, FLOOR_3_META } from './layouts/floor3.js';
import { FLOOR_4, FLOOR_4_PATROL, FLOOR_4_META } from './layouts/floor4.js';
import { FLOOR_5, FLOOR_5_PATROL, FLOOR_5_META } from './layouts/floor5.js';


// Floor 1 shipped in M1 without a meta block and its map file is not ours this
// milestone, so its spawn, lift lobby and lamp cells are recorded here. The lamp
// cells are the three positions M1 placed relative to the spawn, in cells.
const FLOOR_1_META = {
  floor: 1,
  name: 'Reception',
  spawn: null, // no spawn cell on the map: findSpawn picks the first floor cell
  lift: { cx: 11, cz: 7 },
  task: null, // floor 1's task is the printer, built by Props
  hides: [],
  lamps: [
    { cx: 4, cz: 3 },
    { cx: 13, cz: 8 },
    { cx: 7, cz: 13 },
  ],
};

/** Every floor of the building: its map, its patrol loop and its furniture. */
export const FLOORS = {
  1: { map: FLOOR_1, patrol: FLOOR_1_PATROL, ...FLOOR_1_META },
  2: { map: FLOOR_2, patrol: FLOOR_2_PATROL, ...FLOOR_2_META },
  3: { map: FLOOR_3, patrol: FLOOR_3_PATROL, ...FLOOR_3_META },
  4: { map: FLOOR_4, patrol: FLOOR_4_PATROL, ...FLOOR_4_META },
  5: { map: FLOOR_5, patrol: FLOOR_5_PATROL, ...FLOOR_5_META },
};

/**
 * One floor of the building: the slab, the ceiling, the instanced walls, and
 * the floor's furniture — the lift door and its button, the task object and
 * the hiding spots. `dispose()` takes the whole thing out again so the next
 * floor can be built in its place.
 */
export class World {
  /**
   * @param {THREE.Scene} scene
   * @param {string[]} layout the floor's string map ('#' wall, anything else floor)
   * @param {{lift?: {cx:number,cz:number}, task?: {cx:number,cz:number},
   *          hides?: Array<{cx:number,cz:number}>}} [features] what stands on this floor
   */
  constructor(scene, layout, features = {}) {
    this.scene = scene;
    this.layout = layout;
    this.grid = layout;
    this.cell = CONFIG.cell;
    this.features = features;
    this.group = new THREE.Group();
    this.liftPanel = null;
    this.liftButton = null;
    this.build();
    scene.add(this.group);
  }

  /** Centre of a grid cell, in world metres. */
  center(cell) {
    return { x: (cell.cx + 0.5) * this.cell, z: (cell.cz + 0.5) * this.cell };
  }

  build() {
    const { cell, grid } = this;
    const look = CONFIG.world;
    const width = grid[0].length * cell;
    const depth = grid.length * cell;

    const floorMat = new THREE.MeshStandardMaterial({ color: look.floorColor, roughness: 0.9 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(width / 2, 0, depth / 2);
    this.group.add(floor);

    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshStandardMaterial({ color: look.ceilingColor, roughness: 1 }),
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(width / 2, look.wallHeight, depth / 2);
    this.group.add(ceiling);

    const wallCells = [];
    for (let cz = 0; cz < grid.length; cz++) {
      for (let cx = 0; cx < grid[cz].length; cx++) {
        if (grid[cz][cx] === '#') wallCells.push([cx, cz]);
      }
    }

    const wallGeo = new THREE.BoxGeometry(cell, look.wallHeight, cell);
    const wallMat = new THREE.MeshStandardMaterial({ color: look.wallColor, roughness: 0.95 });
    const walls = new THREE.InstancedMesh(wallGeo, wallMat, wallCells.length);
    const m = new THREE.Matrix4();
    wallCells.forEach(([cx, cz], i) => {
      m.makeTranslation((cx + 0.5) * cell, look.wallHeight / 2, (cz + 0.5) * cell);
      walls.setMatrixAt(i, m);
    });
    walls.instanceMatrix.needsUpdate = true;
    this.group.add(walls);

    if (this.features.lift) this.buildLift(this.features.lift);
    if (this.features.task) this.buildTask(this.features.task);
    for (const hide of this.features.hides ?? []) this.buildHide(hide);
  }

  /** A box added to the floor's group. */
  box(width, height, depth, color, x, y, z, emissive = null) {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
    if (emissive !== null) material.emissive = new THREE.Color(emissive);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  /** The lift door on the north edge of the lift cell, and its call button. */
  buildLift(lift) {
    const cfg = CONFIG.lift;
    const at = this.center(lift);
    const z = at.z - this.cell / 2 + cfg.doorDepth / 2;
    this.box(cfg.doorWidth, cfg.doorHeight, cfg.doorDepth, cfg.doorColor, at.x, cfg.doorHeight / 2, z);
    const panelX = at.x + cfg.panelOffset;
    this.liftPanel = this.box(
      cfg.panelWidth, cfg.panelHeight, cfg.panelDepth,
      cfg.panelColor, panelX, cfg.panelY, z, cfg.panelColor,
    );
    this.liftButton = { x: panelX, z };
  }

  /** The floor's task object: the cabinet, the desk, the terminal, the pad. */
  buildTask(task) {
    const cfg = CONFIG.floorTask;
    const at = this.center(task);
    this.box(cfg.width, cfg.height, cfg.depth, cfg.color, at.x, cfg.height / 2, at.z);
  }

  /** A hiding spot: a low desk you can get under. */
  buildHide(hide) {
    const cfg = CONFIG.hideSpot;
    const at = this.center(hide);
    this.box(cfg.width, cfg.height, cfg.depth, cfg.color, at.x, cfg.height / 2, at.z);
  }

  /** Take this floor out of the scene and free its GPU memory. */
  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((node) => {
      if (node.geometry) node.geometry.dispose();
      if (node.material) node.material.dispose();
    });
    this.group.clear();
    this.liftPanel = null;
    this.liftButton = null;
  }

  patrolPoints(points) {
    return points.map(({ cx, cz }) => new THREE.Vector3((cx + 0.5) * this.cell, 0, (cz + 0.5) * this.cell));
  }
}
