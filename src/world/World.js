import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { PROPS, buildProp } from './Kit.js';
import { FLOOR_1, FLOOR_1_PATROL } from './layouts/floor1.js';
import { FLOOR_2, FLOOR_2_PATROL, FLOOR_2_META } from './layouts/floor2.js';
import { FLOOR_3, FLOOR_3_PATROL, FLOOR_3_META } from './layouts/floor3.js';
import { FLOOR_4, FLOOR_4_PATROL, FLOOR_4_META } from './layouts/floor4.js';
import { FLOOR_5, FLOOR_5_PATROL, FLOOR_5_META } from './layouts/floor5.js';


// Floor 1 shipped in M1 without a meta block and its map file is not ours this
// milestone, so its spawn, lift lobby and lamp cells are recorded here. The lamp
// cells are the three positions M1 placed relative to the spawn, in cells.
//
// BUG-02: two of them sat inside wall cells - (13, 8) on the wall row between the
// east rooms and (7, 13) on the wall column of the south-west room. They are
// moved one cell each onto the open cell beside them: (13, 7) above the old
// spot and (8, 13) beside it. Still three lamps, still '.' cells (tests/lamps.test.js).
const FLOOR_1_META = {
  floor: 1,
  name: 'Reception',
  spawn: null, // no spawn cell on the map: findSpawn picks the first floor cell
  lift: { cx: 11, cz: 7 },
  task: null, // floor 1's task is the printer, built by Props
  hides: [],
  lamps: [
    { cx: 4, cz: 3 },
    { cx: 13, cz: 7 },
    { cx: 8, cz: 13 },
  ],
};

/** The wall cells of a grid, in scan order. */
function wallCells(grid) {
  const cells = [];
  for (let cz = 0; cz < grid.length; cz++) {
    for (let cx = 0; cx < grid[cz].length; cx++) {
      if (grid[cz][cx] === '#') cells.push([cx, cz]);
    }
  }
  return cells;
}

/** Every floor of the building: its map, its patrol loop and its furniture. */
export const FLOORS = {
  1: { map: FLOOR_1, patrol: FLOOR_1_PATROL, ...FLOOR_1_META },
  2: { map: FLOOR_2, patrol: FLOOR_2_PATROL, ...FLOOR_2_META },
  3: { map: FLOOR_3, patrol: FLOOR_3_PATROL, ...FLOOR_3_META },
  4: { map: FLOOR_4, patrol: FLOOR_4_PATROL, ...FLOOR_4_META },
  5: { map: FLOOR_5, patrol: FLOOR_5_PATROL, ...FLOOR_5_META },
};

/**
 * The floor whose layout this is. The game hands World the floor's map and its
 * lift, task and hide cells but not its name or its lamp cells, so World finds
 * the rest of the floor's meta by matching the map it was given.
 * @param {string[]} layout
 */
function entryFor(layout) {
  for (const key of Object.keys(FLOORS)) {
    if (FLOORS[key].map === layout) return FLOORS[key];
  }
  for (const key of Object.keys(FLOORS)) {
    const map = FLOORS[key].map;
    if (map.length === layout.length && map.every((row, i) => row === layout[i])) return FLOORS[key];
  }
  return null;
}

/**
 * The set dressing plan: which props each floor gets and which part of the
 * layout they are anchored to. No position is written here — an anchor names a
 * cell the layout already carries (the lamp cells, the lift cell, the task
 * cell) or the open floor, and World resolves it to free floor cells.
 *
 *   lamp  the floor's lamp cells, from the meta
 *   lift  the cells nearest the lift cell — the reception lobby
 *   task  the cells nearest the task cell — the archive cabinet on floor 2,
 *         the server room terminal on floor 4, the corner office on floor 5
 *   open  the open-plan floor, in map scan order
 *
 * A prop faces its anchor; open-plan props face the nearest patrol waypoint.
 */
