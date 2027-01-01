import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { World, FLOORS } from '../src/world/World.js';
import {
  PROP_KIT,
  PROP_IDS,
  PROPS,
  TRIANGLE_BUDGET,
  FURNITURE_IDS,
  DRESSING_IDS,
  buildProp,
  propTable,
} from '../src/world/Kit.js';

const FLOOR_NUMBERS = [1, 2, 3, 4, 5];

/** The character a map holds at a cell, or '#' off the map. */
function at(map, { cx, cz }) {
  return map[cz]?.[cx] ?? '#';
}

/** The triangle count of a geometry, read off the geometry itself. */
function trianglesOf(geometry) {
  return geometry.index ? geometry.index.count / 3 : geometry.getAttribute('position').count / 3;
}

describe('Prop kit: the table', () => {
  it('carries the fourteen furniture props of the brief, named as it lists them', () => {
    expect(FURNITURE_IDS).toHaveLength(14);
    expect(FURNITURE_IDS.map((id) => PROPS[id].name).sort()).toEqual([
      'bookshelf', 'ceiling lamp housing', 'desk', 'filing cabinet', 'lift door',
      'monitor', 'office chair', 'phone', 'plant', 'printer', 'server rack',
      'sofa', 'water cooler', 'whiteboard',
    ]);
  });

  it('carries the fourteen dressing props of M6 on top of them', () => {
    expect(DRESSING_IDS).toHaveLength(14);
    expect(DRESSING_IDS.map((id) => PROPS[id].name).sort()).toEqual([
      'bin', 'cable run', 'cardboard box', 'coat stand', 'door frame', 'exit sign',
      'fire extinguisher', 'floor lamp', 'keyboard', 'mug', 'paper stack',
      'skirting strip', 'sticky note', 'wall clock',
    ]);
    // The whole kit: no id twice, every id in the table.
    expect(PROP_KIT).toHaveLength(28);
    expect(PROP_IDS).toHaveLength(28);
    expect(new Set(PROP_IDS).size).toBe(28);
    expect(propTable()).toHaveLength(28);
  });

  it('gives the desk the brief\'s 1.2 x 0.7 x 0.75 m', () => {
    const desk = PROPS.desk.size;
    expect([desk.width, desk.depth, desk.height]).toEqual([1.2, 0.7, 0.75]);
  });

  it('keeps every prop under the 300-triangle budget, by its geometry count', () => {
    for (const prop of PROP_KIT) {
      const built = buildProp(prop.id);
      const triangles = trianglesOf(built.geometry);
      expect(triangles, `${prop.id} triangles`).toBeLessThan(TRIANGLE_BUDGET);
      expect(triangles, `${prop.id} triangles`).toBe(built.triangles);
      expect(built.triangles).toBeGreaterThan(0);
      built.geometry.dispose();
      built.material.dispose();
      built.shadowGeometry.dispose();
      built.shadowMaterial.dispose();
    }
    // The highest count in the table, quoted in the report.
    const table = propTable();
    expect(Math.max(...table.map((row) => row.triangles))).toBeLessThan(TRIANGLE_BUDGET);
  });

  it('builds every prop from boxes and cylinders, and nothing else', () => {
    for (const prop of PROP_KIT) {
      const parts = prop.build();
      expect(parts.length, `${prop.id} parts`).toBeGreaterThan(0);
      for (const part of parts) {
        expect(part.type, `${prop.id} part`).toMatch(/^(Box|Cylinder)Geometry$/);
        part.dispose();
      }
    }
  });

  it('builds every prop from more than one part, so no prop is a single box', () => {
    for (const prop of PROP_KIT) {
      const parts = prop.build();
      expect(parts.length, `${prop.id} parts`).toBeGreaterThan(1);
      for (const part of parts) part.dispose();
    }
  });

  it('gives every prop one material and a contact-shadow quad under it', () => {
    for (const prop of PROP_KIT) {
      const built = buildProp(prop.id);
      expect(built.material, `${prop.id} material`).toBeInstanceOf(THREE.MeshStandardMaterial);
      expect(built.shadowGeometry, `${prop.id} shadow`).toBeInstanceOf(THREE.PlaneGeometry);
      // The quad lies flat, a little wider than the prop it grounds.
      const box = new THREE.Box3().setFromBufferAttribute(built.shadowGeometry.getAttribute('position'));
      expect(box.max.y - box.min.y, `${prop.id} shadow lies flat`).toBeCloseTo(0, 5);
      expect(box.max.x - box.min.x, `${prop.id} shadow width`).toBeGreaterThan(prop.size.width);
      expect(box.max.z - box.min.z, `${prop.id} shadow depth`).toBeGreaterThan(prop.size.depth);
      expect(built.shadowMaterial.transparent, `${prop.id} shadow material`).toBe(true);
      built.geometry.dispose();
      built.material.dispose();
      built.shadowGeometry.dispose();
      built.shadowMaterial.dispose();
    }
  });

  it('stands every prop on its own footprint, under the ceiling height', () => {
    for (const prop of PROP_KIT) {
      expect(prop.size.width).toBeGreaterThan(0);
      expect(prop.size.depth).toBeGreaterThan(0);
      expect(prop.size.height).toBeGreaterThan(0);
      expect(prop.size.height, `${prop.id} height`).toBeLessThanOrEqual(CONFIG.world.wallHeight);
    }
  });

  it('reports a full row per prop in the table: size, triangles, material, shadow', () => {
    const table = propTable();
    expect(table).toHaveLength(28);
    for (const row of table) {
      expect(row.width).toBeGreaterThan(0);
      expect(row.height).toBeGreaterThan(0);
      expect(row.depth).toBeGreaterThan(0);
      expect(row.triangles).toBeLessThan(TRIANGLE_BUDGET);
      expect(typeof row.color).toBe('number');
      expect(typeof row.detail).toBe('string');
      expect(row.detail.length, `${row.id} detail`).toBeGreaterThan(0);
      expect(row.shadow.width).toBeGreaterThan(row.width);
      expect(row.shadow.depth).toBeGreaterThan(row.depth);
    }
  });

  it('marks the exit sign as the one emissive prop, and hangs the wall props at a height', () => {
    const emissive = propTable().filter((row) => PROPS[row.id].material.emissive !== undefined);
    expect(emissive.map((row) => row.id)).toEqual(['exitSign']);
    for (const id of PROP_IDS) {
      const prop = PROPS[id];
      if (prop.mount !== 'wall') continue;
      expect(prop.hangHeight, `${id} hangHeight`).toBeGreaterThan(0);
      expect(prop.hangHeight, `${id} hangHeight`).toBeLessThan(CONFIG.world.wallHeight);
    }
  });
});

