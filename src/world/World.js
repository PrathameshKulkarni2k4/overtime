import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { findSpawn, reachableCells } from './Collision.js';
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
 * The architectural dressing every room gets, read off the grid itself: a
 * door frame in every doorway, the exit sign over the lift opening, a wall
 * clock on a wall face near the lift, and the skirting along every wall base.
 *
 *   doorway   a one- or three-cell opening in a wall run
 *   liftDoor  the lift opening itself — the exit sign hangs over it
 *   wall      a floor cell's side that meets a wall, nearest the lift first
 *   wallBase  every wall face — the skirting goes on last, and takes no cell
 */
const ARCHITECTURE = [
  { type: 'doorFrame', anchor: 'doorway' },
  { type: 'exitSign', anchor: 'liftDoor' },
  { type: 'wallClock', anchor: 'wall', count: 2 },
  { type: 'skirting', anchor: 'wallBase' },
];

/**
 * The set dressing plan: which props each floor gets and which part of the
 * layout they are anchored to. No position is written here — an anchor names a
 * cell the layout already carries (the lamp cells, the lift cell, the task
 * cell), a wall face of the grid, a doorway of the grid, or the open floor,
 * and World resolves it to free floor cells.
 *
 *   lamp     the floor's lamp cells, from the meta
 *   lift     the cells nearest the lift cell — the reception lobby
 *   task     the cells nearest the task cell — the archive cabinet on floor 2,
 *            the server room terminal on floor 4, the corner office on floor 5
 *   open     the open-plan floor, in map scan order
 *   onDesk   a workstation prop on a desk that is already placed
 *   doorway  a doorway cell of the grid (M6)
 *   wall     a wall face of the grid (M6)
 *   wallBase the wall base of every wall face (M6)
 *
 * A prop faces its anchor; open-plan props face the nearest patrol waypoint.
 */
/** Prop types that block their floor cell (v1.0.1 prop collision). */
export const SOLID_PROPS = new Set([
  'desk', 'filingCabinet', 'bookshelf', 'sofa', 'serverRack', 'waterCooler',
  'plant', 'printer', 'whiteboard', 'coatStand', 'floorLamp', 'cardboardBox',
]);

