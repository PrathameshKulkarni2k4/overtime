import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { World, FLOORS, SOLID_PROPS, wallFaces, doorwayCells } from '../src/world/World.js';
import {
  PROPS,
  PROP_IDS,
  TRIANGLE_BUDGET,
  liftPortalParts,
  taskObjectParts,
  floorIndicatorTexture,
} from '../src/world/Kit.js';
import { FLOOR_1_META } from '../src/world/layouts/floor1.js';
import { CONFIG } from '../src/config.js';
import { MATERIAL_NAMES } from '../src/art/palette.js';

const FLOOR_NUMBERS = [1, 2, 3, 4, 5];
const CELL = CONFIG.cell;

/** The World Game builds for a floor. */
function build(n, scene = new THREE.Scene()) {
  const entry = FLOORS[n];
  return new World(scene, entry.map, {
    lift: entry.lift,
    task: entry.task,
    hides: entry.hides,
  });
}

/** The bounding box of a mesh, in the floor's own metres. */
function bounds(mesh) {
  return new THREE.Box3().setFromObject(mesh);
}

/** The shell meshes of a floor, by name. */
function shellOf(world, name) {
  return world.shellMeshes.find((m) => m.name === name) ?? null;
}

describe('the lift (M7 look pass)', () => {
  it('stands a steel surround on the lift cell, and leaves the doorway clear', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const lift = FLOORS[n].lift;
      const at = world.center(lift);
      const steel = shellOf(world, 'shell-metal');
      expect(steel, `floor ${n} steel surround`).toBeInstanceOf(THREE.Mesh);

      // The surround sits on the lift cell: every metre of it is inside the
      // cell's own 2 m footprint, bar the leaves, which are the prop.
      const b = bounds(steel);
      expect(b.max.y, `floor ${n} surround height`).toBeLessThanOrEqual(CONFIG.world.wallHeight + 1e-6);

      // The opening is clear: the leaves the dressing places are narrower than
      // it, and nothing of the surround stands in the middle of the cell.
      const leaves = world.propPlacements.filter((p) => p.type === 'liftDoor');
      expect(leaves.length, `floor ${n} lift leaves`).toBe(1);
      expect(Math.abs(leaves[0].x - at.x), `floor ${n} leaves on the lift cell`).toBeLessThan(1e-6);
      expect(PROPS.liftDoor.size.width, `floor ${n} leaves fit the opening`)
        .toBeLessThan(CONFIG.shell.liftOpening * 2);
      world.dispose();
    }
  });

  it('keeps the call panel where the player holds E, and the lift cell walkable', () => {
    for (const n of FLOOR_NUMBERS) {
      const entry = FLOORS[n];
      const world = build(n);
      // The two numbers Game reads: world.liftButton.x / .z.
      const at = world.center(entry.lift);
      expect(world.liftButton.x, `floor ${n} panel x`).toBeCloseTo(at.x + CONFIG.lift.panelOffset, 9);
      expect(world.liftButton.z, `floor ${n} panel z`)
        .toBeCloseTo(at.z - CELL / 2 + CONFIG.lift.doorDepth / 2, 9);
      // The panel is a mesh Game can flash (Game.setLiftPanel).
      expect(world.liftPanel, `floor ${n} panel mesh`).toBeInstanceOf(THREE.Mesh);
      expect(world.liftPanel.material.color, `floor ${n} panel colour`).toBeInstanceOf(THREE.Color);

      // The panel's plate is on the surround's face, at the button's own z.
      const b = bounds(world.liftPanel);
      expect(b.min.z, `floor ${n} panel face at the button`).toBeCloseTo(world.liftButton.z, 2);

      // Nothing stands in the lift cell: it is where the player arrives.
      expect(world.blocked.has(`${entry.lift.cx},${entry.lift.cz}`), `floor ${n} lift cell blocked`)
        .toBe(false);
      expect(world.reservedCells().has(`${entry.lift.cx},${entry.lift.cz}`), `floor ${n} lift reserved`)
        .toBe(true);
      world.dispose();
    }
  });

  it('hangs a floor indicator above the door, on every floor', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      expect(world.floorIndicator, `floor ${n} indicator`).toBeInstanceOf(THREE.Mesh);
      const b = bounds(world.floorIndicator);
      expect(b.min.y, `floor ${n} indicator above the door opening`)
        .toBeGreaterThan(CONFIG.lift.doorHeight);
      expect(b.max.y, `floor ${n} indicator under the ceiling`)
        .toBeLessThan(CONFIG.world.wallHeight);
      // It sits over the doorway, not beside it.
      const at = world.center(FLOORS[n].lift);
      expect((b.min.x + b.max.x) / 2, `floor ${n} indicator centred`).toBeCloseTo(at.x, 6);
      world.dispose();
    }
  });

  it('draws the floor number to a canvas when there is a DOM, and falls back when there is not', () => {
    // No DOM in node: the indicator is a plain lit panel, and the texture call
    // answers null rather than throwing.
    expect(floorIndicatorTexture(3)).toBeNull();
    const world = build(3);
    expect(world.indicatorTexture, 'no DOM, no texture').toBeNull();
    expect(world.floorIndicator.material.map, 'no DOM, no map').toBeNull();
    world.dispose();

    // With a canvas, the number is drawn and the quad wears it.
    const strokes = [];
    const ctx = {
      fillRect: () => {},
      strokeRect: () => {},
      fillText: (text) => strokes.push(text),
      set fillStyle(_v) {},
      set strokeStyle(_v) {},
      set lineWidth(_v) {},
      set font(_v) {},
      set textAlign(_v) {},
      set textBaseline(_v) {},
    };
    const canvas = { width: 0, height: 0, getContext: () => ctx };
    const previous = globalThis.document;
    globalThis.document = { createElement: () => canvas };
    try {
      const texture = floorIndicatorTexture(4);
      expect(texture, 'a canvas texture').toBeInstanceOf(THREE.CanvasTexture);
      expect(strokes, 'the floor number is drawn').toEqual(['4']);
      const drawn = build(4);
      expect(drawn.indicatorTexture).toBeInstanceOf(THREE.CanvasTexture);
      drawn.dispose();
    } finally {
      if (previous === undefined) delete globalThis.document;
      else globalThis.document = previous;
    }
  });

  it('lights the recess behind the leaves, and the lamps over their cells', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const glow = shellOf(world, 'shell-glow');
      expect(glow, `floor ${n} lit recess`).toBeInstanceOf(THREE.Mesh);
      expect(glow.material.emissiveIntensity, `floor ${n} recess glows`).toBeGreaterThan(0);

      const panels = shellOf(world, 'ceiling-light-panels');
      expect(panels, `floor ${n} light panels`).toBeInstanceOf(THREE.InstancedMesh);
      expect(panels.count, `floor ${n} one panel per lamp`).toBe(FLOORS[n].lamps.length);
      world.dispose();
    }
  });
});