describe('Set dressing', () => {
  const scene = new THREE.Scene();

  function build(n) {
    const entry = FLOORS[n];
    return new World(scene, entry.map, { lift: entry.lift, task: entry.task, hides: entry.hides });
  }

  it('puts one InstancedMesh per prop type on a floor, and one shadow for it', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const types = Object.keys(world.props);
      expect(types.length, `floor ${n} prop types`).toBeGreaterThan(0);
      for (const type of types) {
        expect(PROP_IDS, `floor ${n} ${type}`).toContain(type);
        const entry = world.props[type];
        expect(entry.mesh, `floor ${n} ${type} mesh`).toBeInstanceOf(THREE.InstancedMesh);
        expect(entry.shadow, `floor ${n} ${type} shadow`).toBeInstanceOf(THREE.InstancedMesh);
        expect(entry.count, `floor ${n} ${type} count`).toBeGreaterThan(0);
        expect(entry.mesh.count, `floor ${n} ${type} instances`).toBe(entry.count);
        expect(entry.shadow.count, `floor ${n} ${type} shadows`).toBe(entry.count);
        expect(entry.triangles, `floor ${n} ${type} triangles`).toBeLessThan(TRIANGLE_BUDGET);
      }
      // No prop type is instanced twice on a floor. The shell's own instanced
      // meshes (the ceiling grid, the dado, the lamp panels) are flagged
      // userData.shell and are not prop types.
      const instanced = [];
      world.group.traverse((node) => {
        if (node.isInstancedMesh && node !== world.walls && !node.userData.shell) instanced.push(node);
      });
      expect(instanced.length, `floor ${n} instanced meshes`).toBe(types.length * 2);
      world.dispose();
    }
  });

  it('stands every prop on a floor cell, and never on a cell the floor already uses', () => {
    for (const n of FLOOR_NUMBERS) {
      const entry = FLOORS[n];
      const world = build(n);
      const taken = new Set([
        `${entry.lift.cx},${entry.lift.cz}`,
        ...(entry.task ? [`${entry.task.cx},${entry.task.cz}`] : []),
        ...entry.hides.map(({ cx, cz }) => `${cx},${cz}`),
        ...entry.lamps.map(({ cx, cz }) => `${cx},${cz}`),
        ...entry.patrol.map(({ cx, cz }) => `${cx},${cz}`),
      ]);
      for (const placement of world.propPlacements) {
        const cell = { cx: placement.cx, cz: placement.cz };
        // A ceiling lamp hangs over its lamp cell — M1 put two of floor 1's
        // lamp cells inside walls — and the lift's leaves sit on the lift cell.
        if (placement.type === 'ceilingLamp') continue;
        expect(at(entry.map, cell), `floor ${n} ${placement.type} at ${cell.cx},${cell.cz}`).not.toBe('#');
        if (placement.type === 'liftDoor') continue;
        // Trim hugs a wall or a doorway and takes no floor cell of its own: the
        // skirting runs along every wall base, the door frame stands in the
        // opening, and the clock and the exit sign hang above both.
        if (placement.trim) continue;
        // A workstation prop shares its desk's cell, and stands within it.
        if (placement.host) {
          const half = CONFIG.cell / 2;
          expect(Math.abs(placement.x - (cell.cx + 0.5) * CONFIG.cell), `floor ${n} ${placement.type} x`).toBeLessThanOrEqual(half);
          expect(Math.abs(placement.z - (cell.cz + 0.5) * CONFIG.cell), `floor ${n} ${placement.type} z`).toBeLessThanOrEqual(half);
          continue;
        }
        expect(taken.has(`${cell.cx},${cell.cz}`), `floor ${n} ${placement.type} shares a cell`).toBe(false);
        taken.add(`${cell.cx},${cell.cz}`);
      }
      world.dispose();
    }
  });

  it('places props by a cell and a rotation, never by a hand-written position', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const { cell } = world;
      for (const placement of world.propPlacements) {
        // The position is the cell centre, and the rotation is a quarter turn.
        // A workstation prop is offset within its desk's cell, not placed free;
        // a wall prop is pushed out to the wall face of its cell, by half a
        // cell less half its own depth — read off the kit, not written here.
        if (!placement.host) {
          const dx = placement.x - (placement.cx + 0.5) * cell;
          const dz = placement.z - (placement.cz + 0.5) * cell;
          expect(Math.abs(dx), `floor ${n} ${placement.type} x`).toBeLessThanOrEqual(cell / 2 + 1e-9);
          expect(Math.abs(dz), `floor ${n} ${placement.type} z`).toBeLessThanOrEqual(cell / 2 + 1e-9);
          if (!placement.trim) {
            expect(placement.x, `floor ${n} ${placement.type} x`).toBeCloseTo((placement.cx + 0.5) * cell, 6);
            if (placement.type !== 'liftDoor') {
              expect(placement.z, `floor ${n} ${placement.type} z`).toBeCloseTo((placement.cz + 0.5) * cell, 6);
            }
          }
        }
        expect(Math.abs((placement.rotation / (Math.PI / 2)) % 1), `floor ${n} rotation`).toBeLessThan(1e-9);
      }
      world.dispose();
    }
  });

  it('sets the lift door leaves on the lift cell, clear of the call panel', () => {
    for (const n of FLOOR_NUMBERS) {
      const entry = FLOORS[n];
      const world = build(n);
      const door = world.propPlacements.filter((p) => p.type === 'liftDoor');
      expect(door.length, `floor ${n} lift door`).toBe(1);
      const lift = world.center(entry.lift);
      expect(door[0].x, `floor ${n} lift door x`).toBeCloseTo(lift.x, 6);
      // Its leaves stand in front of the grey door frame, and its width ends
      // before the call panel beside it.
      const panelX = world.liftButton.x;
      expect(door[0].x + PROPS.liftDoor.size.width / 2, `floor ${n} lift door clear of the panel`)
        .toBeLessThan(panelX - CONFIG.lift.panelWidth / 2);
      world.dispose();
    }
  });

  it('stands a monitor and a chair at every desk, the monitor on the desk top', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const desks = world.propPlacements.filter((p) => p.type === 'desk');
      const monitors = world.propPlacements.filter((p) => p.type === 'monitor');
      const chairs = world.propPlacements.filter((p) => p.type === 'officeChair');
      expect(monitors.length, `floor ${n} monitors`).toBe(desks.length);
      expect(chairs.length, `floor ${n} chairs`).toBe(desks.length);
      for (const monitor of monitors) {
        expect(monitor.host, `floor ${n} monitor host`).toBe('desk');
        expect(monitor.y, `floor ${n} monitor height`).toBe(PROPS.desk.size.height);
      }
      for (const chair of chairs) expect(chair.y, `floor ${n} chair height`).toBe(0);
      world.dispose();
    }
  });

  it('hangs a ceiling lamp on every lamp cell of every floor', () => {
    for (const n of FLOOR_NUMBERS) {
      const entry = FLOORS[n];
      const world = build(n);
      const lamps = world.propPlacements.filter((p) => p.type === 'ceilingLamp');
      expect(lamps.map((p) => [p.cx, p.cz]).sort(), `floor ${n} lamps`)
        .toEqual(entry.lamps.map(({ cx, cz }) => [cx, cz]).sort());
      for (const lamp of lamps) expect(lamp.y, `floor ${n} lamp height`).toBe(CONFIG.world.wallHeight);
      world.dispose();
    }
  });

  it('dresses each floor from its own layout: reception, the archive, the server room, the open plan', () => {
    // Reception (floor 1): the sofa and the plant by the lift.
    const reception = build(1);
    const nearLift = reception.propPlacements.filter(
      (p) => Math.hypot(p.cx - FLOORS[1].lift.cx, p.cz - FLOORS[1].lift.cz) <= 4,
    );
    expect(nearLift.map((p) => p.type)).toContain('sofa');
    expect(nearLift.map((p) => p.type)).toContain('plant');
    expect(reception.props.desk.count).toBeGreaterThanOrEqual(3);
    reception.dispose();

    // HR (floor 2): the archive — the filing cabinets stand around the task cell.
    const hr = build(2);
    const archive = hr.propPlacements.filter(
      (p) => p.type === 'filingCabinet'
        && Math.hypot(p.cx - FLOORS[2].task.cx, p.cz - FLOORS[2].task.cz) <= 6,
    );
    expect(archive.length, 'archive cabinets').toBeGreaterThanOrEqual(2);
    hr.dispose();

    // IT (floor 4): the server room — the racks stand around the task cell.
    const it = build(4);
    const racks = it.propPlacements.filter((p) => p.type === 'serverRack');
    expect(racks.length, 'server room racks').toBeGreaterThanOrEqual(3);
    for (const rack of racks) {
      expect(Math.hypot(rack.cx - FLOORS[4].task.cx, rack.cz - FLOORS[4].task.cz), 'rack by the terminal')
        .toBeLessThanOrEqual(6);
    }
    it.dispose();

    // Every floor has desks on the open-plan floor.
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      expect(world.props.desk.count, `floor ${n} desks`).toBeGreaterThanOrEqual(3);
      expect(world.props.officeChair.count, `floor ${n} chairs`).toBeGreaterThanOrEqual(3);
      expect(world.props.monitor.count, `floor ${n} monitors`).toBeGreaterThanOrEqual(3);
      world.dispose();
    }
  });

  it('stands the prop mesh where its placement says, under a contact shadow on the floor', () => {
    const world = build(3);
    const matrix = new THREE.Matrix4();
    const point = new THREE.Vector3();
    for (const type of Object.keys(world.props)) {
      const { mesh, shadow, count } = world.props[type];
      const placements = world.propPlacements.filter((p) => p.type === type);
      for (let i = 0; i < count; i++) {
        mesh.getMatrixAt(i, matrix);
        point.setFromMatrixPosition(matrix);
        expect(point.x, `${type} x`).toBeCloseTo(placements[i].x, 5);
        expect(point.z, `${type} z`).toBeCloseTo(placements[i].z, 5);
        shadow.getMatrixAt(i, matrix);
        point.setFromMatrixPosition(matrix);
        expect(point.y, `${type} shadow height`).toBeLessThanOrEqual(CONFIG.world.wallHeight);
        expect(point.y, `${type} shadow height`).toBeGreaterThan(0);
      }
    }
    world.dispose();
  });
});