const DRESSING = {
  // Reception: the sofa, the plant and the cooler by the lift, desks beyond.
  Reception: [
    { type: 'ceilingLamp', anchor: 'lamp' },
    { type: 'liftDoor', anchor: 'liftDoor' },
    { type: 'sofa', anchor: 'lift', count: 1 },
    { type: 'plant', anchor: 'lift', count: 1 },
    { type: 'waterCooler', anchor: 'lift', count: 1 },
    { type: 'desk', anchor: 'lift', count: 1 },
    { type: 'desk', anchor: 'open', count: 5 },
    { type: 'officeChair', anchor: 'onDesk', count: 6 },
    { type: 'monitor', anchor: 'onDesk', count: 6 },
    { type: 'phone', anchor: 'onDesk', count: 1 },
    { type: 'filingCabinet', anchor: 'open', count: 2 },
    { type: 'bookshelf', anchor: 'open', count: 1 },
    { type: 'whiteboard', anchor: 'open', count: 1 },
    { type: 'printer', anchor: 'open', count: 1 },
  ],
  // HR: the archive — the filing cabinets around the archive cabinet cell.
  HR: [
    { type: 'ceilingLamp', anchor: 'lamp' },
    { type: 'liftDoor', anchor: 'liftDoor' },
    { type: 'filingCabinet', anchor: 'task', count: 4 },
    { type: 'bookshelf', anchor: 'task', count: 2 },
    { type: 'waterCooler', anchor: 'lift', count: 1 },
    { type: 'plant', anchor: 'lift', count: 1 },
    { type: 'desk', anchor: 'open', count: 5 },
    { type: 'officeChair', anchor: 'onDesk', count: 5 },
    { type: 'monitor', anchor: 'onDesk', count: 5 },
    { type: 'phone', anchor: 'onDesk', count: 2 },
    { type: 'whiteboard', anchor: 'open', count: 1 },
    { type: 'printer', anchor: 'open', count: 1 },
  ],
  // Finance: the desk the task is worked at, and rows of open-plan desks.
  Finance: [
    { type: 'ceilingLamp', anchor: 'lamp' },
    { type: 'liftDoor', anchor: 'liftDoor' },
    { type: 'desk', anchor: 'task', count: 1 },
    { type: 'desk', anchor: 'open', count: 6 },
    { type: 'officeChair', anchor: 'onDesk', count: 7 },
    { type: 'monitor', anchor: 'onDesk', count: 7 },
    { type: 'phone', anchor: 'onDesk', count: 2 },
    { type: 'filingCabinet', anchor: 'open', count: 3 },
    { type: 'whiteboard', anchor: 'open', count: 1 },
    { type: 'printer', anchor: 'open', count: 1 },
    { type: 'waterCooler', anchor: 'open', count: 1 },
    { type: 'plant', anchor: 'open', count: 1 },
  ],
  // IT: the server room — the racks around the terminal cell.
  IT: [
    { type: 'ceilingLamp', anchor: 'lamp' },
    { type: 'liftDoor', anchor: 'liftDoor' },
    { type: 'serverRack', anchor: 'task', count: 5 },
    { type: 'desk', anchor: 'open', count: 5 },
    { type: 'officeChair', anchor: 'onDesk', count: 5 },
    { type: 'monitor', anchor: 'onDesk', count: 5 },
    { type: 'filingCabinet', anchor: 'open', count: 2 },
    { type: 'whiteboard', anchor: 'open', count: 1 },
    { type: 'printer', anchor: 'open', count: 1 },
    { type: 'waterCooler', anchor: 'open', count: 1 },
  ],
  // Executive: the corner office the task is worked in, and the floor beyond.
  Executive: [
    { type: 'ceilingLamp', anchor: 'lamp' },
    { type: 'liftDoor', anchor: 'liftDoor' },
    { type: 'desk', anchor: 'task', count: 1 },
    { type: 'sofa', anchor: 'task', count: 1 },
    { type: 'plant', anchor: 'task', count: 1 },
    { type: 'bookshelf', anchor: 'task', count: 1 },
    { type: 'desk', anchor: 'open', count: 5 },
    { type: 'officeChair', anchor: 'onDesk', count: 6 },
    { type: 'monitor', anchor: 'onDesk', count: 6 },
    { type: 'phone', anchor: 'onDesk', count: 1 },
    { type: 'filingCabinet', anchor: 'open', count: 2 },
    { type: 'whiteboard', anchor: 'open', count: 1 },
    { type: 'waterCooler', anchor: 'open', count: 1 },
  ],
};

/**
 * Where a workstation prop sits in the desk's own frame, in metres: the chair
 * on the floor at the desk's open side, the monitor and the phone on the desk
 * top. A desk is 0.75 m high; the offsets are read off the kit, not guessed.
 */
const ON_DESK = {
  officeChair: { offset: [0, 0.75], onTop: false },
  monitor: { offset: [0, -0.14], onTop: true },
  phone: { offset: [0.42, -0.1], onTop: true },
};

/** Every floor cell of a grid, in scan order. */
function floorCells(grid) {
  const cells = [];
  for (let cz = 0; cz < grid.length; cz++) {
    for (let cx = 0; cx < grid[cz].length; cx++) {
      if (grid[cz][cx] !== '#') cells.push([cx, cz]);
    }
  }
  return cells;
}