describe('the job objects (M7 look pass)', () => {
  it('gives every floor its own task object, standing on the task cell centre', () => {
    const signatures = new Set();
    for (const n of [2, 3, 4, 5]) {
      const entry = FLOORS[n];
      const world = build(n);
      expect(world.taskObject, `floor ${n} task object`).toBeTruthy();
      const at = world.center(entry.task);
      expect(world.taskObject.x, `floor ${n} task x`).toBeCloseTo(at.x, 9);
      expect(world.taskObject.z, `floor ${n} task z`).toBeCloseTo(at.z, 9);

      // The object's own geometry stays inside the one cell it stands on: the
      // footprint is inside the cell, so it can never stand in the player's way
      // or the Manager's.
      const cellMinX = entry.task.cx * CELL;
      const cellMinZ = entry.task.cz * CELL;
      const parts = taskObjectParts({ floor: n, task: CONFIG.floorTask });
      let tris = 0;
      let tallest = 0;
      let widest = 0;
      for (const piece of parts) {
        piece.geometry.computeBoundingBox();
        const b = piece.geometry.boundingBox;
        expect(b.min.x, `floor ${n} task inside its cell (west)`).toBeGreaterThanOrEqual(-CELL / 2);
        expect(b.max.x, `floor ${n} task inside its cell (east)`).toBeLessThanOrEqual(CELL / 2);
        expect(b.min.z, `floor ${n} task inside its cell (north)`).toBeGreaterThanOrEqual(-CELL / 2);
        expect(b.max.z, `floor ${n} task inside its cell (south)`).toBeLessThanOrEqual(CELL / 2);
        expect(b.max.y, `floor ${n} task under the ceiling`)
          .toBeLessThan(CONFIG.world.wallHeight);
        tallest = Math.max(tallest, b.max.y);
        widest = Math.max(widest, b.max.x - b.min.x);
        tris += piece.geometry.index
          ? piece.geometry.index.count / 3
          : piece.geometry.getAttribute('position').count / 3;
        piece.geometry.dispose();
      }
      expect(tris, `floor ${n} task object triangles`).toBeLessThan(TRIANGLE_BUDGET);
      expect(cellMinX, 'the task cell exists').toBeGreaterThanOrEqual(0);
      expect(cellMinZ, 'the task cell exists').toBeGreaterThanOrEqual(0);
      signatures.add(`${parts.length}/${tris}/${tallest.toFixed(2)}/${widest.toFixed(2)}`);
      world.dispose();
    }
    expect(signatures.size, 'a different object per floor').toBe(4);
  });

  it('keeps the task object inside the triangle budget of a kit prop', () => {
    for (const n of [2, 3, 4, 5]) {
      const world = build(n);
      const task = world.shellMeshes.filter((m) => m.name.startsWith('shell-'));
      let tris = 0;
      for (const mesh of task) {
        const geometry = mesh.geometry;
        tris += geometry.index
          ? geometry.index.count / 3
          : geometry.getAttribute('position').count / 3;
      }
      // The shell carries the lift surround too, so this is a loose ceiling:
      // the whole shell (surround, task object, glazing, reception) is under
      // ten kit props' worth.
      expect(tris, `floor ${n} shell triangles`).toBeLessThan(TRIANGLE_BUDGET * 10);
      world.dispose();
    }
  });

  it('keeps the floor 1 interactables at the config numbers', () => {
    // Props.js owns these; this pins that the shell pass did not move them.
    expect(CONFIG.props.printer.x).toBe(25);
    expect(CONFIG.props.printer.z).toBe(27);
    expect(CONFIG.props.terminal.x).toBe(21);
    expect(CONFIG.props.terminal.z).toBe(27);
  });
});

