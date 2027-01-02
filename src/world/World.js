import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { findSpawn, reachableCells } from './Collision.js';
import {
  PROPS,
  buildProp,
  liftPortalParts,
  liftCallPanelGeometry,
  taskObjectParts,
  receptionDeskParts,
  glazingParts,
  lightPanelGeometry,
  floorIndicatorTexture,
  drawFloorIndicator,
  mergeByMaterial,
  cctvBodyGeometry,
  cctvHeadGeometry,
  partitionScreenGeometry,
  noticeboardGeometry,
  badgeReaderGeometry,
  badgeReaderLedGeometry,
  triangleCount,
} from './Kit.js';
import {
  monitorAtlasTexture,
  monitorScreenGeometry,
  panelUOffset,
  noticeboardTexture,
} from '../vfx/paperwork.js';
import {
  BADGE_LED_DEFAULTS,
  badgeLedIntensity,
  createBadgeLedState,
  createBadgeReaderState,
  stepBadgeLed,
  stepBadgeReader,
} from './BadgeReader.js';
import {
  STRINGS,
  MONITOR_STRING_KEYS,
  NOTICEBOARD_HEADING_KEY,
  NOTICEBOARD_RULE_KEYS,
  NOTICEBOARD_FOOTER_KEY,
} from '../ui/strings.js';
import { FLOOR_1, FLOOR_1_PATROL, FLOOR_1_META } from './layouts/floor1.js';
import { FLOOR_2, FLOOR_2_PATROL, FLOOR_2_META } from './layouts/floor2.js';
import { FLOOR_3, FLOOR_3_PATROL, FLOOR_3_META } from './layouts/floor3.js';
import { FLOOR_4, FLOOR_4_PATROL, FLOOR_4_META } from './layouts/floor4.js';
import { FLOOR_5, FLOOR_5_PATROL, FLOOR_5_META } from './layouts/floor5.js';
import { NIGHT_2 } from './layouts/night2/index.js';

/**
 * A floor or ceiling plane whose texture repeats every `module` metres rather
 * than once across the whole room: a 32 m room is 16 tiles of a 2 m module, so
 * the suspended ceiling reads as tiles and the carpet as carpet.
 * @param {number} width
 * @param {number} depth
 * @param {number} module the repeat, in metres
 */
function tiledPlane(width, depth, module) {
  const geometry = new THREE.PlaneGeometry(width, depth);
  const uv = geometry.getAttribute('uv');
  const su = width / module;
  const sv = depth / module;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  uv.needsUpdate = true;
  return geometry;
}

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
 * Night 2's floors (Q8): the second building, the Annexe, keyed by its own
 * floor numbers 1-5 and carrying the same fields FLOORS holds.
 *
 * They are kept out of FLOORS on purpose. FLOORS is night 1's building, keyed
 * 1-5, and the game reads it as "the floors of this building" — the lift's
 * shaft noise (Lift.shaftNoise) walks every key of it, and tests/lift-shaft
 * asserts that a floor number with no layout answers null. So the second night
 * gets its own table, and entryFor() below looks in both.
 */
export const FLOORS_NIGHT_2 = NIGHT_2.floors;

/**
 * The floor whose layout this is. The game hands World the floor's map and its
 * lift, task and hide cells but not its name or its lamp cells, so World finds
 * the rest of the floor's meta by matching the map it was given — in either
 * building, night 1's FLOORS or night 2's FLOORS_NIGHT_2.
 * @param {string[]} layout
 */
