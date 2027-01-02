import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { World, FLOORS, wallFaces, doorwayCells } from '../src/world/World.js';
import { PROPS, DRESSING_IDS, FURNITURE_IDS, PROP_IDS, TRIANGLE_BUDGET, propTable } from '../src/world/Kit.js';

/**
 * M6 — the second set of dressing and the architectural detail.
 *
 * The prop kit grew from fourteen furniture props to twenty-eight: the same
 * fourteen, detailed, plus fourteen small dressing props. Every placement is
 * still read off the layout grid — a cell, a wall face, a doorway — and never
 * written as a position here or in the world.
 */

const FLOOR_NUMBERS = [1, 2, 3, 4, 5];
const scene = new THREE.Scene();

function build(n) {
  const entry = FLOORS[n];
  return new World(scene, entry.map, { lift: entry.lift, task: entry.task, hides: entry.hides });
}

/** The cells a floor already stands something on. */
function protectedCells(n) {
  const entry = FLOORS[n];
  return new Set([
    `${entry.lift.cx},${entry.lift.cz}`,
    ...(entry.task ? [`${entry.task.cx},${entry.task.cz}`] : []),
    ...entry.hides.map(({ cx, cz }) => `${cx},${cz}`),
    ...entry.lamps.map(({ cx, cz }) => `${cx},${cz}`),
    ...entry.patrol.map(({ cx, cz }) => `${cx},${cz}`),
    ...(entry.spawn ? [`${entry.spawn.cx},${entry.spawn.cz}`] : []),
  ]);
}

/** The key a wall face is looked up by: cell and side. */
function faceKey({ cx, cz, dx, dz }) {
  return `${cx},${cz}:${dx},${dz}`;
}

describe('M6 prop kit', () => {
  it('is the fourteen furniture props plus fourteen dressing props, none of them a single box', () => {
    expect(FURNITURE_IDS).toHaveLength(14);
    expect(DRESSING_IDS).toHaveLength(14);
    expect(PROP_IDS).toHaveLength(28);
    expect(new Set(PROP_IDS).size).toBe(28);
    for (const id of PROP_IDS) {
      const prop = PROPS[id];
      expect(prop.build().length, `${id} parts`).toBeGreaterThan(1);
      expect(prop.detail, `${id} detail`).toBeTruthy();
    }
  });

  it('keeps the highest triangle count in the table under 300, and quotes it', () => {
    const table = propTable();
    const highest = table.reduce((a, b) => (a.triangles >= b.triangles ? a : b));
    expect(highest.triangles).toBeLessThan(TRIANGLE_BUDGET);
    for (const row of table) expect(row.triangles, `${row.id}`).toBeLessThan(TRIANGLE_BUDGET);
    // Every furniture prop is now richer than the plain box it was.
    for (const id of FURNITURE_IDS) {
      expect(PROPS[id].build().length, `${id} parts`).toBeGreaterThanOrEqual(5);
    }
  });

  it('gives each prop type one InstancedMesh, and its shadow, per floor', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const types = Object.keys(world.props);
      let instanced = 0;
      // The shell's own instanced meshes (the ceiling grid, the dado, the lamp
      // panels) are flagged userData.shell and are not prop types.
      world.group.traverse((node) => {
        if (node.isInstancedMesh && node !== world.walls && !node.userData.shell) instanced += 1;
      });
      expect(instanced, `floor ${n} instanced meshes`).toBe(types.length * 2);
      for (const type of types) {
        expect(world.props[type].mesh, `floor ${n} ${type}`).toBeInstanceOf(THREE.InstancedMesh);
        expect(world.props[type].count, `floor ${n} ${type} count`).toBeGreaterThan(0);
      }
      world.dispose();
    }
  });
});