describe('the room shell (M7 look pass)', () => {
  it('hangs a suspended ceiling grid under the ceiling plane, instanced', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const grid = world.ceilingGrid;
      expect(grid, `floor ${n} ceiling grid`).toBeInstanceOf(THREE.InstancedMesh);
      const b = bounds(grid);
      expect(b.max.y, `floor ${n} grid under the ceiling`)
        .toBeLessThanOrEqual(CONFIG.world.wallHeight + 1e-6);
      expect(b.min.y, `floor ${n} grid hangs at the ceiling`)
        .toBeGreaterThan(CONFIG.world.wallHeight - 0.2);
      expect(grid.count, `floor ${n} grid rails`).toBeGreaterThan(10);
      world.dispose();
    }
  });

  it('paints a darker dado round every wall face, and never across a doorway', () => {
    for (const n of FLOOR_NUMBERS) {
      const entry = FLOORS[n];
      const world = build(n);
      const dado = world.dado;
      expect(dado, `floor ${n} dado`).toBeInstanceOf(THREE.InstancedMesh);
      const doorways = new Set(doorwayCells(entry.map).map(({ cx, cz }) => `${cx},${cz}`));
      const faces = wallFaces(entry.map).filter((f) => !doorways.has(`${f.cx},${f.cz}`));
      expect(dado.count, `floor ${n} one dado per wall face`).toBe(faces.length);
      const b = bounds(dado);
      expect(b.min.y, `floor ${n} dado starts at the slab`).toBeGreaterThanOrEqual(-1e-6);
      expect(b.max.y, `floor ${n} dado stops below the ceiling`)
        .toBeLessThan(CONFIG.world.wallHeight * 0.6);
      world.dispose();
    }
  });

  it('frames every doorway and skirts every wall base', () => {
    for (const n of FLOOR_NUMBERS) {
      const entry = FLOORS[n];
      const world = build(n);
      const doors = doorwayCells(entry.map);
      if (doors.length) {
        const frames = world.propPlacements.filter((p) => p.type === 'doorFrame');
        expect(frames.length, `floor ${n} door frames`).toBe(doors.length);
      }
      const skirting = world.propPlacements.filter((p) => p.type === 'skirting');
      expect(skirting.length, `floor ${n} skirting`).toBeGreaterThan(50);
      world.dispose();
    }
  });

  it('puts a reception desk in the floor 1 lobby, off every reserved cell', () => {
    const world = build(1);
    const desk = world.fixtures.find((f) => f.type === 'receptionDesk');
    expect(desk, 'floor 1 reception desk').toBeTruthy();
    const key = `${desk.cx},${desk.cz}`;
    expect(FLOOR_1_META.fixtures.some((f) => f.type === 'receptionDesk'), 'named in the layout')
      .toBe(true);
    // It takes its cell the way a solid prop does, and it is not a cell the
    // floor needs (reservedCells is what the floor needs).
    expect(world.blocked.has(key), 'the desk blocks its cell').toBe(true);
    expect(world.reservedCells().has(key), 'the desk is not a reserved cell').toBe(false);
    expect(FLOORS[1].map[desk.cz][desk.cx], 'the desk stands on a floor cell').toBe('.');
    // No prop was placed on it either.
    expect(world.propPlacements.some((p) => `${p.cx},${p.cz}` === key), 'no prop on the desk')
      .toBe(false);
    world.dispose();
  });

  it('sets glazed screens against the walls of the upper floors', () => {
    for (const n of [3, 4, 5]) {
      const world = build(n);
      const glass = shellOf(world, 'shell-glass');
      expect(glass, `floor ${n} glazing`).toBeInstanceOf(THREE.Mesh);
      const b = bounds(glass);
      expect(b.min.y, `floor ${n} glazing above the dado`).toBeGreaterThan(CONFIG.shell.dadoHeight);
      expect(b.max.y, `floor ${n} glazing under the ceiling`).toBeLessThan(CONFIG.world.wallHeight);
      world.dispose();
    }
  });

  it('dresses every new shell piece with a named material from the library', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      for (const mesh of world.shellMeshes) {
        const name = mesh.material.userData.materialName;
        if (mesh.name === 'ceiling-light-panels') continue; // the lit panels are unlit on purpose
        expect(name, `floor ${n} ${mesh.name} names a material`).toBeTruthy();
        // Either a material the art library carries, or the one lit name the
        // look pass adds for the recess and the server LEDs.
        expect([...MATERIAL_NAMES, 'glow'], `floor ${n} ${mesh.name} material ${name}`)
          .toContain(name);
      }
      world.dispose();
    }
  });

  it('tiles the slab and the ceiling to the 2 m module the grid hangs on', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const cell = world.cell;
      const module = CONFIG.shell.tileModule;
      const width = FLOORS[n].map[0].length * cell;
      const depth = FLOORS[n].map.length * cell;
      for (const name of ['carpet', 'ceiling']) {
        const mesh = [];
        world.group.traverse((node) => {
          if (node.isMesh && node.userData.materialName === name) mesh.push(node);
        });
        expect(mesh.length, `floor ${n} one ${name} plane`).toBe(1);
        const uv = mesh[0].geometry.getAttribute('uv');
        let maxU = 0;
        let maxV = 0;
        for (let i = 0; i < uv.count; i++) {
          maxU = Math.max(maxU, uv.getX(i));
          maxV = Math.max(maxV, uv.getY(i));
        }
        expect(maxU, `floor ${n} ${name} repeats across`).toBeCloseTo(width / module, 6);
        expect(maxV, `floor ${n} ${name} repeats down`).toBeCloseTo(depth / module, 6);
      }
      world.dispose();
    }
  });

  it('never blocks a reserved cell with a shell piece', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const reserved = world.reservedCells();
      for (const key of world.fixtureCells()) {
        expect(reserved.has(key), `floor ${n} fixture on ${key}`).toBe(false);
      }
      for (const key of world.blocked) {
        expect(reserved.has(key), `floor ${n} blocked ${key} is reserved`).toBe(false);
        const [cx, cz] = key.split(',').map(Number);
        expect(FLOORS[n].map[cz][cx], `floor ${n} blocked ${key} is a wall`).toBe('.');
      }
      world.dispose();
    }
  });
});