describe('Floor budget', () => {
  const scene = new THREE.Scene();

  function build(n) {
    const entry = FLOORS[n];
    return new World(scene, entry.map, { lift: entry.lift, task: entry.task, hides: entry.hides });
  }

  it('keeps every floor under 120 draw calls and 300 meshes', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const { drawCalls, meshes } = world.stats();
      expect(drawCalls, `floor ${n} draw calls`).toBeLessThan(120);
      expect(meshes, `floor ${n} meshes`).toBeLessThan(300);
      expect(drawCalls, `floor ${n} draw calls cover every mesh`).toBe(meshes);
      world.dispose();
    }
  });

  it('builds each floor, walls and dressing together, inside the 30 ms budget', () => {
    build(1).dispose(); // warm the module up before the clock starts
    for (const n of FLOOR_NUMBERS) {
      const started = performance.now();
      const world = build(n);
      const ms = performance.now() - started;
      expect(ms, `floor ${n} took ${ms.toFixed(1)} ms`).toBeLessThan(CONFIG.world.buildBudgetMs);
      world.dispose();
    }
  });

  it('keeps the M3 features the dressing was added around: lift, task, hide spots', () => {
    for (const n of FLOOR_NUMBERS) {
      const entry = FLOORS[n];
      const world = build(n);
      expect(world.liftPanel, `floor ${n} lift panel`).not.toBeNull();
      expect(world.liftButton, `floor ${n} lift button`).not.toBeNull();
      expect(world.walls, `floor ${n} walls`).toBeInstanceOf(THREE.InstancedMesh);
      expect(world.hideSpots.length, `floor ${n} hide spots`).toBe(entry.hides.length);
      for (const spot of world.hideSpots) expect(['desk', 'rack']).toContain(spot.kind);
      world.dispose();
    }
  });

  it('takes the dressing out of the scene with the floor', () => {
    const before = scene.children.length;
    for (const n of [1, 2, 3, 4, 5, 2, 1]) {
      const world = build(n);
      expect(world.propPlacements.length, `floor ${n} placements`).toBeGreaterThan(0);
      world.dispose();
      expect(world.propPlacements, `floor ${n} cleared`).toEqual([]);
      expect(world.props, `floor ${n} cleared`).toEqual({});
    }
    expect(scene.children.length).toBe(before);
  });
});