describe('M6 set dressing', () => {
  it('puts the second set on every floor', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const carried = DRESSING_IDS.filter((id) => world.props[id]);
      // The door frame is the one that depends on the layout: floor 5's rooms
      // open onto the corridor through four- and seven-cell fronts, so it has
      // no one- or three-cell doorway to frame.
      expect(carried.length, `floor ${n} dressing types`).toBeGreaterThanOrEqual(DRESSING_IDS.length - 1);
      expect(Object.keys(world.props).length, `floor ${n} prop types`).toBeGreaterThanOrEqual(24);
      world.dispose();
    }
  });

  it('carries every new prop type on at least one floor', () => {
    const seen = new Set();
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      for (const type of Object.keys(world.props)) seen.add(type);
      world.dispose();
    }
    for (const id of DRESSING_IDS) expect(seen, `${id} placed`).toContain(id);
  });

  it('stands no prop on a wall cell and none on a protected cell', () => {
    for (const n of FLOOR_NUMBERS) {
      const entry = FLOORS[n];
      const world = build(n);
      const taken = protectedCells(n);
      const doorways = new Set(doorwayCells(entry.map).map(({ cx, cz }) => `${cx},${cz}`));
      for (const p of world.propPlacements) {
        // The ceiling lamp hangs over its lamp cell (two of floor 1's are in
        // walls, from M1) and the lift leaves sit on the lift cell.
        if (p.type === 'ceilingLamp' || p.type === 'liftDoor') continue;
        const char = entry.map[p.cz]?.[p.cx] ?? '#';
        expect(char, `floor ${n} ${p.type} at ${p.cx},${p.cz} is on a wall`).not.toBe('#');
        // Trim hugs a wall face or stands in a doorway and takes no cell; the
        // skirting deliberately runs past a patrol waypoint at the wall base.
        if (p.trim) continue;
        // A workstation prop shares the desk's cell, which is a free cell.
        if (p.host) {
          expect(taken.has(`${p.cx},${p.cz}`), `floor ${n} ${p.type} on a protected cell`).toBe(false);
          expect(doorways.has(`${p.cx},${p.cz}`), `floor ${n} ${p.type} in a doorway`).toBe(false);
          continue;
        }
        expect(taken.has(`${p.cx},${p.cz}`), `floor ${n} ${p.type} on a protected cell`).toBe(false);
        expect(doorways.has(`${p.cx},${p.cz}`), `floor ${n} ${p.type} in a doorway`).toBe(false);
      }
      world.dispose();
    }
  });
});