const DRESSING = {
  // Reception: the sofa, the plant and the cooler by the lift, desks beyond,
  // and the lobby's coat stand, box and extinguisher.
  Reception: [
    ...ARCHITECTURE,
    { type: 'ceilingLamp', anchor: 'lamp' },
    { type: 'liftDoor', anchor: 'liftDoor' },
    { type: 'sofa', anchor: 'lift', count: 1 },
    { type: 'plant', anchor: 'lift', count: 1 },
    { type: 'waterCooler', anchor: 'lift', count: 1 },
    { type: 'desk', anchor: 'lift', count: 1 },
    { type: 'coatStand', anchor: 'lift', count: 1 },
    { type: 'cardboardBox', anchor: 'lift', count: 1 },
    { type: 'fireExtinguisher', anchor: 'lift', count: 1 },
    { type: 'bin', anchor: 'lift', count: 1 },
    { type: 'desk', anchor: 'open', count: 5 },
    { type: 'officeChair', anchor: 'onDesk', count: 6 },
    { type: 'monitor', anchor: 'onDesk', count: 6 },
    { type: 'phone', anchor: 'onDesk', count: 1 },
    { type: 'keyboard', anchor: 'onDesk', count: 6 },
    { type: 'mug', anchor: 'onDesk', count: 6 },
    { type: 'paperStack', anchor: 'onDesk', count: 3 },
    { type: 'stickyNote', anchor: 'onDesk', count: 4 },
    { type: 'filingCabinet', anchor: 'open', count: 2 },
    { type: 'bookshelf', anchor: 'open', count: 1 },
    { type: 'whiteboard', anchor: 'open', count: 1 },
    { type: 'printer', anchor: 'open', count: 1 },
    { type: 'bin', anchor: 'open', count: 2 },
    { type: 'cableRun', anchor: 'open', count: 1 },
    { type: 'floorLamp', anchor: 'open', count: 1 },
  ],
  // HR: the archive — filing cabinets and boxed files around the archive
  // cabinet cell, with more cabinets and boxes through the open plan.
  HR: [
    ...ARCHITECTURE,
    { type: 'ceilingLamp', anchor: 'lamp' },
    { type: 'liftDoor', anchor: 'liftDoor' },
    { type: 'filingCabinet', anchor: 'task', count: 4 },
    { type: 'cardboardBox', anchor: 'task', count: 3 },
    { type: 'bookshelf', anchor: 'task', count: 2 },
    { type: 'waterCooler', anchor: 'lift', count: 1 },
    { type: 'plant', anchor: 'lift', count: 1 },
    { type: 'coatStand', anchor: 'lift', count: 1 },
    { type: 'desk', anchor: 'open', count: 5 },
    { type: 'officeChair', anchor: 'onDesk', count: 5 },
    { type: 'monitor', anchor: 'onDesk', count: 5 },
    { type: 'phone', anchor: 'onDesk', count: 2 },
    { type: 'keyboard', anchor: 'onDesk', count: 5 },
    { type: 'mug', anchor: 'onDesk', count: 5 },
    { type: 'paperStack', anchor: 'onDesk', count: 4 },
    { type: 'stickyNote', anchor: 'onDesk', count: 3 },
    { type: 'filingCabinet', anchor: 'open', count: 3 },
    { type: 'cardboardBox', anchor: 'open', count: 3 },
    { type: 'whiteboard', anchor: 'open', count: 1 },
    { type: 'printer', anchor: 'open', count: 1 },
    { type: 'bin', anchor: 'open', count: 2 },
    { type: 'cableRun', anchor: 'open', count: 1 },
    { type: 'fireExtinguisher', anchor: 'open', count: 1 },
    { type: 'floorLamp', anchor: 'open', count: 1 },
  ],
  // Finance: the desk the task is worked at, rows of open-plan desks, and the
  // paper a finance floor carries.
  Finance: [
    ...ARCHITECTURE,
    { type: 'ceilingLamp', anchor: 'lamp' },
    { type: 'liftDoor', anchor: 'liftDoor' },
    { type: 'desk', anchor: 'task', count: 1 },
    { type: 'desk', anchor: 'open', count: 6 },
    { type: 'officeChair', anchor: 'onDesk', count: 7 },
    { type: 'monitor', anchor: 'onDesk', count: 7 },
    { type: 'phone', anchor: 'onDesk', count: 2 },
    { type: 'keyboard', anchor: 'onDesk', count: 7 },
    { type: 'mug', anchor: 'onDesk', count: 7 },
    { type: 'paperStack', anchor: 'onDesk', count: 5 },
    { type: 'stickyNote', anchor: 'onDesk', count: 5 },
    { type: 'filingCabinet', anchor: 'open', count: 3 },
    { type: 'whiteboard', anchor: 'open', count: 1 },
    { type: 'printer', anchor: 'open', count: 1 },
    { type: 'waterCooler', anchor: 'open', count: 1 },
    { type: 'plant', anchor: 'open', count: 1 },
    { type: 'bin', anchor: 'open', count: 2 },
    { type: 'coatStand', anchor: 'open', count: 1 },
    { type: 'fireExtinguisher', anchor: 'open', count: 1 },
    { type: 'floorLamp', anchor: 'open', count: 2 },
    { type: 'cardboardBox', anchor: 'open', count: 2 },
    { type: 'cableRun', anchor: 'open', count: 1 },
  ],
  // IT: the server room — racks around the terminal cell with cable runs
  // between them, and the boxes a server floor is full of.
  IT: [
    ...ARCHITECTURE,
    { type: 'ceilingLamp', anchor: 'lamp' },
    { type: 'liftDoor', anchor: 'liftDoor' },
    { type: 'serverRack', anchor: 'task', count: 7 },
    { type: 'cableRun', anchor: 'task', count: 3 },
    { type: 'desk', anchor: 'open', count: 5 },
    { type: 'officeChair', anchor: 'onDesk', count: 5 },
    { type: 'monitor', anchor: 'onDesk', count: 5 },
    { type: 'keyboard', anchor: 'onDesk', count: 5 },
    { type: 'mug', anchor: 'onDesk', count: 5 },
    { type: 'paperStack', anchor: 'onDesk', count: 3 },
    { type: 'stickyNote', anchor: 'onDesk', count: 3 },
    { type: 'cableRun', anchor: 'open', count: 2 },
    { type: 'filingCabinet', anchor: 'open', count: 2 },
    { type: 'whiteboard', anchor: 'open', count: 1 },
    { type: 'printer', anchor: 'open', count: 1 },
    { type: 'waterCooler', anchor: 'open', count: 1 },
    { type: 'bin', anchor: 'open', count: 1 },
    { type: 'coatStand', anchor: 'open', count: 1 },
    { type: 'fireExtinguisher', anchor: 'open', count: 1 },
    { type: 'floorLamp', anchor: 'open', count: 1 },
    { type: 'cardboardBox', anchor: 'open', count: 1 },
  ],
  // Executive: the corner office the task is worked in — the sofa and the
  // plant stand in it, and two more plants soften the floor beyond.
  Executive: [
    ...ARCHITECTURE,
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
    { type: 'keyboard', anchor: 'onDesk', count: 6 },
    { type: 'mug', anchor: 'onDesk', count: 6 },
    { type: 'paperStack', anchor: 'onDesk', count: 4 },
    { type: 'stickyNote', anchor: 'onDesk', count: 4 },
    { type: 'sofa', anchor: 'open', count: 1 },
    { type: 'plant', anchor: 'open', count: 2 },
    { type: 'filingCabinet', anchor: 'open', count: 2 },
    { type: 'whiteboard', anchor: 'open', count: 1 },
    { type: 'waterCooler', anchor: 'open', count: 1 },
    { type: 'bin', anchor: 'open', count: 2 },
    { type: 'coatStand', anchor: 'open', count: 1 },
    { type: 'fireExtinguisher', anchor: 'open', count: 1 },
    { type: 'floorLamp', anchor: 'open', count: 2 },
    { type: 'cardboardBox', anchor: 'open', count: 1 },
    { type: 'cableRun', anchor: 'open', count: 1 },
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
  // The desk clutter of M6: the keyboard in front of the monitor, the mug to
  // the left of it, the paper stack on the right, the sticky note at the back.
  keyboard: { offset: [0, 0.1], onTop: true },
  mug: { offset: [-0.46, 0.06], onTop: true },
  paperStack: { offset: [0.4, 0.16], onTop: true },
  stickyNote: { offset: [-0.46, -0.24], onTop: true },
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

/**
 * The four sides of a cell, in a fixed order, as a unit step in cells.
 * North is -z, the same axis the lift door sits on.
 */
const SIDES = [
  { dx: 0, dz: -1 },
  { dx: 1, dz: 0 },
  { dx: 0, dz: 1 },
  { dx: -1, dz: 0 },
];

/** The character a grid holds at a cell, or '#' off the map. */
function gridAt(grid, cx, cz) {
  return grid[cz]?.[cx] ?? '#';
}

/**
 * The wall faces of a grid: every floor cell and the side of it that meets a
 * wall, in scan order. This is where the skirting runs and where a wall clock
 * hangs; nothing here is a literal position, it is read off the map.
 * @param {string[]} grid
 * @returns {Array<{cx:number,cz:number,dx:number,dz:number}>}
 */
export function wallFaces(grid) {
  const faces = [];
  for (let cz = 0; cz < grid.length; cz++) {
    for (let cx = 0; cx < grid[cz].length; cx++) {
      if (grid[cz][cx] === '#') continue;
      for (const side of SIDES) {
        if (gridAt(grid, cx + side.dx, cz + side.dz) === '#') {
          faces.push({ cx, cz, dx: side.dx, dz: side.dz });
        }
      }
    }
  }
  return faces;
}

/**
 * The doorways of a grid: an opening of one cell, or three cells with the
 * middle one taken, in a wall run.
 *
 * An opening is a run of floor cells along a wall line that has open floor on
 * both sides of the line — the passage runs through it. The opening is read
 * off the grid, so nothing here is a literal position: a wider run is a room
 * front rather than a doorway and gets no frame.
 *
 * @param {string[]} grid
 * @returns {Array<{cx:number,cz:number,axis:string}>} `axis` is the passage axis
 */
export function doorwayCells(grid) {
  const doors = [];
  const open = (x, z) => gridAt(grid, x, z) !== '#';
  const wall = (x, z) => !open(x, z);
  const wide = grid[0].length;
  const tall = grid.length;

  /**
   * Is a run of `width` cells at (cx, cz) along a wall line a doorway?
   * It has to be flanked by walls in that line, and the corners have to be
   * open: a one-cell gap needs all four, a three-cell opening needs one at
   * each end. That is what tells a door from a slot between two wall blocks
   * or from a passage running the length of a room block.
   */
  const takeRun = (cx, cz, end, axis) => {
    const width = axis === 'z' ? end - cx + 1 : end - cz + 1;
    if (width !== 1 && width !== 3) return;
    const flanked = axis === 'z'
      ? wall(cx - 1, cz) && wall(end + 1, cz)
      : wall(cx, cz - 1) && wall(cx, end + 1);
    if (!flanked) return;
    // The four cells off the two ends of the opening, two per end.
    const startCorners = axis === 'z'
      ? [wall(cx - 1, cz - 1), wall(cx - 1, cz + 1)]
      : [wall(cx - 1, cz - 1), wall(cx + 1, cz - 1)];
    const endCorners = axis === 'z'
      ? [wall(end + 1, cz - 1), wall(end + 1, cz + 1)]
      : [wall(cx - 1, end + 1), wall(cx + 1, end + 1)];
    // A one-cell gap needs every corner open, or it is a slot between wall
    // blocks; a three-cell opening needs one open corner at each end.
    if (width === 1) {
      if (startCorners[0] || startCorners[1] || endCorners[0] || endCorners[1]) return;
    } else if ((startCorners[0] && startCorners[1]) || (endCorners[0] && endCorners[1])) {
      return;
    }
    if (axis === 'z') doors.push({ cx: cx + Math.floor(width / 2), cz, axis });
    else doors.push({ cx, cz: cz + Math.floor(width / 2), axis });
  };

  // Openings in an east-west wall run: the passage runs along z.
  for (let cz = 1; cz < tall - 1; cz++) {
    let cx = 0;
    while (cx < wide) {
      if (!open(cx, cz) || !open(cx, cz - 1) || !open(cx, cz + 1)) { cx++; continue; }
      let end = cx;
      while (end + 1 < wide && open(end + 1, cz) && open(end + 1, cz - 1) && open(end + 1, cz + 1)) end++;
      takeRun(cx, cz, end, 'z');
      cx = end + 1;
    }
  }

  // Openings in a north-south wall run: the passage runs along x.
  for (let cx = 1; cx < wide - 1; cx++) {
    let cz = 0;
    while (cz < tall) {
      if (!open(cx, cz) || !open(cx - 1, cz) || !open(cx + 1, cz)) { cz++; continue; }
      let end = cz;
      while (end + 1 < tall && open(cx, end + 1) && open(cx - 1, end + 1) && open(cx + 1, end + 1)) end++;
      takeRun(cx, cz, end, 'x');
      cz = end + 1;
    }
  }

  return doors;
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
    // The cell the player actually starts on: a layout with no spawn cell on its
    // map (floor 1) spawns on the first open cell, found by findSpawn(), so that
    // is the cell to keep clear - not the meta's null.
    add(this.spawnCell());
    for (const hide of this.features.hides ?? []) add(hide);
    for (const lamp of this.lamps) add(lamp);
    for (const point of this.entry?.patrol ?? []) add(point);
    // A doorway is a way through the floor, so nothing stands in one either.
    for (const door of doorwayCells(this.grid)) add(door);
    return set;
  }

  /**
   * The cell the player starts on this floor: the layout's spawn cell, or - for a
   * layout whose map marks no spawn (floor 1) - the first open cell, the one
   * findSpawn() picks. Game places the player here, so it is the same cell the
   * dressing must leave empty.
   * @returns {{cx:number,cz:number}}
   */
  spawnCell() {
    if (this.entry?.spawn) return this.entry.spawn;
    const at = findSpawn(this.grid, this.cell);
    return { cx: Math.floor(at.x / this.cell), cz: Math.floor(at.z / this.cell) };
  }

  /**
   * Every cell the Manager's patrol legs cross, waypoints included.
   *
   * He walks a straight line from one waypoint to the next and has no
   * pathfinding (Manager.update), so a floor-standing prop on one of these cells
   * would stop him mid-leg - and the leg he is stopped on is the rest of the
   * night. v1.0.1 reserved the waypoint cells alone; this reserves the whole
   * corridor between them, and placeProps() keeps the solid props off it.
   * @returns {Set<string>} "cx,cz" keys
   */
  patrolCorridor() {
    const route = this.entry?.patrol ?? [];
    const set = new Set();
    if (!route.length) return set;
    for (let i = 0; i < route.length; i++) {
      const a = route[i];
      const b = route[(i + 1) % route.length];
      // Eight samples per cell: exact on a straight leg, fine enough on a
      // diagonal one that no cell it clips goes unlisted.
      const steps = Math.max(1, Math.ceil(Math.hypot(b.cx - a.cx, b.cz - a.cz) * 8));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        set.add(`${Math.round(a.cx + (b.cx - a.cx) * t)},${Math.round(a.cz + (b.cz - a.cz) * t)}`);
      }
    }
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

  /** The rotation that turns a wall prop off its wall face and into the room. */
  rotationFromWall(face) {
    return quarterTurn(Math.atan2(-face.dx, -face.dz));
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
    const faces = wallFaces(this.grid);
    const doors = doorwayCells(this.grid);
    const doorwayKeys = new Set(doors.map(({ cx, cz }) => `${cx},${cz}`));
    const used = this.reservedCells();
    const wallUsed = new Set();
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

    // A prop fixed to a wall face: pushed out to the face, facing into the room.
    // Its contact shadow stays on the slab at the foot of the wall, so it hugs
    // the wall and takes no floor cell from the dressing that stands in one.
    const putOnWall = (type, face, y) => {
      const off = cell / 2 - PROPS[type].size.depth / 2;
      placements.push({
        type,
        cx: face.cx,
        cz: face.cz,
        x: (face.cx + 0.5) * cell + face.dx * off,
        y,
        z: (face.cz + 0.5) * cell + face.dz * off,
        rotation: this.rotationFromWall(face),
        shadowY: 0.012,
        trim: true,
      });
    };

    // The skirting runs along every wall base, so it goes on after the props
    // that stand on a cell — otherwise it would take every cell it touched.
    const rows = [
      ...plan.filter((row) => row.anchor !== 'wallBase'),
      ...plan.filter((row) => row.anchor === 'wallBase'),
    ];

    for (const row of rows) {
      // The ceiling lamps go on the lamp cells themselves, straight from the meta.
      if (row.anchor === 'lamp') {
        for (const lamp of this.lamps) put(row.type, lamp.cx, lamp.cz, 0, 'ceiling');
        continue;
      }

      // The lift's inner leaves sit in front of the grey door frame, on the
      // lift cell, so the call panel beside them stays clear. The exit sign
      // hangs over the same opening at the height the kit names: the lift is
      // the way out of the floor.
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
          y: PROPS[row.type].hangHeight ?? 0,
          z: doorZ,
          rotation: 0,
          shadowY: 0.012,
          // The sign is hung over the lift, not stood on it.
          trim: PROPS[row.type].mount === 'wall',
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

      // A doorway: the frame stands in the gap, the sign hangs over it. Both
      // are read off the grid, and both face the way the passage runs.
      if (row.anchor === 'doorway') {
        const prop = PROPS[row.type];
        if (!prop) continue;
        const list = row.count === undefined ? doors : doors.slice(0, row.count);
        for (const door of list) {
          const at = this.center(door);
          placements.push({
            type: row.type,
            cx: door.cx,
            cz: door.cz,
            x: at.x,
            y: prop.hangHeight ?? 0,
            z: at.z,
            rotation: door.axis === 'z' ? 0 : QUARTER,
            shadowY: 0.012,
            trim: true,
          });
        }
        continue;
      }

      // A wall face: the wall clock and the skirting, pushed out to the wall.
      // The nearest faces to the lift come first, so the clock reads as part of
      // the lobby rather than of the corridor's far end.
      if (row.anchor === 'wall' || row.anchor === 'wallBase') {
        const prop = PROPS[row.type];
        if (!prop) continue;
        const y = prop.hangHeight ?? 0;
        if (row.anchor === 'wallBase') {
          for (const face of faces) {
            if (doorwayKeys.has(`${face.cx},${face.cz}`)) continue; // never across a doorway
            putOnWall(row.type, face, y);
          }
          continue;
        }
        const lift = this.features.lift;
        const pool = faces.filter((face) => !wallUsed.has(`${face.cx},${face.cz}`)
          && !doorwayKeys.has(`${face.cx},${face.cz}`));
        const ordered = lift
          ? pool
            .map((face, i) => ({ face, i, d: Math.hypot(face.cx - lift.cx, face.cz - lift.cz) }))
            .sort((a, b) => a.d - b.d || a.i - b.i)
            .map(({ face }) => face)
          : pool;
        let hung = 0;
        for (const face of ordered) {
          if (hung >= row.count) break;
          const key = `${face.cx},${face.cz}`;
          if (wallUsed.has(key)) continue;
          wallUsed.add(key);
          putOnWall(row.type, face, y);
          hung++;
        }
        continue;
      }

      const anchor = this.anchorCell(row.anchor);
      if (row.anchor !== 'open' && !anchor) continue;
      // A prop that blocks its cell never stands on the Manager's patrol
      // corridor: he walks the legs straight and cannot step around it. Props
      // that do not block (a bin, a cable run) may still dress the corridor.
      const clear = SOLID_PROPS.has(row.type) ? this.patrolCorridor() : null;
      const pool = cells.filter(([cx, cz]) => !used.has(`${cx},${cz}`)
        && !(clear !== null && clear.has(`${cx},${cz}`)));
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
   * A prop that blocks its cell may not seal the floor off.
   *
   * v1.0.1 item 6 reserved the cells the floor needs (reservedCells) but not the
   * floor between them: on floor 2 the dressing stood props on all four
   * neighbours of the lift cell (3,2), so the player arrived by lift, could not
   * take a single step, and the task cell (4,4) sat in a pocket of its own. The
   * night was not completable.
   *
   * So while an open cell is cut off from the spawn, the first blocking prop
   * that sits between the floor the player can walk and the floor he cannot is
   * lifted off its cell and stood on a free cell elsewhere on the floor - the
   * dressing keeps its props, and the player gets through. If the floor has no
   * room for it the prop is dropped instead.
   * @param {Array<object>} placements every placement, mutated in place
   */
  unseal(placements) {
    // A displaced prop may not stand where a prop already stands, where the
    // floor needs the cell, or on the Manager's patrol corridor.
    const keep = new Set([...this.reservedCells(), ...this.patrolCorridor()]);
    for (const p of placements) keep.add(`${p.cx},${p.cz}`);
    for (;;) {
      const reach = reachableCells(this.grid, this.spawnCell(), this.blocked);
      let cut = null;
      for (let cz = 0; cz < this.grid.length && cut === null; cz++) {
        for (let cx = 0; cx < this.grid[cz].length; cx++) {
          const key = `${cx},${cz}`;
          if (!this.blocked.has(key)) continue;
          let toWalkable = false;
          let toCutOff = false;
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const k = `${cx + dx},${cz + dz}`;
            if (reach.has(k)) toWalkable = true;
            else if (this.isFloorCell(cx + dx, cz + dz) && !this.blocked.has(k)) toCutOff = true;
          }
          if (toWalkable && toCutOff) { cut = key; break; }
        }
      }
      // Nothing bridges the two: what is cut off is cut off by the walls.
      if (cut === null) return;
      this.blocked.delete(cut);
      const [cx, cz] = cut.split(',').map(Number);
      // The prop that blocked the cell and anything standing on it (a desk's
      // chair, monitor and keyboard share its cell). The skirting and the wall
      // pieces that merely touch the cell stay: they take no floor.
      const moved = placements.filter((p) => `${p.cx},${p.cz}` === cut
        && ((SOLID_PROPS.has(p.type) && !p.trim && p.y <= 0) || p.host));
      for (const p of moved) placements.splice(placements.indexOf(p), 1);
      const to = this.freeCellFor(cx, cz, keep);
      if (to === null) continue;               // nowhere to stand it: it is off the floor
      const dx = (to.cx - cx) * this.cell;
      const dz = (to.cz - cz) * this.cell;
      for (const p of moved) {
        p.cx = to.cx;
        p.cz = to.cz;
        p.x += dx;
        p.z += dz;
        placements.push(p);
      }
      this.blocked.add(`${to.cx},${to.cz}`);
      keep.add(`${to.cx},${to.cz}`);
    }
  }

  /** True for a cell the player can stand on: anything but a wall and the void. */
  isFloorCell(cx, cz) {
    const row = this.grid[cz];
    return row !== undefined && cx >= 0 && cx < row.length && row[cx] !== '#';
  }

  /**
   * A free cell near (cx,cz) that a displaced prop can block without sealing
   * any of the floor off, or null when the floor has no such cell.
   * @param {number} cx the cell the prop is leaving
   * @param {number} cz
   * @param {Set<string>} keep the cells a prop may not take
   * @returns {{cx:number,cz:number}|null}
   */
  freeCellFor(cx, cz, keep) {
    const before = reachableCells(this.grid, this.spawnCell(), this.blocked);
    // Nearest first: the prop is stood on the closest cell that does not cost
    // the floor a step. Blocking a cell can only ever take that cell out of
    // reach, so a candidate is safe when the walk still finds every other cell
    // it found before.
    const pool = [];
    for (let z = 0; z < this.grid.length; z++) {
      for (let x = 0; x < this.grid[z].length; x++) {
        const key = `${x},${z}`;
        if (this.blocked.has(key) || keep.has(key) || !this.isFloorCell(x, z)) continue;
        pool.push({ cx: x, cz: z, d: Math.hypot(x - cx, z - cz) });
      }
    }
    pool.sort((a, b) => a.d - b.d || a.cz - b.cz || a.cx - b.cx);
    for (const { cx: x, cz: z } of pool) {
      const key = `${x},${z}`;
      this.blocked.add(key);
      const after = reachableCells(this.grid, this.spawnCell(), this.blocked);
      this.blocked.delete(key);
      if (after.size === before.size - 1) return { cx: x, cz: z };
    }
    return null;
  }

  /**
   * Build the floor's set dressing: one InstancedMesh per prop type for the
   * props, one more for their contact shadows, and nothing for a prop type the
   * floor does not carry.
   */
  buildProps() {
    const placements = this.placeProps();
    this.propPlacements = placements;
    // v1.0.1: the floor-standing furniture blocks its cell. Trim (skirting, wall
    // mounts), ceiling pieces and clutter stay walk-through, and a prop never
    // blocks a cell the floor needs (lift, task, hides, spawn, lamps, patrol,
    // doorways) — see reservedCells().
    this.blocked = new Set();
    const reserved = this.reservedCells();
    for (const p of placements) {
      if (!SOLID_PROPS.has(p.type) || p.trim || p.y > 0) continue;
      const key = `${p.cx},${p.cz}`;
      if (reserved.has(key)) continue;
      this.blocked.add(key);
    }
    // ...and the furniture may not seal a room off either: see unseal().
    this.unseal(placements);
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