function entryFor(layout) {
  const tables = [FLOORS, FLOORS_NIGHT_2];
  for (const table of tables) {
    for (const key of Object.keys(table)) {
      if (table[key].map === layout) return table[key];
    }
  }
  for (const table of tables) {
    for (const key of Object.keys(table)) {
      const map = table[key].map;
      if (map.length === layout.length && map.every((row, i) => row === layout[i])) return table[key];
    }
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

/** Clamp a number to a range. */
function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

/** An angle folded into (-PI, PI]. */
function wrapAngle(angle) {
  const turn = Math.PI * 2;
  return ((((angle + Math.PI) % turn) + turn) % turn) - Math.PI;
}

/**
 * Q13: pick `count` cells out of a pool, as far apart as the floor allows. The
 * cell nearest the anchor goes first (the lift, so a dome watches the lobby),
 * then each pick is the cell furthest from every cell already picked. Ties fall
 * in scan order, so the same floor always gets the same domes.
 * @param {Array<[number,number]>} pool
 * @param {number} count
 * @param {{cx:number,cz:number}|null} [anchor]
 * @returns {Array<[number,number]>}
 */
function spreadCells(pool, count, anchor = null) {
  if (!pool.length || count <= 0) return [];
  let first = 0;
  if (anchor) {
    let best = Infinity;
    pool.forEach(([cx, cz], i) => {
      const d = Math.hypot(cx - anchor.cx, cz - anchor.cz);
      if (d < best) { best = d; first = i; }
    });
  }
  const chosen = [pool[first]];
  while (chosen.length < Math.min(count, pool.length)) {
    let pick = null;
    let pickD = -1;
    for (const cell of pool) {
      if (chosen.includes(cell)) continue;
      let d = Infinity;
      for (const s of chosen) d = Math.min(d, Math.hypot(cell[0] - s[0], cell[1] - s[1]));
      if (d > pickD) { pickD = d; pick = cell; }
    }
    if (!pick) break;
    chosen.push(pick);
  }
  return chosen;
}

/**
 * What each shell material looks like before applyMaterials() dresses it with
 * the shared library material of the same name. The library is the real look;
 * these are what the tests (which build a floor in node, with no renderer) and
 * any first frame before the dressing see.
 */
const SHELL_COLOURS = {
  metal: { color: 0x8c97a3, roughness: 0.35, metalness: 0.9 },
  laminate: { color: 0x3b4652, roughness: 0.55, metalness: 0 },
  glass: {
    color: 0xe8eef5,
    roughness: 0.08,
    metalness: 0,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  },
  paper: { color: 0xe9e6e0, roughness: 0.86, metalness: 0 },
  dado: { color: 0x3b4652, roughness: 0.72, metalness: 0 },
  // The lit pieces — the recess behind the lift doors, the server LEDs. Not a
  // name in the material library, so applyMaterials() leaves them alone.
  glow: { color: 0xffe2b0, roughness: 1, metalness: 0, emissive: 0xffe2b0, emissiveIntensity: 1 },
};

/** The warm sodium-lamp colour, for the lit panels under the ceiling lamps. */
const PALETTE_LAMP = 0xffe2b0;

/** The four quarter turns, precomputed: a wall face only ever needs one. */
const quarterTurns = [0, 1, 2, 3].map((k) => new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(0, 1, 0),
  k * QUARTER,
));

/**
 * A unit box, built once: the ceiling grid scales it per instance, so a floor
 * pays for one BoxGeometry rather than one per rail. Each floor clones it, so
 * disposing a floor never touches the next one's.
 */
const unitBoxGeometry = new THREE.BoxGeometry(1, 1, 1);
function unitBox() {
  return unitBoxGeometry.clone();
}

/**
 * The fixture geometry each floor clones: the lift surround, the task object,
 * the reception desk and the glazed screen never change from floor to floor, so
 * they are merged once and copied. A floor's build budget is 30 ms and the
 * dressing already spends most of it.
 */
const fixtureCache = new Map();
function cachedFixture(key, build) {
  if (!fixtureCache.has(key)) fixtureCache.set(key, build());
  return fixtureCache.get(key);
}

/**
 * The dado band and its cap rail, built once per cell size and cloned per
 * floor: every wall face is one cell wide, so the geometry never changes.
 */
const dadoCache = new Map();
function dadoGeometry(cell) {
  if (!dadoCache.has(cell)) {
    const shell = CONFIG.shell;
    const width = cell - 0.02;
    const band = new THREE.PlaneGeometry(width, shell.dadoHeight);
    band.translate(0, shell.dadoHeight / 2, 0);
    const rail = new THREE.PlaneGeometry(width, shell.dadoRail);
    rail.translate(0, shell.dadoHeight + shell.dadoRail / 2, shell.dadoThickness);
    const merged = mergeGeometries([band, rail], false);
    band.dispose();
    rail.dispose();
    merged.computeBoundingSphere();
    dadoCache.set(cell, merged);
  }
  return dadoCache.get(cell).clone();
}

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
    // The office shell (M7): the pieces that are the building rather than the
    // furniture in it. `shellParts` collects geometry while the floor is being
    // built and `buildShell()` merges it into one mesh per material.
    this.shellParts = [];
    this.shellMeshes = [];
    this.fixtures = [];
    this.indicator = null;
    this.indicatorTexture = null;
    this.ceilingGrid = null;
    this.dado = null;
    // Q13: the ceiling CCTV domes — { body, head, domes, material, led, ... }.
    this.cctv = null;
    // Q14: the cubicle partitions. `partitions` is the cells that were actually
    // placed (the layout's list, less any cell the placement rule refused) and
    // `partitionsMesh` is the one InstancedMesh they are drawn with.
    this.partitions = [];
    this.partitionsMesh = null;
    // Q17: the building's own paperwork. `monitorScreens` is one entry per
    // monitor on the floor ({ key, text, panel, x, y, z, rotation }), drawn on
    // ONE InstancedMesh; `noticeboard` is the board of rules hung on a wall;
    // `badgeReader` is the reader beside the lift door, with the state the beep
    // rule keeps.
    this.monitorScreens = [];
    this.monitorScreenMesh = null;
    this.noticeboard = null;
    this.badgeReader = null;
    // Q17: the wall faces the paperwork has already hung on ("cx,cz" keys), so
    // the reader and the board do not end up on the same face of the wall.
    this.paperworkFaces = new Set();
    // The hiding spots on this floor: { id, kind, x, z } in world metres.
    this.hideSpots = [];
    // The floor's entry in FLOORS, so the dressing knows its name and lamp cells.
    this.entry = entryFor(layout);
    this.lamps = features.lamps ?? this.entry?.lamps ?? [];
    // The fixtures the layout meta places by cell (the reception desk).
    this.fixtures = this.entry?.fixtures ?? [];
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
    const floor = new THREE.Mesh(tiledPlane(width, depth, CONFIG.shell.tileModule), floorMat);
    floor.userData.materialName = 'carpet';
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(width / 2, 0, depth / 2);
    this.group.add(floor);

    const ceiling = new THREE.Mesh(
      tiledPlane(width, depth, CONFIG.shell.tileModule),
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
    // ...and the shell last, because the glazed screens stand on wall faces the
    // dressing has already spoken for (the wall clock takes the nearest two).
    this.buildShell();
    // Q13: the ceiling domes go up after the dressing, so they take no cell the
    // furniture already stands on.
    this.buildCctv();
    // Q14: the cubicle partitions last of all: they block their cell like a
    // solid prop, so they are chosen against the blocked set the dressing has
    // already produced and checked against the reachability the floor needs.
    this.buildPartitions();
    // Q17: the building's own paperwork last, and it takes no cell at all: the
    // monitors' messages ride on monitors the dressing has already stood on its
    // desks, and the noticeboard and the badge reader hang on wall faces the
    // clock has left free.
    this.buildMonitorScreens();
    this.buildBadgeReader();
    this.buildNoticeboard();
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
    this.cachedFaces = null;
    this.cachedDoors = null;
    const cells = wallCells(grid);
    if (this.walls && this.walls.count === cells.length) {
      this.writeWalls(this.walls, cells);
      return;
    }
    this.disposeWalls();
    this.walls = this.buildWalls(grid);
  }

  /**
   * The wall faces of the current grid, computed once and kept: the dressing
   * and the shell both read them, and a floor's build budget is 30 ms.
   * @returns {Array<{cx:number,cz:number,dx:number,dz:number}>}
   */
  faces() {
    if (!this.cachedFaces) this.cachedFaces = wallFaces(this.grid);
    return this.cachedFaces;
  }

  /** The doorways of the current grid, computed once and kept. */
  doors() {
    if (!this.cachedDoors) this.cachedDoors = doorwayCells(this.grid);
    return this.cachedDoors;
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

  /**
   * The lift: a brushed-steel surround round the opening, the recessed pocket
   * the two leaves close over, the lit recess behind them, the floor indicator
   * on the head panel and the call panel beside the door.
   *
   * It stands on the lift cell exactly where it always did — the call panel's
   * x/z is `world.liftButton`, the point Game puts the lift prompt on and the
   * number CONFIG.lift.panelOffset gives. The doorway itself is left clear: the
   * leaves are the kit's `liftDoor` prop, and the surround is only
   * CONFIG.shell.liftFrameDepth deep at the cell's north edge, so the player
   * walks in.
   *
   * Cost: the steel merges into the floor's one metal fixture mesh, the recess
   * into its one glow mesh, and only the floor indicator (a canvas texture)
   * and the call panel (Game flashes it) are meshes of their own.
   */
  buildLift(lift) {
    const cfg = CONFIG.lift;
    const shell = CONFIG.shell;
    const at = this.center(lift);
    // The plane the call panel has always sat on: the north edge of the cell.
    const z = at.z - this.cell / 2 + cfg.doorDepth / 2;
    const panelX = at.x + cfg.panelOffset;

    const portal = cachedFixture(`portal:${this.cell}:${CONFIG.world.wallHeight}`, () => {
      const built = liftPortalParts({
        cell: this.cell,
        wallHeight: CONFIG.world.wallHeight,
        lift: cfg,
        shell,
      });
      return { ...built, parts: mergeByMaterial(built.parts) };
    });
    for (const piece of portal.parts) {
      const geometry = piece.geometry.clone();
      geometry.translate(at.x, 0, at.z);
      this.shellParts.push({ material: piece.material, geometry });
    }
    // The lit recess behind the leaves, seen through the seam between them.
    const recess = portal.recess.clone();
    recess.translate(at.x, 0, at.z);
    this.shellParts.push({ material: 'glow', geometry: recess });

    // The floor indicator: a canvas of the floor number, in its steel bezel.
    this.indicator = {
      x: at.x + portal.indicator.x,
      y: portal.indicator.y,
      z: at.z + portal.indicator.z,
      width: portal.indicator.width,
      height: portal.indicator.height,
    };
    this.buildFloorIndicator();

    // The call panel: one mesh, so Game.setLiftPanel() can flash it.
    const panel = liftCallPanelGeometry({ lift: cfg, shell, cell: this.cell });
    const material = new THREE.MeshStandardMaterial({
      color: cfg.panelColor,
      roughness: 0.55,
      metalness: 0.2,
      emissive: new THREE.Color(cfg.panelColor),
      emissiveIntensity: 0.35,
    });
    const mesh = new THREE.Mesh(panel.geometry, material);
    mesh.name = 'lift-call-panel';
    mesh.position.set(at.x, 0, at.z);
    this.group.add(mesh);
    this.liftPanel = mesh;
    this.liftButton = { x: panelX, z };
    this.liftDoor = { x: at.x, z };
  }

  /**
   * The floor-number display above the lift door. The number is drawn to a
   * canvas and hung on a quad in its bezel; where there is no DOM to draw on
   * (the tests build the floor in node) the display is a plain lit panel.
   */
  buildFloorIndicator() {
    const at = this.indicator;
    if (!at) return;
    const floor = this.entry?.floor ?? 1;
    const texture = floorIndicatorTexture(floor);
    this.indicatorTexture = texture;
    const material = new THREE.MeshStandardMaterial({
      color: texture ? 0xffffff : CONFIG.lift.panelColor,
      roughness: 0.5,
      metalness: 0,
      emissive: new THREE.Color(0xffd27a),
      emissiveIntensity: texture ? 0.9 : 0.35,
      map: texture,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(at.width, at.height), material);
    mesh.name = 'lift-floor-indicator';
    mesh.position.set(at.x, at.y, at.z);
    this.group.add(mesh);
    this.floorIndicator = mesh;
    // Q16: the number on the display now, and the lamp's own brightness, so
    // the counter can redraw the one and the flicker dim the other and the
    // display still goes back to exactly what the look pass set.
    this.indicatorFloor = floor;
    this.indicatorBaseIntensity = material.emissiveIntensity;
  }

  /**
   * Q16: the lift's floor counter, on the display above the door - the panel
   * the player is looking at when the car is called. Redraws the one canvas
   * the look pass made: no new mesh, no new draw call.
   * @param {number} floor the floor the car is passing (1..5)
   * @returns {number} the number now on the display
   */
  setFloorIndicator(floor) {
    const value = Number.isFinite(Number(floor)) ? Math.round(Number(floor)) : 0;
    if (value <= 0) return this.indicatorFloor;
    this.indicatorFloor = value;
    const texture = this.indicatorTexture;
    const canvas = texture && texture.image;
    if (!canvas || typeof canvas.getContext !== 'function') return value;
    drawFloorIndicator(canvas.getContext('2d'), canvas.width, canvas.height, value);
    texture.needsUpdate = true;
    return value;
  }

  /**
   * Q16: the car's light, as a multiplier on the indicator's emissive: 1 is the
   * look pass's own brightness, 0 is dark. The flicker (src/vfx/liftLight.js)
   * is what drives it, once per floor passed.
   * @param {number} level 0..1
   * @returns {number} the emissive intensity now set
   */
  setFloorIndicatorLight(level) {
    const mesh = this.floorIndicator;
    if (!mesh || !mesh.material) return 1;
    const base = Number.isFinite(this.indicatorBaseIntensity) ? this.indicatorBaseIntensity : 1;
    const value = Math.min(1, Math.max(0, Number.isFinite(Number(level)) ? Number(level) : 1));
    const next = base * value;
    if (mesh.material.emissiveIntensity !== next) mesh.material.emissiveIntensity = next;
    return next;
  }

  /**
   * The floor's task object: a filing cabinet on 2, a desk with a stamp on 3, a
   * server rack on 4 and a signing pad on 5.
   *
   * Its x/z is the task cell centre and its footprint stays inside that cell —
   * the task system and Game's interact item read `CONFIG.floorTask` and the
   * cell, never the mesh.
   */
  buildTask(task) {
    const cfg = CONFIG.floorTask;
    const at = this.center(task);
    const floor = this.entry?.floor ?? 1;
    const parts = cachedFixture(`task:${floor}`, () => mergeByMaterial(taskObjectParts({ floor, task: cfg })));
    for (const piece of parts) {
      const geometry = piece.geometry.clone();
      geometry.translate(at.x, 0, at.z);
      this.shellParts.push({ material: piece.material, geometry });
    }
    this.taskObject = { x: at.x, z: at.z, floor };
  }

  /**
   * A hiding spot: a desk you get under, or a server rack you get inside. The
   * layout metas carry a cell and no kind, so the kinds alternate down the list.
   * The spot wears the kit's desk or rack, not a plain box, so it reads as the
   * piece of furniture the player is getting behind.
   * @param {{cx:number,cz:number,kind?:string}} hide
   * @param {number} index its place in the floor's hide list
   * @returns {{id:string,kind:string,x:number,z:number}} the spot
   */
  buildHide(hide, index = 0) {
    const kinds = CONFIG.hiding.kinds;
    const kind = hide.kind ?? kinds[index % kinds.length];
    const cfg = CONFIG.hiding[kind];
    const at = this.center(hide);
    const mesh = new THREE.Mesh(
      this.hideGeometry(kind, cfg),
      new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.85 }),
    );
    mesh.position.set(at.x, 0, at.z);
    this.group.add(mesh);
    return { id: `hide-${index}`, kind, x: at.x, z: at.z };
  }

  /**
   * The geometry of a hiding spot: the kit's own desk (for the one you get
   * under) or server rack (for the one you get inside), scaled to the
   * footprint and height CONFIG.hiding gives the spot. One mesh, one draw call
   * — the same as the plain box it replaces.
   * @param {string} kind 'desk' | 'rack'
   * @param {{width:number,height:number,depth:number}} cfg
   */
  hideGeometry(kind, cfg) {
    const prop = buildProp(kind === 'rack' ? 'serverRack' : 'desk');
    const geometry = prop.geometry;
    const size = prop.size;
    geometry.scale(cfg.width / size.width, cfg.height / size.height, cfg.depth / size.depth);
    prop.material.dispose();
    prop.shadowGeometry.dispose();
    prop.shadowMaterial.dispose();
    geometry.computeBoundingSphere();
    return geometry;
  }

  // ---------------------------------------------------------------- shell

  /**
   * The office shell (M7 look pass): the suspended ceiling grid, the painted
   * dado, and the fixtures merged by material — the lift surround, the task
   * object, the reception desk and the glazed screens.
   *
   * Everything here is read off the grid and the layout meta, and every piece
   * wears a name from the art material library, so applyMaterials() dresses it
   * like the walls.
   */
  buildShell() {
    this.buildCeilingGrid();
    this.buildDado();
    this.buildFixtures();
  }

  /**
   * A material for a shell piece: named for the library, so applyMaterials()
   * replaces it with the shared one at draw time. The colour here is only what
   * the piece looks like before that happens (and in the tests, which build
   * the floor in node without a renderer).
   */
  shellMaterial(name) {
    const look = SHELL_COLOURS[name] ?? { color: 0x8c97a3, roughness: 0.7, metalness: 0 };
    const material = new THREE.MeshStandardMaterial({ ...look });
    material.userData.materialName = name;
    return material;
  }

  /**
   * The suspended ceiling: steel T-bar rails on a 2 m module (one cell) hung
   * under the ceiling plane. One InstancedMesh, one draw call, and the unit
   * box is scaled per instance so the rails running both ways share it.
   */
  buildCeilingGrid() {
    const { cell, grid } = this;
    const look = CONFIG.world;
    const shell = CONFIG.shell;
    const width = grid[0].length * cell;
    const depth = grid.length * cell;
    const spacing = shell.ceilingGridSpacing;
    const across = Math.floor(width / spacing) + 1;
    const down = Math.floor(depth / spacing) + 1;
    const mesh = new THREE.InstancedMesh(
      unitBox(),
      this.shellMaterial('metal'),
      across + down,
    );
    mesh.userData.shell = true;
    mesh.name = 'ceiling-grid';
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const y = look.wallHeight - shell.ceilingGridHeight / 2;
    let i = 0;
    // Rails running east-west, then north-south: the ceiling's own grid.
    for (let k = 0; k < down; k++) {
      p.set(width / 2, y, k * spacing);
      s.set(width, shell.ceilingGridHeight, shell.ceilingGridRail);
      m.compose(p, q, s);
      mesh.setMatrixAt(i++, m);
    }
    for (let k = 0; k < across; k++) {
      p.set(k * spacing, y, depth / 2);
      s.set(shell.ceilingGridRail, shell.ceilingGridHeight, depth);
      m.compose(p, q, s);
      mesh.setMatrixAt(i++, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere?.();
    this.group.add(mesh);
    this.ceilingGrid = mesh;
  }

  /**
   * The painted dado: a darker band round every wall face, with a cap rail on
   * top. One InstancedMesh, one draw call: every wall face is one cell wide, so
   * the band and its rail are one geometry built once in metres and instanced
   * a face at a time. The faces come off the grid itself (wallFaces) and never
   * cross a doorway.
   */
  buildDado() {
    const { cell } = this;
    const shell = CONFIG.shell;
    const doorways = new Set(this.doors().map(({ cx, cz }) => `${cx},${cz}`));
    const faces = this.faces().filter((face) => !doorways.has(`${face.cx},${face.cz}`));
    if (!faces.length) return;
    const mesh = new THREE.InstancedMesh(dadoGeometry(cell), this.shellMaterial('dado'), faces.length);
    mesh.userData.shell = true;
    mesh.name = 'wall-dado';
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3(1, 1, 1);
    const off = cell / 2 - shell.dadoThickness - 0.004;
    faces.forEach((face, i) => {
      const q = quarterTurns[this.rotationFromWall(face) / QUARTER & 3];
      p.set(
        (face.cx + 0.5) * cell + face.dx * off,
        0,
        (face.cz + 0.5) * cell + face.dz * off,
      );
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere?.();
    this.group.add(mesh);
    this.dado = mesh;
  }

  /**
   * The fixtures: everything the shell stands in the room, merged into one
   * mesh per material — a whole floor's worth of steel is a single draw call.
   * The pieces are the lift surround (collected by buildLift), the task object
   * (buildTask), the reception desk from the layout meta and the glazed screens.
   */
  buildFixtures() {
    const parts = [...this.shellParts];
    this.shellParts = [];

    // The fixtures the layout meta names by cell: the reception desk.
    for (const fixture of this.fixtures ?? []) {
      if (fixture.type !== 'receptionDesk') continue;
      const at = this.center(fixture);
      const pieces = cachedFixture('reception', () => mergeByMaterial(
        receptionDeskParts({ reception: CONFIG.shell.reception }),
      ));
      for (const piece of pieces) {
        const geometry = piece.geometry.clone();
        geometry.translate(at.x, 0, at.z);
        parts.push({ material: piece.material, geometry });
      }
    }

    // The glazed screens: the wall faces nearest the lift that the dressing has
    // not already hung something on (the wall clock takes the nearest two).
    const glazing = CONFIG.shell.glazing;
    if (glazing.count > 0) {
      const used = new Set();
      for (const p of this.propPlacements) {
        // Only the pieces hung up the wall take a face: the wall clock and the
        // exit sign. The skirting runs along the base of every face, and the
        // screen's sill is 1.15 m up, so they do not collide.
        if (p.trim && p.y > 0) used.add(`${p.cx},${p.cz}`);
      }
      const doorways = new Set(this.doors().map(({ cx, cz }) => `${cx},${cz}`));
      const lift = this.features.lift;
      const pool = this.faces()
        .filter((face) => !used.has(`${face.cx},${face.cz}`) && !doorways.has(`${face.cx},${face.cz}`));
      const ordered = lift
        ? pool
          .map((face, i) => ({ face, i, d: Math.hypot(face.cx - lift.cx, face.cz - lift.cz) }))
          .sort((a, b) => a.d - b.d || a.i - b.i)
          .map(({ face }) => face)
        : pool;
      let hung = 0;
      for (const face of ordered) {
        if (hung >= glazing.count) break;
        const key = `${face.cx},${face.cz}`;
        if (used.has(key)) continue;
        used.add(key);
        const pieces = cachedFixture('glazing', () => mergeByMaterial(glazingParts(glazing)));
        const off = this.cell / 2 - 0.04;
        const x = (face.cx + 0.5) * this.cell + face.dx * off;
        const z = (face.cz + 0.5) * this.cell + face.dz * off;
        for (const piece of pieces) {
          const geometry = piece.geometry.clone();
          geometry.rotateY(this.rotationFromWall(face));
          geometry.translate(x, glazing.sill, z);
          parts.push({ material: piece.material, geometry });
        }
        hung++;
      }
    }

    // One mesh per material: merge, then stand it in the floor's group.
    for (const { material, geometry } of mergeByMaterial(parts)) {
      const mesh = new THREE.Mesh(geometry, this.shellMaterial(material));
      mesh.name = `shell-${material}`;
      mesh.userData.shell = true;
      this.group.add(mesh);
      this.shellMeshes.push(mesh);
    }

    // The lit panels: a diffuser under each ceiling lamp, so the floor's lamps
    // read as lit fittings rather than as dark boxes. One mesh for them all.
    const glow = this.buildLightPanels();
    if (glow) this.shellMeshes.push(glow);
  }

  /**
   * The glowing diffuser under every ceiling lamp. One InstancedMesh for the
   * floor — a warm panel hanging just under the kit lamp's own diffuser plate.
   */
  buildLightPanels() {
    if (!this.lamps.length) return null;
    const look = CONFIG.world;
    const size = PROPS.ceilingLamp.size.width * 0.82;
    const mesh = new THREE.InstancedMesh(
      lightPanelGeometry(size, size),
      new THREE.MeshBasicMaterial({ color: PALETTE_LAMP, fog: false }),
      this.lamps.length,
    );
    mesh.userData.shell = true;
    mesh.name = 'ceiling-light-panels';
    const m = new THREE.Matrix4();
    // Q11: each panel is its own fitting, so the mesh carries a per-instance
    // colour the Lighting system writes every frame - it multiplies the lamp
    // colour, so 1 is a lit tube and 0 a dead one. It is made here, before the
    // first render, so the material is compiled for it once: an instance colour
    // added later would recompile the shader mid-night.
    const white = new THREE.Color(1, 1, 1);
    this.lamps.forEach((lamp, i) => {
      const at = this.center(lamp);
      m.makeTranslation(at.x, look.wallHeight - 0.085, at.z);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, white);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere?.();
    this.group.add(mesh);
    return mesh;
  }

  // ------------------------------------------------------- Q13: CCTV domes

  /**
   * Q13: the ceiling CCTV domes — a small dome hung under the ceiling on a few
   * floor cells of this floor, its head turning to face the player (updateCctv)
   * and a tiny LED that reads the Manager's floor.
   *
   * They are two InstancedMeshes for the whole floor, so two draw calls
   * whatever the count: the body (the flange and the housing skirt, which never
   * move) and the head (the lens ball, the barrel and the LED, which does).
   *
   * They are a tell and nothing else: they are flagged `userData.shell`, so
   * they are not prop types, they are never added to `blocked`, they are in no
   * interact list and no noise field, they cast no shadow and they never touch
   * the Manager. The LED is the state Game already shows in the HUD.
   *
   * A dome never goes on a lamp cell (the lamp hangs there), on the lift cell
   * (the steel surround stands there) or over a doorway (the exit sign hangs
   * there).
   * @returns {object|null} the floor's cctv block, or null when disabled
   */
  buildCctv() {
    const cfg = CONFIG.cctv;
    if (!cfg?.enabled) return null;
    const { cell, grid } = this;

    const taken = new Set(this.lamps.map((lamp) => `${lamp.cx},${lamp.cz}`));
    for (const door of this.doors()) taken.add(`${door.cx},${door.cz}`);
    if (this.features.lift) taken.add(`${this.features.lift.cx},${this.features.lift.cz}`);
    const cells = spreadCells(
      floorCells(grid).filter(([cx, cz]) => !taken.has(`${cx},${cz}`)),
      cfg.count,
      this.features.lift ?? null,
    );
    if (!cells.length) return null;

    const mountY = CONFIG.world.wallHeight - cfg.drop;

    const body = new THREE.InstancedMesh(
      cctvBodyGeometry(cfg),
      new THREE.MeshStandardMaterial({
        color: cfg.bodyColor,
        roughness: cfg.bodyRoughness,
        metalness: cfg.bodyMetalness,
      }),
      cells.length,
    );
    body.userData.shell = true;
    body.name = 'cctv-bodies';

    // The head: unlit and vertex-coloured, so the one colour the dome writes
    // per frame (the LED's) never touches the lens — see cctvHeadGeometry.
    const head = new THREE.InstancedMesh(
      cctvHeadGeometry(cfg),
      new THREE.MeshBasicMaterial({ vertexColors: true, color: cfg.ledAmber }),
      cells.length,
    );
    head.userData.shell = true;
    head.name = 'cctv-heads';
    head.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const matrix = new THREE.Matrix4();
    const domes = cells.map(([cx, cz], i) => {
      const at = this.center({ cx, cz });
      const y = mountY - cfg.headOffset;
      matrix.makeTranslation(at.x, mountY, at.z);
      body.setMatrixAt(i, matrix);
      // The head starts level, looking down -Z; updateCctv() turns it.
      matrix.makeTranslation(at.x, y, at.z);
      head.setMatrixAt(i, matrix);
      return { cx, cz, x: at.x, y, z: at.z, mountY, yaw: 0, pitch: 0 };
    });
    body.instanceMatrix.needsUpdate = true;
    head.instanceMatrix.needsUpdate = true;
    body.computeBoundingSphere?.();
    head.computeBoundingSphere?.();
    this.group.add(body, head);

    this.cctv = {
      body,
      head,
      domes,
      material: head.material,
      led: 'amber',
      managerHere: false,
      triangles: triangleCount(body.geometry) + triangleCount(head.geometry),
    };
    return this.cctv;
  }

  /**
   * Q13: one frame of the domes. Every head turns to face the player's eye —
   * a yaw about the vertical and a pitch about its own axis, both clamped, and
   * both eased so the head swings onto the player rather than snapping — and
   * the LED takes the Manager's floor: red while he is on this floor, amber
   * while he is not.
   *
   * `managerHere` is the state Game already has (manager.floor ===
   * floorNumber), passed in — the dome reads it and does nothing else with it.
   *
   * @param {{x:number,y?:number,z:number}} playerPos the player's feet
   * @param {boolean} managerHere is the Manager on this floor
   * @param {number} [dt] seconds since the last frame
   * @returns {{led:string, managerHere:boolean}|null}
   */
  updateCctv(playerPos, managerHere = false, dt = 0) {
    const cctv = this.cctv;
    if (!cctv) return null;
    const cfg = CONFIG.cctv;

    // The tell. All the domes on a floor share the one state, so it is one
    // material colour and one write — only when the state flips.
    const led = managerHere ? 'red' : 'amber';
    if (led !== cctv.led) {
      cctv.led = led;
      cctv.material.color.setHex(managerHere ? cfg.ledRed : cfg.ledAmber);
    }
    cctv.managerHere = Boolean(managerHere);

    const px = playerPos?.x ?? 0;
    const py = (playerPos?.y ?? 0) + cfg.lookHeight;
    const pz = playerPos?.z ?? 0;
    const k = cfg.turnSeconds > 0 ? 1 - Math.exp(-Math.max(0, dt) / cfg.turnSeconds) : 1;

    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);

    cctv.domes.forEach((dome, i) => {
      const dx = px - dome.x;
      const dz = pz - dome.z;
      const flat = Math.hypot(dx, dz);
      // Directly under the dome there is no bearing to take: it holds the one
      // it has and looks straight down at the floor.
      const yaw = flat > cfg.minDistance ? Math.atan2(-dx, -dz) : dome.yaw;
      const pitch = Math.atan2(py - dome.y, flat);
      const targetYaw = clamp(yaw, -cfg.yawLimit, cfg.yawLimit);
      const targetPitch = clamp(pitch, -cfg.pitchLimit, cfg.pitchLimit);

      dome.yaw = clamp(wrapAngle(dome.yaw + wrapAngle(targetYaw - dome.yaw) * k), -cfg.yawLimit, cfg.yawLimit);
      dome.pitch = clamp(dome.pitch + (targetPitch - dome.pitch) * k, -cfg.pitchLimit, cfg.pitchLimit);

      euler.set(dome.pitch, dome.yaw, 0, 'YXZ');
      quaternion.setFromEuler(euler);
      matrix.compose(position.set(dome.x, dome.y, dome.z), quaternion, scale);
      cctv.head.setMatrixAt(i, matrix);
    });
    cctv.head.instanceMatrix.needsUpdate = true;
    cctv.head.computeBoundingSphere?.();
    return { led: cctv.led, managerHere: cctv.managerHere };
  }

  // -------------------------------------------------- Q14: cubicle partitions

  /**
   * Q14: the cells the layout gives to cubicle partitions, straight from the
   * floor meta (`partitions` in the layout file). Data, not code: the level
   * designer names the cells, and the rule below decides whether each one is
   * allowed to stand.
   * @returns {Array<{cx:number,cz:number}>}
   */
  partitionCandidates() {
    return this.entry?.partitions ?? [];
  }

  /**
   * Q14: which of the layout's partition cells may actually stand.
   *
   * A screen blocks its cell the way a solid prop does (the prop collision
   * rule), so a candidate is refused when it is:
   *   - a wall cell, or off the map;
   *   - a reserved cell — the lift, the task object, a hiding spot, a lamp, the
   *     spawn, a patrol waypoint or a doorway (World.reservedCells);
   *   - on the Manager's patrol corridor, or on a leg of a shortened loop the
   *     escalation builds once a task is filed (patrolClearance) — he walks the
   *     legs straight and has no pathfinding, so a screen in a leg stops him
   *     mid-leg;
   *   - a fixture cell (the reception desk), or already blocked by a prop;
   *   - a cell that breaks reachability: the lift, the task, the spawn and every
   *     hiding spot must still be reachable from the spawn with the screens in
   *     the blocked set.
   *
   * Cells are tested in the order the layout lists them, and each accepted cell
   * counts against the ones after it, so the rule is decided on the floor the
   * player will actually walk.
   * @returns {Array<{cx:number,cz:number}>} the cells that stand
   */
  placePartitions() {
    const reserved = this.reservedCells();
    const corridor = this.patrolClearance();
    const fixtures = this.fixtureCells();
    const spawn = this.spawnCell();
    const needed = [this.features.lift, this.features.task, spawn, ...(this.features.hides ?? [])]
      .filter(Boolean);
    const trial = new Set(this.blocked);
    const placed = [];
    for (const cell of this.partitionCandidates()) {
      const key = `${cell.cx},${cell.cz}`;
      if (gridAt(this.grid, cell.cx, cell.cz) === '#') continue;
      if (reserved.has(key) || corridor.has(key) || fixtures.has(key) || trial.has(key)) continue;
      trial.add(key);
      const reach = reachableCells(this.grid, spawn, trial);
      const sound = needed.every((at) => reach.has(`${at.cx},${at.cz}`));
      if (!sound) {
        trial.delete(key);
        continue;
      }
      placed.push({ cx: cell.cx, cz: cell.cz });
    }
    return placed;
  }

  /**
   * Q14: the cubicle partitions of this floor — one InstancedMesh for the whole
   * floor, one instance per screen, one draw call whatever the count.
   *
   * The screen is a fabric panel about a metre tall standing on the edge of its
   * cell, turned to face the Manager's route the way an open-plan prop does
   * (rotationTowardRoute), so the panel stands between the route and the cell
   * behind it: that is the side the player ducks into.
   *
   * The mesh is flagged `userData.shell` for the same reason the ceiling domes
   * are: it is a layout feature, not a prop type, so the dressing's per-type
   * accounting (one mesh and one shadow per type) does not count it.
   *
   * Every placed cell goes into `blocked`, so the player cannot walk through a
   * screen — and, since Q14, the Manager cannot see through one either: his
   * sight rule (Manager.sightBlockers) takes the partition cells of this floor
   * and keeps the ones standing in this set.
   * @returns {object|null} the floor's partition mesh, or null when there are none
   */
  buildPartitions() {
    const cfg = CONFIG.cubicles;
    this.partitions = [];
    if (!cfg?.enabled) return null;
    const cells = this.placePartitions();
    if (!cells.length) return null;
    this.partitions = cells;
    for (const cell of cells) this.blocked.add(`${cell.cx},${cell.cz}`);

    const mesh = new THREE.InstancedMesh(
      partitionScreenGeometry(cfg, this.cell),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: cfg.roughness,
        metalness: cfg.metalness,
      }),
      cells.length,
    );
    mesh.userData.shell = true;
    mesh.name = 'cubicle-partitions';

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    cells.forEach((cell, i) => {
      const at = this.center(cell);
      q.setFromAxisAngle(up, this.rotationTowardRoute(cell.cx, cell.cz));
      m.compose(p.set(at.x, 0, at.z), q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere?.();
    this.group.add(mesh);
    this.partitionsMesh = mesh;
    return mesh;
  }

  // ---------------------------------------------- Q17: the building's paperwork

  /**
   * Q17: the wall faces the noticeboard and the badge reader may hang on —
   * every wall face of the grid that is not a doorway, not a face the wall
   * clock has already taken, and not a face whose cell is dressed (nothing
   * stands in front of the paperwork to hide it), nearest the lift first so
   * both read as part of the lift lobby.
   *
   * A face is one side of a floor cell that meets a wall (World.faces), and it
   * is keyed by its cell, as the dressing's own wall anchor keys it: the clock
   * takes the nearest two, and this takes the next two.
   * @returns {Array<{cx:number,cz:number,dx:number,dz:number}>}
   */
  freeWallFaces() {
    const doors = new Set(this.doors().map(({ cx, cz }) => `${cx},${cz}`));
    const taken = new Set();
    for (const p of this.propPlacements) {
      if (p.type === 'wallClock') taken.add(`${p.cx},${p.cz}`);
    }
    // A face is no good either if the cell in front of it is dressed: a
    // whiteboard, a bookshelf or a coat stand against that wall hides what is
    // hung on it, and a desk's clutter sits at the height a board is hung at.
    // The floor's own fixtures and its cubicle screens count the same way.
    const furnished = new Set(this.fixtureCells());
    for (const cell of this.partitionCandidates()) furnished.add(`${cell.cx},${cell.cz}`);
    for (const p of this.propPlacements) {
      if (p.trim) continue;
      if (p.y > 0 && !p.host) continue; // a ceiling piece hangs above, not in front
      furnished.add(`${p.cx},${p.cz}`);
    }
    const pool = this.faces().filter((face) => !doors.has(`${face.cx},${face.cz}`)
      && !taken.has(`${face.cx},${face.cz}`)
      && !furnished.has(`${face.cx},${face.cz}`)
      && !this.paperworkFaces.has(`${face.cx},${face.cz}`));
    const lift = this.features.lift;
    if (!lift) return pool;
    return pool
      .map((face, i) => ({ face, i, d: Math.hypot(face.cx - lift.cx, face.cz - lift.cz) }))
      .sort((a, b) => a.d - b.d || a.i - b.i)
      .map(({ face }) => face);
  }

  /**
   * Where a wall-mounted prop hangs on a face: pushed out to the wall by half a
   * cell less half its own depth, turned to look into the room. The same rule
   * the dressing's wall anchor uses (placeProps -> putOnWall).
   * @param {{cx:number,cz:number,dx:number,dz:number}} face
   * @param {number} depth the prop's own depth, in metres
   * @param {number} y the height of its centre above the slab
   */
  hangOnWall(face, depth, y) {
    const off = this.cell / 2 - depth / 2;
    const at = this.center(face);
    return {
      cx: face.cx,
      cz: face.cz,
      x: at.x + face.dx * off,
      y,
      z: at.z + face.dz * off,
      rotation: this.rotationFromWall(face),
    };
  }

  /**
   * Q17: the messages on the desk monitors.
   *
   * Every monitor the dressing stood on a desk (the `monitor` prop type, which
   * placeProps anchors onDesk) gets a message from the string table, cycling
   * through MONITOR_STRING_KEYS in atlas order. The messages are all drawn on
   * ONE canvas — one panel each, side by side — and every monitor is one
   * instance of ONE InstancedMesh whose `aPanel` instanced attribute picks its
   * panel, so a floor of six screens showing four different messages is one
   * draw call, not six.
   *
   * The mesh is flagged `userData.shell`, as the domes and the partitions are:
   * it is not a prop type, so the dressing's per-type accounting (one mesh and
   * one shadow per type) does not count it.
   *
   * The screen list is built whether or not a canvas exists, so the node tests
   * can read which monitor carries which key; the mesh is only built where
   * there is a DOM to draw the atlas on.
   * @returns {Array<object>} the screen list
   */
  buildMonitorScreens() {
    const cfg = CONFIG.paperwork;
    this.monitorScreens = [];
    this.monitorScreenMesh = null;
    if (!cfg?.enabled) return this.monitorScreens;

    const keys = MONITOR_STRING_KEYS;
    const monitors = this.propPlacements.filter((p) => p.type === 'monitor');
    if (!monitors.length || !keys.length) return this.monitorScreens;

    const screen = cfg.screen;
    this.monitorScreens = monitors.map((monitor, i) => {
      const key = keys[i % keys.length];
      // The quad sits on the monitor's own screen face: a little way out along
      // the monitor's +Z, and up its own body. The monitor's rotation is a
      // quarter turn, so the local +Z is (sin, cos) in world space.
      const sin = Math.sin(monitor.rotation);
      const cos = Math.cos(monitor.rotation);
      return {
        cx: monitor.cx,
        cz: monitor.cz,
        x: monitor.x + screen.offset * sin,
        y: monitor.y + screen.bodyHeight,
        z: monitor.z + screen.offset * cos,
        rotation: monitor.rotation,
        panel: i % keys.length,
        key,
        text: STRINGS[key] ?? '',
      };
    });

    const texture = monitorAtlasTexture(keys.map((key) => STRINGS[key] ?? ''));
    if (!texture) return this.monitorScreens;

    const geometry = monitorScreenGeometry(screen);
    const offsets = new Float32Array(this.monitorScreens.length);
    this.monitorScreens.forEach((entry, i) => {
      offsets[i] = panelUOffset(entry.panel, keys.length);
    });
    geometry.setAttribute('aPanel', new THREE.InstancedBufferAttribute(offsets, 1));

    const material = new THREE.MeshBasicMaterial({
      map: texture,
      color: screen.tint,
      toneMapped: false,
    });
    // The atlas: the panel's u offset comes from the instance, so the one mesh
    // samples a different panel per monitor without a second material.
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aPanel;')
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = vec2( vMapUv.x * ${(1 / keys.length).toFixed(6)} + aPanel, vMapUv.y );\n#endif`,
        );
    };
    material.customProgramCacheKey = () => `monitor-screens-${keys.length}`;

    const mesh = new THREE.InstancedMesh(geometry, material, this.monitorScreens.length);
    mesh.userData.shell = true;
    mesh.name = 'monitor-screens';
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    this.monitorScreens.forEach((entry, i) => {
      q.setFromAxisAngle(up, entry.rotation);
      m.compose(p.set(entry.x, entry.y, entry.z), q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere?.();
    this.group.add(mesh);
    this.monitorScreenMesh = mesh;
    return this.monitorScreens;
  }

  /**
   * Q17: the badge reader beside the lift door.
   *
   * A small plate hung on the free wall face nearest the lift, at hand height,
   * with the beep rule's own state beside it. It blocks nothing, lights
   * nothing, and is in no interact list and no noise field: Game reads
   * `updateBadgeReader()` once a frame and plays one positional beep when the
   * Manager walks into the radius.
   * @returns {object|null} the reader, or null when there is no lift to hang it by
   */
  buildBadgeReader() {
    const cfg = CONFIG.paperwork;
    this.badgeReader = null;
    if (!cfg?.enabled) return null;
    const face = this.freeWallFaces()[0];
    if (!face) return null;
    const at = this.hangOnWall(face, cfg.badge.depth, cfg.badge.hangHeight);
    this.paperworkFaces.add(`${face.cx},${face.cz}`);

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.7,
      metalness: 0.2,
    });
    const mesh = new THREE.Mesh(badgeReaderGeometry(cfg.badge), material);
    mesh.userData.shell = true;
    mesh.name = 'badge-reader';
    mesh.position.set(at.x, at.y, at.z);
    mesh.rotation.y = at.rotation;
    this.group.add(mesh);

    // R3: the pilot light. One more tiny box, one more material, one more draw
    // call — its own mesh so the beep can light it on its own (a box merged
    // into the plate could not be lit without lighting the plate). It hangs off
    // the plate's mesh at the origin: the geometry is already at its place on
    // the plate, so it inherits the plate's position and turn.
    const ledMaterial = new THREE.MeshStandardMaterial({
      color: cfg.badge.ledColor,
      emissive: new THREE.Color(cfg.badge.ledColor),
      emissiveIntensity: BADGE_LED_DEFAULTS.dimIntensity,
      roughness: 0.5,
      metalness: 0,
    });
    const led = new THREE.Mesh(badgeReaderLedGeometry(cfg.badge), ledMaterial);
    led.userData.shell = true;
    led.name = 'badge-reader-led';
    mesh.add(led);

    this.badgeReader = {
      ...at,
      face,
      mesh,
      led,
      ledMaterial,
      ledState: createBadgeLedState(),
      radius: cfg.badge.radius,
      cooldownSeconds: cfg.badge.cooldownSeconds,
      state: createBadgeReaderState(),
    };
    return this.badgeReader;
  }

  /**
   * Q17: the noticeboard of the building's rules.
   *
   * Hung on the next free wall face near the lift (the reader takes the nearest
   * one). One box, one material, one draw call: the frame and the sheet of
   * rules are both in the canvas texture the board is dressed with, drawn from
   * the string table (src/vfx/paperwork.js). Where there is no DOM there is no
   * canvas and no mesh, but the board's lines are still recorded, so a test can
   * read them.
   * @returns {object|null} the board, or null when the floor has no free wall face
   */
  buildNoticeboard() {
    const cfg = CONFIG.paperwork;
    this.noticeboard = null;
    if (!cfg?.enabled) return null;
    const face = this.freeWallFaces()[0];
    if (!face) return null;
    const at = this.hangOnWall(face, cfg.board.depth, cfg.board.hangHeight);
    this.paperworkFaces.add(`${face.cx},${face.cz}`);

    const lines = {
      heading: STRINGS[NOTICEBOARD_HEADING_KEY] ?? '',
      rules: NOTICEBOARD_RULE_KEYS.map((key) => STRINGS[key] ?? ''),
      footer: STRINGS[NOTICEBOARD_FOOTER_KEY] ?? '',
    };

    const texture = noticeboardTexture(lines);
    let mesh = null;
    if (texture) {
      mesh = new THREE.Mesh(
        noticeboardGeometry(cfg.board),
        new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 }),
      );
      mesh.userData.shell = true;
      mesh.name = 'noticeboard';
      mesh.position.set(at.x, at.y, at.z);
      mesh.rotation.y = at.rotation;
      this.group.add(mesh);
    }

    this.noticeboard = {
      ...at,
      face,
      mesh,
      heading: lines.heading,
      rules: lines.rules,
      footer: lines.footer,
      keys: [NOTICEBOARD_HEADING_KEY, ...NOTICEBOARD_RULE_KEYS, NOTICEBOARD_FOOTER_KEY],
    };
    return this.noticeboard;
  }

  /**
   * Q17: one frame of the badge reader. The Manager walks past the lift and the
   * reader reads a badge: one positional beep at the reader's own position, on
   * the frame he walks into the radius and not again until he has left it and
   * the cooldown has run out (src/world/BadgeReader.js).
   *
   * The position handed back is the reader's own, so the sound is positional:
   * it pans and rolls off from where the reader hangs on the wall.
   *
   * R3: the same frame drives the pilot light (src/world/BadgeReader.js,
   * stepBadgeLed). The beep is the only thing that lights it: full for 0.12 s,
   * then a fade back to dim over 0.22 s, then dark again until the next beep.
   * It is a material's emissiveIntensity and nothing else — no light, no
   * change to the beep rule or the cooldown.
   *
   * @param {{x:number,z:number}|null} managerPosition the Manager's feet, or null off this floor
   * @param {number} [dt] seconds since the last frame
   * @returns {{beeped:boolean, position:{x:number,z:number}, distance:number,
   *            ledGlow:number}|null}
   */
  updateBadgeReader(managerPosition, dt = 0) {
    const reader = this.badgeReader;
    if (!reader) return null;
    const distance = managerPosition
      ? Math.hypot(managerPosition.x - reader.x, managerPosition.z - reader.z)
      : Infinity;
    const beeped = stepBadgeReader(reader.state, distance, dt, reader);

    // R3: the pilot light blinks on the beep. The material write is guarded so
    // a frame that does not change the light writes nothing.
    const ledGlow = stepBadgeLed(reader.ledState, beeped, dt);
    const intensity = badgeLedIntensity(ledGlow);
    if (reader.ledMaterial && reader.ledMaterial.emissiveIntensity !== intensity) {
      reader.ledMaterial.emissiveIntensity = intensity;
    }

    return { beeped, position: { x: reader.x, z: reader.z }, distance, ledGlow };
  }

  /**
   * The cells the shell itself stands on: a fixture from the layout meta that
   * takes its cell the way a solid prop does. The set dressing never lands on
   * one, the player cannot walk through it, and it is not a reserved cell —
   * reservedCells() is what the floor *needs*, and this is what the floor
   * already carries.
   * @returns {Set<string>} "cx,cz" keys
   */
  fixtureCells() {
    const set = new Set();
    for (const fixture of this.fixtures ?? []) {
      if (fixture.solid === false) continue;
      set.add(`${fixture.cx},${fixture.cz}`);
    }
    return set;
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
    for (const door of this.doors()) add(door);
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

  /**
   * Q14: every cell the Manager can be made to walk — the full patrol loop's
   * corridor, and the corridor of every shortened loop escalation builds once
   * tasks are filed.
   *
   * A filed task takes a waypoint off the loop (routeLength), so the loop
   * closes on a NEW leg, and on floors 2, 4 and 5 that closing leg is a
   * diagonal across the open plan that the full loop never walks. A cubicle
   * screen on one of those cells would stop him mid-leg exactly as one on the
   * corridor would, so the partition rule clears this set, not just the loop.
   * @returns {Set<string>} "cx,cz" keys
   */
  patrolClearance() {
    const set = this.patrolCorridor();
    const route = this.entry?.patrol ?? [];
    if (!route.length) return set;
    const { routeWaypointsMin, routeWaypointsPerTask } = CONFIG.manager;
    for (let filed = 1; filed <= route.length; filed++) {
      const keep = Math.max(routeWaypointsMin, route.length - filed * routeWaypointsPerTask);
      const leg = route.slice(0, keep);
      if (leg.length < 2) continue;
      for (let i = 0; i < leg.length; i++) {
        const a = leg[i];
        const b = leg[(i + 1) % leg.length];
        const steps = Math.max(1, Math.ceil(Math.hypot(b.cx - a.cx, b.cz - a.cz) * 8));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          set.add(`${Math.round(a.cx + (b.cx - a.cx) * t)},${Math.round(a.cz + (b.cz - a.cz) * t)}`);
        }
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
    // Night 2 (Q8): the first night's plans are keyed by name in DRESSING; a
    // second-night floor carries its own plan in its layout meta instead, so
    // the DRESSING table — the first night's look — stays as it is.
    const plan = this.features.dressing ?? DRESSING[this.entry?.name] ?? this.entry?.dressing ?? [];
    const cells = floorCells(this.grid);
    const faces = this.faces();
    const doors = this.doors();
    const doorwayKeys = new Set(doors.map(({ cx, cz }) => `${cx},${cz}`));
    const used = this.reservedCells();
    // A fixture the shell stands on its cell takes it the way a solid prop
    // does: the dressing leaves it alone (see fixtureCells()).
    for (const key of this.fixtureCells()) used.add(key);
    // Q14: nor does it stand on a cell the layout has given to a cubicle
    // partition. The partition is a screen of the open plan, not a dressing
    // prop, so the cell is spoken for before the dressing plan is read.
    for (const cell of this.partitionCandidates()) used.add(`${cell.cx},${cell.cz}`);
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

      // The lift's inner leaves sit in the opening of the steel surround
      // World.buildLift() stands on the lift cell, so the call panel beside
      // them stays clear and the lit recess shows through the seam. The exit
      // sign hangs over the same opening at the height the kit names: the lift
      // is the way out of the floor.
      if (row.anchor === 'liftDoor') {
        const lift = this.features.lift;
        if (!lift) continue;
        const at = this.center(lift);
        // Recessed inside the surround: the surround's front face is
        // liftFrameDepth in from the cell's north edge, and the leaves sit a
        // hair behind it.
        const doorZ = at.z - cell / 2 + CONFIG.shell.liftFrameDepth - 0.01;
        // The exit sign hangs in front of the surround's head panel, not in it.
        const signZ = at.z - cell / 2 + CONFIG.shell.liftFrameDepth + 0.05;
        placements.push({
          type: row.type,
          cx: lift.cx,
          cz: lift.cz,
          x: at.x,
          y: PROPS[row.type].hangHeight ?? 0,
          z: row.type === 'exitSign' ? signZ : doorZ,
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
    const keep = new Set([...this.reservedCells(), ...this.fixtureCells(), ...this.patrolCorridor()]);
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
    // A fixture the shell stands in the room blocks its cell too, so the player
    // walks round the reception desk rather than through it.
    for (const key of this.fixtureCells()) this.blocked.add(key);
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
    this.shellParts = [];
    this.shellMeshes = [];
    this.fixtures = [];
    this.indicator = null;
    this.floorIndicator = null;
    this.indicatorTexture?.dispose?.();
    this.indicatorTexture = null;
    this.ceilingGrid = null;
    this.dado = null;
    this.cctv = null;
    this.monitorScreens = [];
    this.monitorScreenMesh = null;
    this.noticeboard = null;
    this.badgeReader = null;
    this.paperworkFaces = new Set();
  }

  patrolPoints(points) {
    return points.map(({ cx, cz }) => new THREE.Vector3((cx + 0.5) * this.cell, 0, (cz + 0.5) * this.cell));
  }
}