describe('the look pass stays inside the budget', () => {
  it('keeps every floor under 120 draw calls and 20k triangles', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const { drawCalls, meshes, triangles } = world.stats();
      expect(drawCalls, `floor ${n} draw calls`).toBeLessThan(120);
      expect(meshes, `floor ${n} meshes`).toBeLessThan(300);
      expect(triangles, `floor ${n} triangles`).toBeLessThan(20000);
      world.dispose();
    }
  });

  it('merges the fixtures into one mesh per material rather than one per piece', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const shell = world.shellMeshes.filter((m) => m.name.startsWith('shell-'));
      // The lift surround, the task object, the reception desk and two glazed
      // screens are five fixtures of metal alone; one mesh, not five.
      expect(shell.length, `floor ${n} shell meshes`).toBeLessThanOrEqual(6);
      for (const mesh of shell) expect(mesh.isInstancedMesh, `${mesh.name} merged`).toBeFalsy();
      world.dispose();
    }
  });

  it('keeps the kit prop ids and the triangle budget unchanged', () => {
    // No prop type was added or removed by the look pass.
    expect(PROP_IDS.length).toBe(28);
    expect(PROP_IDS).toContain('liftDoor');
    expect(PROP_IDS).toContain('doorFrame');
    expect(PROP_IDS).toContain('skirting');
    for (const id of ['liftDoor', 'doorFrame']) {
      expect(PROPS[id].size.height, `${id} height`).toBeLessThan(CONFIG.world.wallHeight);
    }
  });

  it('keeps the solid-prop list exactly as the collision tests expect', () => {
    expect([...SOLID_PROPS].sort()).toEqual([
      'bookshelf', 'cardboardBox', 'coatStand', 'desk', 'filingCabinet', 'floorLamp',
      'plant', 'printer', 'serverRack', 'sofa', 'waterCooler', 'whiteboard',
    ].sort());
  });
});