describe('M6 architectural detail', () => {
  it('runs the skirting along the base of every wall face, and never across a doorway', () => {
    for (const n of FLOOR_NUMBERS) {
      const entry = FLOORS[n];
      const world = build(n);
      const faces = wallFaces(entry.map);
      const doors = new Set(doorwayCells(entry.map).map(({ cx, cz }) => `${cx},${cz}`));
      const skirt = world.propPlacements.filter((p) => p.type === 'skirting');
      const expected = faces.filter((f) => !doors.has(`${f.cx},${f.cz}`));
      expect(skirt.length, `floor ${n} skirting runs`).toBe(expected.length);

      const depth = PROPS.skirting.size.depth;
      const cell = CONFIG.cell;
      for (const run of skirt) {
        // Flush against the wall: the run sits half a cell less half its own
        // depth out from the cell centre, on the side that meets the wall.
        const dx = run.x - (run.cx + 0.5) * cell;
        const dz = run.z - (run.cz + 0.5) * cell;
        const out = Math.hypot(dx, dz);
        expect(out, `floor ${n} skirting at ${run.cx},${run.cz} hugs a wall`)
          .toBeCloseTo(cell / 2 - depth / 2, 6);
        // On a floor cell, at the wall base.
        expect(entry.map[run.cz]?.[run.cx] ?? '#').not.toBe('#');
        expect(run.y, `floor ${n} skirting height`).toBe(0);
        // And it faces into the room, away from the wall it is against.
        const toward = { cx: run.cx + Math.round(dx / out), cz: run.cz + Math.round(dz / out) };
        const facing = { cx: run.cx + Math.round(Math.sin(run.rotation)), cz: run.cz + Math.round(Math.cos(run.rotation)) };
        expect(facing, `floor ${n} skirting at ${run.cx},${run.cz} faces into the room`).not.toEqual(toward);
      }
      world.dispose();
    }
  });

  it('stands a door frame in every doorway of the grid', () => {
    for (const n of FLOOR_NUMBERS) {
      const entry = FLOORS[n];
      const world = build(n);
      const doors = doorwayCells(entry.map);
      const frames = world.propPlacements.filter((p) => p.type === 'doorFrame');
      expect(frames.map((f) => `${f.cx},${f.cz}`).sort(), `floor ${n} door frames`)
        .toEqual(doors.map((d) => `${d.cx},${d.cz}`).sort());
      for (const frame of frames) {
        const door = doors.find((d) => d.cx === frame.cx && d.cz === frame.cz);
        // The jambs sit on the sides of the opening, so the frame turns with
        // the passage: across a gap in an east-west wall it does not turn.
        expect(frame.rotation, `floor ${n} door frame at ${frame.cx},${frame.cz}`)
          .toBe(door.axis === 'z' ? 0 : Math.PI / 2);
        expect(frame.y, `floor ${n} door frame stands on the slab`).toBe(0);
      }
      world.dispose();
    }
  });

  it('hangs the exit sign over the lift opening and a wall clock on a wall face', () => {
    for (const n of FLOOR_NUMBERS) {
      const entry = FLOORS[n];
      const world = build(n);
      const faces = new Set(wallFaces(entry.map).map(faceKey));

      const signs = world.propPlacements.filter((p) => p.type === 'exitSign');
      expect(signs.length, `floor ${n} exit signs`).toBe(1);
      expect([signs[0].cx, signs[0].cz], `floor ${n} exit sign on the lift`)
        .toEqual([entry.lift.cx, entry.lift.cz]);
      expect(signs[0].y, `floor ${n} exit sign height`).toBe(PROPS.exitSign.hangHeight);

      const clocks = world.propPlacements.filter((p) => p.type === 'wallClock');
      expect(clocks.length, `floor ${n} wall clocks`).toBeGreaterThanOrEqual(1);
      const cell = CONFIG.cell;
      for (const clock of clocks) {
        expect(clock.y, `floor ${n} wall clock height`).toBe(PROPS.wallClock.hangHeight);
        const dx = clock.x - (clock.cx + 0.5) * cell;
        const dz = clock.z - (clock.cz + 0.5) * cell;
        const out = Math.hypot(dx, dz);
        expect(out, `floor ${n} wall clock at ${clock.cx},${clock.cz} hangs on a wall`)
          .toBeCloseTo(cell / 2 - PROPS.wallClock.size.depth / 2, 6);
        expect(faces.has(faceKey({
          cx: clock.cx,
          cz: clock.cz,
          dx: Math.round(dx / out),
          dz: Math.round(dz / out),
        })), `floor ${n} wall clock at ${clock.cx},${clock.cz} has a wall behind it`).toBe(true);
      }
      world.dispose();
    }
  });

  it('leaves the exit sign the one emissive prop, and it casts no light', () => {
    const world = build(1);
    const sign = world.props.exitSign;
    expect(sign).toBeTruthy();
    expect(sign.mesh.material.emissive).toBeInstanceOf(THREE.Color);
    expect(sign.mesh.material.emissiveIntensity).toBeGreaterThan(0);
    let lights = 0;
    world.group.traverse((node) => { if (node.isLight) lights += 1; });
    expect(lights, 'the dressing casts no light of its own').toBe(0);
    world.dispose();
  });

  it('puts the desk clutter on the desk top, beside the monitor and the phone', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const desks = world.propPlacements.filter((p) => p.type === 'desk');
      for (const type of ['keyboard', 'mug', 'paperStack', 'stickyNote']) {
        const list = world.propPlacements.filter((p) => p.type === type);
        expect(list.length, `floor ${n} ${type}`).toBeGreaterThan(0);
        expect(list.length, `floor ${n} ${type} at most one per desk`).toBeLessThanOrEqual(desks.length);
        for (const item of list) {
          expect(item.host, `floor ${n} ${type} host`).toBe('desk');
          expect(item.y, `floor ${n} ${type} height`).toBe(PROPS.desk.size.height);
          // Nothing hangs off the desk top: the desk is 1.2 x 0.7 m.
          const half = CONFIG.cell / 2;
          expect(Math.abs(item.x - (item.cx + 0.5) * CONFIG.cell), `floor ${n} ${type} x`).toBeLessThanOrEqual(half);
          expect(Math.abs(item.z - (item.cz + 0.5) * CONFIG.cell), `floor ${n} ${type} z`).toBeLessThanOrEqual(half);
        }
      }
      world.dispose();
    }
  });
});

