/**
 * Q14 — the open-plan cubicles: where the partition screens stand, and what
 * they cost.
 *
 * A screen is a solid cell (the v1.0.1 prop collision rule), so it obeys the
 * same placement law as a desk and one thing more: it must never be the reason
 * a floor stops being completable. The layout names the cells (the `partitions`
 * list in each floor meta) and World.placePartitions() decides which of them
 * stand; these tests are the rule written out in numbers.
 *
 * Nothing here is a pixel: the world is built in node, with no renderer.
 */
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { World, FLOORS, FLOORS_NIGHT_2, wallFaces } from '../src/world/World.js';
import { reachableCells } from '../src/world/Collision.js';
import { escalatedRoute } from '../src/entities/Manager.js';
import { triangleCount } from '../src/world/Kit.js';

/** Both buildings: night 1's five floors and the Annexe's five. */
const BUILDINGS = [
  { label: 'night 1', table: FLOORS },
  { label: 'night 2', table: FLOORS_NIGHT_2 },
];

/** Every floor of both buildings, as { label, n, entry }. */
const FLOORS_ALL = BUILDINGS.flatMap(({ label, table }) => (
  Object.keys(table).map((n) => ({ label, n, entry: table[n] }))
));

const scene = new THREE.Scene();

/** The cells a straight leg between two waypoints crosses, as the Manager walks it. */
function legCells(a, b) {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.cx - a.cx, b.cz - a.cz) * 2));
  const cells = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    cells.push(`${Math.round(a.cx + (b.cx - a.cx) * t)},${Math.round(a.cz + (b.cz - a.cz) * t)}`);
  }
  return cells;
}

/** The World Game builds for a floor: the map, and the feature cells it passes. */
function build(entry) {
  return new World(scene, entry.map, { lift: entry.lift, task: entry.task, hides: entry.hides });
}