const QUARTER = Math.PI / 2;

/** The nearest quarter turn to an angle. */
function quarterTurn(angle) {
  return Math.round(angle / QUARTER) * QUARTER;
}

/** A cell list sorted by distance from an anchor cell, ties in scan order. */
function byDistance(cells, anchor) {
  return cells
    .map(([cx, cz], i) => ({ cx, cz, i, d: Math.hypot(cx - anchor.cx, cz - anchor.cz) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map(({ cx, cz }) => [cx, cz]);
}

/**
 * One floor of the building: the slab, the ceiling, the instanced walls, and
 * the floor's furniture — the lift door and its button, the task object, the
 * hiding spots and the set dressing. `dispose()` takes the whole thing out
 * again so the next floor can be built in its place.
 */
export class World {
  /**
   * @param {THREE.Scene} scene
   * @param {string[]} layout the floor's string map ('#' wall, anything else floor)
   * @param {{lift?: {cx:number,cz:number}, task?: {cx:number,cz:number},
   *          hides?: Array<{cx:number,cz:number}>,
   *          lamps?: Array<{cx:number,cz:number}>}} [features] what stands on this floor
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
    this.liftDoor = null;
    this.walls = null;
    // The hiding spots on this floor: { id, kind, x, z } in world metres.
    this.hideSpots = [];
    // The floor's entry in FLOORS, so the dressing knows its name and lamp cells.
    this.entry = entryFor(layout);
    this.lamps = features.lamps ?? this.entry?.lamps ?? [];
    // The set dressing: one entry per prop type placed, and the placements.
    this.props = {};
    this.propPlacements = [];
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
    floor.userData.materialName = 'carpet';
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(width / 2, 0, depth / 2);
    this.group.add(floor);

    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshStandardMaterial({ color: look.ceilingColor, roughness: 1 }),
    );
    ceiling.userData.materialName = 'ceiling';
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(width / 2, look.wallHeight, depth / 2);
    this.group.add(ceiling);

    this.walls = this.buildWalls(grid);

    if (this.features.lift) this.buildLift(this.features.lift);
    if (this.features.task) this.buildTask(this.features.task);
    this.hideSpots = (this.features.hides ?? []).map((hide, i) => this.buildHide(hide, i));

    // The set dressing goes up in the same pass as the walls: no second pass,
    // no timer, no work after the constructor returns.
    this.buildProps();
  }

  /** One InstancedMesh, one instance per '#' cell of the grid. */
  buildWalls(grid) {
    const { cell } = this;
    const look = CONFIG.world;
    const cells = wallCells(grid);
    const walls = new THREE.InstancedMesh(
      new THREE.BoxGeometry(cell, look.wallHeight, cell),
      new THREE.MeshStandardMaterial({ color: look.wallColor, roughness: 0.95 }),
      cells.length,
    );
    walls.userData.materialName = 'plaster';
    this.writeWalls(walls, cells);
    this.group.add(walls);
    return walls;
  }

  /** Stand one instance on every wall cell, and drop the old matrices. */
  writeWalls(walls, cells) {
    const { cell } = this;
    const look = CONFIG.world;
    const m = new THREE.Matrix4();
    cells.forEach(([cx, cz], i) => {
      m.makeTranslation((cx + 0.5) * cell, look.wallHeight / 2, (cz + 0.5) * cell);
      walls.setMatrixAt(i, m);
    });
    walls.instanceMatrix.needsUpdate = true;
    walls.computeBoundingSphere?.();
  }

  /** Take the wall mesh out of the group and free its geometry and material. */
  disposeWalls() {
    if (!this.walls) return;
    this.group.remove(this.walls);
    this.walls.geometry.dispose();
    this.walls.material.dispose();
    this.walls.dispose?.();
    this.walls = null;
  }

  /**
   * Re-render the floor's walls from a new grid — a wall has moved.
   * A swap keeps the number of wall cells, so the instances move in place and
   * the geometry is reused; if the count ever changes the old mesh is disposed
   * and a new one built, so nothing leaks.
   * @param {string[]} grid
   */
  setGrid(grid) {
    this.grid = grid;
    this.layout = grid;
    const cells = wallCells(grid);
    if (this.walls && this.walls.count === cells.length) {
      this.writeWalls(this.walls, cells);
      return;
    }
    this.disposeWalls();
    this.walls = this.buildWalls(grid);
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
    this.liftDoor = { x: at.x, z };
  }

  /** The floor's task object: the cabinet, the desk, the terminal, the pad. */
  buildTask(task) {
    const cfg = CONFIG.floorTask;
    const at = this.center(task);
    this.box(cfg.width, cfg.height, cfg.depth, cfg.color, at.x, cfg.height / 2, at.z);
  }

  /**
   * A hiding spot: a desk you get under, or a server rack you get inside. The
   * layout metas carry a cell and no kind, so the kinds alternate down the list.
   * @param {{cx:number,cz:number,kind?:string}} hide
   * @param {number} index its place in the floor's hide list
   * @returns {{id:string,kind:string,x:number,z:number}} the spot
   */
  buildHide(hide, index = 0) {
    const kinds = CONFIG.hiding.kinds;
    const kind = hide.kind ?? kinds[index % kinds.length];
    const cfg = CONFIG.hiding[kind];
    const at = this.center(hide);
    this.box(cfg.width, cfg.height, cfg.depth, cfg.color, at.x, cfg.height / 2, at.z);
    return { id: `hide-${index}`, kind, x: at.x, z: at.z };
  }

  // ---------------------------------------------------------------- dressing

  /**
   * The cells the floor already stands something on: the lift, the task
   * object, the hiding spots, the lamps, the spawn and the patrol waypoints.
   * The set dressing never lands on one.
   */
  reservedCells() {
    const set = new Set();
    const add = (c) => { if (c) set.add(`${c.cx},${c.cz}`); };
    add(this.features.lift);
    add(this.features.task);
    add(this.entry?.spawn);
    for (const hide of this.features.hides ?? []) add(hide);
    for (const lamp of this.lamps) add(lamp);
    for (const point of this.entry?.patrol ?? []) add(point);
    return set;
  }

  /** The cell a dressing anchor names, or null for the open-plan floor. */
  anchorCell(anchor) {
    if (anchor === 'lift') return this.features.lift ?? null;
    if (anchor === 'task') return this.features.task ?? null;
    return null;
  }

  /** The rotation that turns a prop to face a point, in quarter turns. */
  rotationToward(cx, cz, target) {
    const dx = target.cx - cx;
    const dz = target.cz - cz;
    return quarterTurn(Math.atan2(dx, dz));
  }

  /** The rotation that turns an open-plan prop toward the nearest patrol waypoint. */
  rotationTowardRoute(cx, cz) {
    const route = this.entry?.patrol ?? [];
    if (!route.length) return 0;
    let best = route[0];
    let bestD = Infinity;
    for (const point of route) {
      const d = Math.hypot(point.cx - cx, point.cz - cz);
      if (d < bestD) { bestD = d; best = point; }
    }
    return this.rotationToward(cx, cz, best);
  }

  /**
   * Turn the floor's dressing plan into placements. Every placement is a cell
   * and a rotation: nothing is a literal position in code.
   * @returns {Array<{type:string,cx:number,cz:number,x:number,y:number,z:number,
   *                  rotation:number,shadowY:number}>}
   */
  placeProps() {
    const { cell } = this;
    const look = CONFIG.world;
    const plan = this.features.dressing ?? DRESSING[this.entry?.name] ?? [];
    const cells = floorCells(this.grid);
    const used = this.reservedCells();
    const placements = [];
    const put = (type, cx, cz, rotation, mount) => {
      placements.push({
        type,
        cx,
        cz,
        x: (cx + 0.5) * cell,
        y: mount === 'ceiling' ? look.wallHeight : 0,
        z: (cz + 0.5) * cell,
        rotation,
        shadowY: mount === 'ceiling' ? look.wallHeight - 0.002 : 0.012,
      });
    };

    for (const row of plan) {
      // The ceiling lamps go on the lamp cells themselves, straight from the meta.
      if (row.anchor === 'lamp') {
        for (const lamp of this.lamps) put(row.type, lamp.cx, lamp.cz, 0, 'ceiling');
        continue;
      }

      // The lift's inner leaves sit in front of the grey door frame, on the
      // lift cell, so the call panel beside them stays clear.
      if (row.anchor === 'liftDoor') {
        const lift = this.features.lift;
        if (!lift) continue;
        const at = this.center(lift);
        const doorZ = at.z - cell / 2 + CONFIG.lift.doorDepth / 2 + CONFIG.lift.doorDepth;
        placements.push({
          type: row.type,
          cx: lift.cx,
          cz: lift.cz,
          x: at.x,
          y: 0,
          z: doorZ,
          rotation: 0,
          shadowY: 0.012,
        });
        continue;
      }

      // A workstation prop stands on a desk that is already placed: the chair
      // at the desk's open side, the monitor and the phone on its top.
      if (row.anchor === 'onDesk') {
        const rig = ON_DESK[row.type];
        if (!rig) continue;
        const top = PROPS.desk.size.height;
        let sat = 0;
        for (const desk of placements.filter((p) => p.type === 'desk')) {
          if (sat >= row.count) break;
          const cos = Math.cos(desk.rotation);
          const sin = Math.sin(desk.rotation);
          const x = desk.x + rig.offset[0] * cos + rig.offset[1] * sin;
          const z = desk.z - rig.offset[0] * sin + rig.offset[1] * cos;
          // Nothing hangs over a wall: a chair facing a wall is left out.
          const spot = { cx: Math.floor(x / cell), cz: Math.floor(z / cell) };
          if (this.grid[spot.cz]?.[spot.cx] === undefined) continue;
          if (this.grid[spot.cz][spot.cx] === '#') continue;
          const y = rig.onTop ? top : 0;
          placements.push({
            type: row.type,
            cx: desk.cx,
            cz: desk.cz,
            host: desk.type,
            x,
            y,
            z,
            rotation: desk.rotation,
            shadowY: rig.onTop ? top + 0.005 : 0.012,
          });
          sat += 1;
        }
        continue;
      }

      const anchor = this.anchorCell(row.anchor);
      if (row.anchor !== 'open' && !anchor) continue;
      const pool = cells.filter(([cx, cz]) => !used.has(`${cx},${cz}`));
      const ordered = anchor ? byDistance(pool, anchor) : pool;
      let taken = 0;
      for (const [cx, cz] of ordered) {
        if (taken >= row.count) break;
        const key = `${cx},${cz}`;
        if (used.has(key)) continue;
        used.add(key);
        const rotation = anchor ? this.rotationToward(cx, cz, anchor) : this.rotationTowardRoute(cx, cz);
        put(row.type, cx, cz, rotation, 'floor');
        taken++;
      }
    }
    return placements;
  }

  /**
   * Build the floor's set dressing: one InstancedMesh per prop type for the
   * props, one more for their contact shadows, and nothing for a prop type the
   * floor does not carry.
   */
  buildProps() {
    const placements = this.placeProps();
    this.propPlacements = placements;
    this.props = {};

    const byType = new Map();
    for (const placement of placements) {
      if (!byType.has(placement.type)) byType.set(placement.type, []);
      byType.get(placement.type).push(placement);
    }

    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);

    for (const [type, list] of byType) {
      const prop = buildProp(type);
      const mesh = new THREE.InstancedMesh(prop.geometry, prop.material, list.length);
      const shadow = new THREE.InstancedMesh(prop.shadowGeometry, prop.shadowMaterial, list.length);
      shadow.renderOrder = -1;
      list.forEach((placement, i) => {
        rotation.setFromAxisAngle(up, placement.rotation);
        matrix.compose(position.set(placement.x, placement.y, placement.z), rotation, scale);
        mesh.setMatrixAt(i, matrix);
        matrix.compose(position.set(placement.x, placement.shadowY, placement.z), rotation, scale);
        shadow.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      shadow.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere?.();
      shadow.computeBoundingSphere?.();
      this.group.add(mesh);
      this.group.add(shadow);
      this.props[type] = {
        mesh,
        shadow,
        count: list.length,
        triangles: prop.triangles,
        size: prop.size,
        mount: prop.mount,
      };
    }
  }

  /**
   * What this floor costs to draw: one draw call and one mesh per renderable,
   * an InstancedMesh being one of each whatever its instance count.
   * @returns {{meshes:number, drawCalls:number, triangles:number}}
   */
  stats() {
    let meshes = 0;
    let drawCalls = 0;
    let triangles = 0;
    this.group.traverse((node) => {
      if (!node.isMesh) return;
      meshes += 1;
      drawCalls += 1;
      const geometry = node.geometry;
      const tris = geometry.index
        ? geometry.index.count / 3
        : geometry.getAttribute('position').count / 3;
      triangles += node.isInstancedMesh ? tris * node.count : tris;
    });
    return { meshes, drawCalls, triangles };
  }

  /** Take this floor out of the scene and free its GPU memory. */
  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((node) => {
      if (node.geometry) node.geometry.dispose();
      if (node.material) node.material.dispose();
      if (node.isInstancedMesh) node.dispose?.();
    });
    this.walls?.dispose?.();
    this.walls = null;
    this.group.clear();
    this.liftPanel = null;
    this.liftButton = null;
    this.liftDoor = null;
    this.hideSpots = [];
    this.props = {};
    this.propPlacements = [];
  }

  patrolPoints(points) {
    return points.map(({ cx, cz }) => new THREE.Vector3((cx + 0.5) * this.cell, 0, (cz + 0.5) * this.cell));
  }
}