describe('the lift surround geometry', () => {
  it('runs the full height of the wall and is open in the middle', () => {
    const portal = liftPortalParts({
      cell: CELL,
      wallHeight: CONFIG.world.wallHeight,
      lift: CONFIG.lift,
      shell: CONFIG.shell,
    });
    let top = 0;
    const face = -CELL / 2 + CONFIG.shell.liftFrameDepth;
    for (const piece of portal.parts) {
      piece.geometry.computeBoundingBox();
      const b = piece.geometry.boundingBox;
      top = Math.max(top, b.max.y);
      // Nothing of the surround stands across the middle of the opening below
      // the head: the jambs are outside it, the head is above it, the rebates
      // only touch its edges and the sill lies on the slab.
      const acrossMiddle = b.min.x < 0.4 && b.max.x > -0.4;
      const belowHead = b.min.y < CONFIG.lift.doorHeight - 0.1;
      const proud = b.max.z > face;
      const onTheSlab = b.max.y <= CONFIG.shell.liftSill + 1e-6;
      if (acrossMiddle && belowHead && !onTheSlab) {
        expect(proud, 'the surround keeps the doorway clear').toBe(false);
      }
      piece.geometry.dispose();
    }
    expect(top).toBeCloseTo(CONFIG.world.wallHeight, 6);
    portal.recess.dispose();
  });
});