describe('Q14 cubicle partitions: the placement rule', () => {
  it('stands at least three screens on every floor of both buildings', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      expect(world.partitions.length, `${label} floor ${n} partitions`).toBeGreaterThanOrEqual(3);
      world.dispose();
    }
  });

  it('honours every cell the layout names — the rule refuses none of them', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const named = (entry.partitions ?? []).map(({ cx, cz }) => `${cx},${cz}`).sort();
      const placed = world.partitions.map(({ cx, cz }) => `${cx},${cz}`).sort();
      expect(named.length, `${label} floor ${n} names no cells`).toBeGreaterThanOrEqual(3);
      expect(placed, `${label} floor ${n} placed`).toEqual(named);
      world.dispose();
    }
  });

  it('never stands one on a wall, a reserved cell, a doorway or the patrol corridor', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const reserved = world.reservedCells();
      const corridor = world.patrolCorridor();
      const doorways = new Set(world.doors().map(({ cx, cz }) => `${cx},${cz}`));
      const fixtures = world.fixtureCells();
      const at = `${label} floor ${n}`;
      for (const { cx, cz } of world.partitions) {
        const key = `${cx},${cz}`;
        expect(entry.map[cz]?.[cx], `${at} partition ${key} is a wall cell`).toBe('.');
        expect(reserved.has(key), `${at} partition ${key} is a reserved cell`).toBe(false);
        expect(corridor.has(key), `${at} partition ${key} is on the patrol corridor`).toBe(false);
        expect(doorways.has(key), `${at} partition ${key} stands in a doorway`).toBe(false);
        expect(fixtures.has(key), `${at} partition ${key} is a fixture cell`).toBe(false);
        // The Manager's waypoints, spelled out: not one of them is a screen.
        for (const point of entry.patrol ?? []) {
          expect(`${point.cx},${point.cz}`, `${at} partition ${key} is a waypoint`).not.toBe(key);
        }
      }
      world.dispose();
    }
  });

  it('never stands one on the lift, the task, the spawn, a hide or a lamp', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const named = new Set();
      const add = (cell) => { if (cell) named.add(`${cell.cx},${cell.cz}`); };
      add(entry.lift);
      add(entry.task);
      add(entry.spawn);
      add(world.spawnCell());
      for (const hide of entry.hides ?? []) add(hide);
      for (const lamp of entry.lamps ?? []) add(lamp);
      for (const { cx, cz } of world.partitions) {
        expect(named.has(`${cx},${cz}`), `${label} floor ${n} partition ${cx},${cz} is a feature cell`)
          .toBe(false);
      }
      world.dispose();
    }
  });

  it('keeps off every leg of every shortened route escalation builds', () => {
    // A filed task takes a waypoint off the loop, so the loop closes on a new,
    // diagonal leg. The Manager walks those too, straight and without
    // pathfinding, so a screen on one of them would stop him mid-leg.
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      for (let filed = 0; filed <= (entry.patrol ?? []).length; filed++) {
        const route = escalatedRoute(entry.patrol ?? [], filed);
        for (let i = 0; i < route.length; i++) {
          const a = route[i];
          const b = route[(i + 1) % route.length];
          for (const cell of legCells(a, b)) {
            expect(world.blocked.has(cell), `${label} floor ${n} filed ${filed} leg ${a.cx},${a.cz}->${b.cx},${b.cz} crosses ${cell}`)
              .toBe(false);
          }
        }
      }
      world.dispose();
    }
  });

  it('blocks its cell like a solid prop, so the player cannot walk through a screen', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      for (const { cx, cz } of world.partitions) {
        expect(world.blocked.has(`${cx},${cz}`), `${label} floor ${n} partition ${cx},${cz} blocks`)
          .toBe(true);
      }
      // …and the set dressing never stood a prop on the same cell. Trim (the
      // skirting along a wall base, a wall clock) takes no cell, so it may
      // pass a screen's cell the way it passes a patrol waypoint.
      for (const placement of world.propPlacements) {
        if (placement.trim) continue;
        expect(
          world.partitions.some(({ cx, cz }) => cx === placement.cx && cz === placement.cz),
          `${label} floor ${n} ${placement.type} shares a cell with a partition`,
        ).toBe(false);
      }
      world.dispose();
    }
  });

  it('leaves the floor completable: lift, task, spawn and every hide still reachable', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const spawn = world.spawnCell();
      const reach = reachableCells(entry.map, spawn, world.blocked);
      const at = `${label} floor ${n}`;
      for (const [name, cell] of [
        ['lift', entry.lift],
        ['task', entry.task],
        ['spawn', spawn],
        ...(entry.hides ?? []).map((hide, i) => [`hide ${i}`, hide]),
      ]) {
        if (!cell) continue;
        expect(reach.has(`${cell.cx},${cell.cz}`), `${at}: ${name} is cut off`).toBe(true);
      }
      world.dispose();
    }
  });

  it('refuses a cell that would seal the floor, and keeps the rest', () => {
    // Floor 2's north-west room (the lift room) has exactly one way out:
    // (2,2) - (1,2) - (1,3) - (1,4) - (1,5) - (2,5) - (3,5) - the doorway (3,6).
    // A screen on (2,2) would seal the lift in, so the rule must drop it — and
    // keep the screens that are sound.
    const entry = FLOORS[2];
    const sealed = { ...entry, partitions: [{ cx: 2, cz: 2 }, ...entry.partitions] };
    const world = build(sealed);
    const placed = world.partitions.map(({ cx, cz }) => `${cx},${cz}`);
    expect(placed, 'the sealing cell is refused').not.toContain('2,2');
    expect(placed.length, 'the sound screens still stand').toBe(entry.partitions.length);
    // And the floor is still completable, which is the point of the refusal.
    const reach = reachableCells(entry.map, world.spawnCell(), world.blocked);
    expect(reach.has(`${entry.lift.cx},${entry.lift.cz}`), 'the lift is still reachable').toBe(true);
    expect(reach.has(`${entry.task.cx},${entry.task.cz}`), 'the task is still reachable').toBe(true);
    world.dispose();
  });

  it('refuses a wall cell and a corridor cell if a layout ever names one', () => {
    const entry = FLOORS[1];
    const corridor = [...build(entry).patrolCorridor()][0].split(',').map(Number);
    const withJunk = {
      ...entry,
      partitions: [...entry.partitions, { cx: 0, cz: 0 }, { cx: corridor[0], cz: corridor[1] }],
    };
    const world = build(withJunk);
    const placed = world.partitions.map(({ cx, cz }) => `${cx},${cz}`);
    expect(placed, 'a wall cell is refused').not.toContain('0,0');
    expect(placed, 'a corridor cell is refused').not.toContain(`${corridor[0]},${corridor[1]}`);
    expect(placed.length).toBe(entry.partitions.length);
    world.dispose();
  });
});