describe('M6 per-floor variety', () => {
  it('gives HR the cabinets and the boxes', () => {
    const world = build(2);
    expect(world.props.filingCabinet.count, 'HR cabinets').toBeGreaterThanOrEqual(6);
    expect(world.props.cardboardBox.count, 'HR boxes').toBeGreaterThanOrEqual(5);
    world.dispose();
  });

  it('gives IT the racks and the cable runs', () => {
    const world = build(4);
    expect(world.props.serverRack.count, 'IT racks').toBeGreaterThanOrEqual(6);
    expect(world.props.cableRun.count, 'IT cables').toBeGreaterThanOrEqual(4);
    world.dispose();
  });

  it('gives the executive floor a plant and a sofa, and more than one of each', () => {
    const world = build(5);
    expect(world.props.plant.count, 'executive plants').toBeGreaterThanOrEqual(2);
    expect(world.props.sofa.count, 'executive sofas').toBeGreaterThanOrEqual(2);
    world.dispose();
  });

  it('gives the reception lobby a coat stand, a box and an extinguisher by the lift', () => {
    const world = build(1);
    const lift = FLOORS[1].lift;
    const nearLift = world.propPlacements.filter(
      (p) => Math.hypot(p.cx - lift.cx, p.cz - lift.cz) <= 5,
    ).map((p) => p.type);
    for (const type of ['coatStand', 'cardboardBox', 'fireExtinguisher', 'bin']) {
      expect(nearLift, `floor 1 ${type} by the lift`).toContain(type);
    }
    world.dispose();
  });

  it('does not give every floor the same dressing', () => {
    const signatures = FLOOR_NUMBERS.map((n) => {
      const world = build(n);
      const types = Object.keys(world.props).sort().join(',');
      world.dispose();
      return types;
    });
    expect(new Set(signatures).size, 'every floor dresses differently').toBe(FLOOR_NUMBERS.length);
  });
});

describe('M6 floor budget', () => {
  it('keeps every floor under 120 draw calls, 300 meshes and 30 ms', () => {
    build(1).dispose(); // warm the module up before the clock starts
    for (const n of FLOOR_NUMBERS) {
      const started = performance.now();
      const world = build(n);
      const ms = performance.now() - started;
      const { drawCalls, meshes } = world.stats();
      expect(drawCalls, `floor ${n} draw calls`).toBeLessThan(120);
      expect(meshes, `floor ${n} meshes`).toBeLessThan(300);
      expect(ms, `floor ${n} took ${ms.toFixed(1)} ms`).toBeLessThan(CONFIG.world.buildBudgetMs);
      world.dispose();
    }
  });

  it('stays well inside the budget: the dressing is instanced, not multiplied', () => {
    for (const n of FLOOR_NUMBERS) {
      const world = build(n);
      const { drawCalls } = world.stats();
      // One draw call per prop type and one for its shadow, whatever the count:
      // a floor of 250 placements is still ~60 draw calls.
      expect(world.propPlacements.length, `floor ${n} placements`).toBeGreaterThan(150);
      // The pin was < 70 until Q14. The cubicle partitions are ONE InstancedMesh
      // per floor — one draw call, not one per screen — so floors 1, 2, 3 and 5
      // went 69 -> 70 and floor 4 went 65 -> 66. The real budget is
      // CONFIG.render.drawCallBudget (120), which the test above holds; this
      // pin is the dressing's own regression alarm, moved by exactly the one
      // draw call the partitions cost and no more.
      //
      // Q17 moved it to < 74, by three draw calls and no more: the badge reader
      // (a plain mesh, built in node — the one this test can see: 70 -> 71), and
      // the desk monitors' screens (ONE InstancedMesh whatever the monitor
      // count) and the noticeboard (one box, one material). Those last two are
      // canvas textures, so they only exist where there is a DOM to draw them
      // on: in the browser a floor is 73 draw calls, in node it is 71. 73 is
      // still well inside the 120 budget.
      //
      // R3 moved it to < 75, by the one draw call the badge reader's pilot light
      // costs and no more: the LED is now its own tiny mesh with its own
      // emissive material (it used to be a box merged into the plate, and a
      // merged box cannot blink on its own). Built in node like the plate, so
      // it is 71 -> 72 in node and 73 -> 74 with a canvas. 74 is still well
      // inside the 120 budget.
      expect(drawCalls, `floor ${n} draw calls`).toBeLessThan(75);
      world.dispose();
    }
  });
});