describe('Q14 cubicle partitions: the budget', () => {
  it('is ONE instanced mesh per floor, whatever the screen count', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const meshes = [];
      world.group.traverse((node) => {
        if (node.name === 'cubicle-partitions') meshes.push(node);
      });
      expect(meshes.length, `${label} floor ${n} partition meshes`).toBe(1);
      const mesh = meshes[0];
      expect(mesh.isInstancedMesh, `${label} floor ${n} is instanced`).toBe(true);
      expect(mesh.count, `${label} floor ${n} instances`).toBe(world.partitions.length);
      expect(mesh, `${label} floor ${n} handle`).toBe(world.partitionsMesh);
      // One material, one draw call: the fabric and the frame are vertex colours.
      expect(mesh.material.vertexColors, `${label} floor ${n} vertex colours`).toBe(true);
      expect(mesh.geometry.getAttribute('color'), `${label} floor ${n} colour attribute`)
        .toBeTruthy();
      world.dispose();
    }
  });

  it('spends under 100 triangles on a screen, and says what it spends', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const perScreen = triangleCount(world.partitionsMesh.geometry);
      expect(perScreen, `${label} floor ${n} triangles per screen`).toBeLessThan(100);
      expect(perScreen, `${label} floor ${n} triangles per screen`).toBeLessThan(
        CONFIG.cubicles.maxTriangles,
      );
      // Four screens are 240 triangles: the floor's 16k has room for them.
      expect(perScreen * world.partitions.length, `${label} floor ${n} triangles for the screens`)
        .toBeLessThanOrEqual(400);
      world.dispose();
    }
  });

  it('keeps every floor inside the draw-call and triangle budget', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const { drawCalls, meshes, triangles } = world.stats();
      expect(drawCalls, `${label} floor ${n} draw calls`)
        .toBeLessThan(CONFIG.render.drawCallBudget);
      expect(meshes, `${label} floor ${n} meshes`).toBeLessThan(300);
      expect(triangles, `${label} floor ${n} triangles`).toBeLessThan(20000);
      world.dispose();
    }
  });

  it('is a layout feature, not a prop type: the dressing accounting is untouched', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const types = Object.keys(world.props);
      let instanced = 0;
      world.group.traverse((node) => {
        if (node.isInstancedMesh && node !== world.walls && !node.userData.shell) instanced += 1;
      });
      // One mesh and one shadow per prop type — the partition mesh is flagged
      // `shell`, so it is not counted as a type and has no shadow of its own.
      expect(instanced, `${label} floor ${n} instanced meshes`).toBe(types.length * 2);
      expect(world.props.partition, `${label} floor ${n} partition prop type`).toBeUndefined();
      expect(world.partitionsMesh.userData.shell, `${label} floor ${n} shell flag`).toBe(true);
      world.dispose();
    }
  });

  it('stands the screen on a cell edge, about a metre tall, and clears the desk tops', () => {
    const world = build(FLOORS[1]);
    const mesh = world.partitionsMesh;
    const box = new THREE.Box3().setFromObject(mesh);
    // The screen clears the desks (0.75 m) and stays under the eye line.
    expect(box.max.y, 'the screen clears the desks').toBeGreaterThan(CONFIG.props.desk?.height ?? 0.75);
    expect(box.max.y, 'the screen is about a metre tall').toBeLessThan(1.2);
    expect(box.max.y, 'the screen stays under the eye line')
      .toBeLessThan(CONFIG.player.eyeHeight);
    // The fabric panel is on the edge of its cell, not through the middle of it.
    const cell = CONFIG.cell;
    const geometry = mesh.geometry;
    geometry.computeBoundingBox();
    const local = geometry.boundingBox;
    expect(Math.abs(local.min.z), 'the panel sits on the cell edge')
      .toBeGreaterThan(cell / 4);
    expect(local.max.z, 'the panel is on one edge only').toBeLessThan(0);
    // And the cells it stands on are real cells of the map.
    for (const { cx, cz } of world.partitions) {
      expect(FLOORS[1].map[cz]?.[cx]).toBe('.');
    }
    world.dispose();
  });

  it('turns each screen to face the Manager\'s route, the way an open-plan prop does', () => {
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const m = new THREE.Matrix4();
      const position = new THREE.Vector3();
      const quaternion = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      world.partitions.forEach((cell, i) => {
        world.partitionsMesh.getMatrixAt(i, m);
        m.decompose(position, quaternion, scale);
        const at = world.center(cell);
        expect(position.x, `${label} floor ${n} screen x`).toBeCloseTo(at.x, 6);
        expect(position.z, `${label} floor ${n} screen z`).toBeCloseTo(at.z, 6);
        expect(position.y, `${label} floor ${n} screen stands on the slab`).toBe(0);
        // A quarter turn about Y: the panel lies along one cell edge or the other.
        const yaw = new THREE.Euler().setFromQuaternion(quaternion, 'YXZ').y;
        const quarter = Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2);
        expect(yaw, `${label} floor ${n} screen ${cell.cx},${cell.cz} is a quarter turn`)
          .toBeCloseTo(quarter, 6);
      });
      world.dispose();
    }
  });
});

describe('Q14 cubicle partitions: the floor still reads as a map', () => {
  it('leaves the wall faces and the doorways alone', () => {
    // The screens take floor cells only: the architectural dressing (skirting,
    // door frames, wall clocks, glazing) is untouched by them.
    for (const { label, n, entry } of FLOORS_ALL) {
      const world = build(entry);
      const faces = wallFaces(entry.map);
      const skirt = world.propPlacements.filter((p) => p.type === 'skirting');
      const doors = new Set(world.doors().map(({ cx, cz }) => `${cx},${cz}`));
      expect(skirt.length, `${label} floor ${n} skirting runs`)
        .toBe(faces.filter((f) => !doors.has(`${f.cx},${f.cz}`)).length);
      world.dispose();
    }
  });
});
