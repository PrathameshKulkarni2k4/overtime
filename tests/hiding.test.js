import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Hiding } from '../src/player/Hiding.js';
import { NoiseField } from '../src/player/NoiseField.js';
import { Player } from '../src/player/Player.js';
import { Manager } from '../src/entities/Manager.js';
import { World, FLOORS } from '../src/world/World.js';
import { FLOOR_1 } from '../src/world/layouts/floor1.js';

const SPOTS = [
  { id: 'hide-0', kind: 'desk', x: 4, z: 4 },
  { id: 'hide-1', kind: 'rack', x: 20, z: 4 },
];

function makeHiding() {
  const hiding = new Hiding();
  hiding.setSpots(SPOTS);
  return hiding;
}

describe('hiding spots', () => {
  it('finds the spot in reach and nothing outside it', () => {
    const hiding = makeHiding();
    expect(CONFIG.hiding.reach).toBe(2.2);
    expect(hiding.nearest({ x: 4, z: 5.5 }, 2).id).toBe('hide-0');
    expect(hiding.nearest({ x: 4, z: 8 }, 2)).toBeNull();
  });

  it('enters a spot and leaves it again', () => {
    const hiding = makeHiding();
    expect(hiding.hidden).toBe(false);
    hiding.enter(SPOTS[0], 2);
    expect(hiding.hidden).toBe(true);
    expect(hiding.spot.id).toBe('hide-0');
    hiding.leave();
    expect(hiding.hidden).toBe(false);
    expect(hiding.spot).toBeNull();
  });

  it('remembers the spot used for the rest of the floor, and not across floors', () => {
    const hiding = makeHiding();
    hiding.enter(SPOTS[1], 2);
    hiding.leave();
    // Both spots are out of reach; walk up to the other one on the same floor.
    expect(hiding.nearest({ x: 20, z: 4.5 }, 2).id).toBe('hide-1');
    // A spot remembered on floor 2 is not used on floor 3.
    expect(hiding.nearest({ x: 4, z: 4.5 }, 3).id).toBe('hide-0');
  });

  it('prefers the remembered spot when two are in reach', () => {
    const hiding = new Hiding();
    hiding.setSpots([
      { id: 'hide-0', kind: 'desk', x: 4, z: 4 },
      { id: 'hide-1', kind: 'rack', x: 5, z: 4 },
    ]);
    hiding.enter({ id: 'hide-0' }, 2);
    hiding.leave();
    // Standing between them: the remembered spot wins over the nearer one.
    expect(hiding.nearest({ x: 4.9, z: 4 }, 2).id).toBe('hide-0');
  });

  it('a noise within 2 m of a spot gives that spot away', () => {
    const hiding = makeHiding();
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    expect(CONFIG.hiding.revealRadius).toBe(2);

    noise.emit(6, 4, 6); // exactly 2 m from hide-0
    expect(hiding.revealedBy(noise).id).toBe('hide-0');

    const far = new NoiseField(CONFIG.noise.decayPerSecond);
    far.emit(6, 4, 6.1); // 2.1 m away
    expect(hiding.revealedBy(far)).toBeNull();
  });

  it('a decayed noise reveals nothing', () => {
    const hiding = makeHiding();
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    noise.emit(4, 4, 4);
    noise.decay(10);
    expect(noise.level).toBe(0);
    expect(hiding.revealedBy(noise)).toBeNull();
  });

  it('every floor carries the hiding spots its layout meta marks', () => {
    const scene = new THREE.Scene();
    for (const n of [2, 3, 4, 5]) {
      const entry = FLOORS[n];
      const world = new World(scene, entry.map, { lift: entry.lift, task: entry.task, hides: entry.hides });
      expect(world.hideSpots.length, `floor ${n}`).toBe(entry.hides.length);
      for (const spot of world.hideSpots) expect(['desk', 'rack']).toContain(spot.kind);
      world.dispose();
    }
  });
});

describe('hiding: the player', () => {
  it('cannot move, makes no noise, and the camera drops to the spot height', () => {
    const scene = new THREE.Scene();
    const player = new Player(scene, { x: 4, z: 4 });
    const input = { moveAxis: { forward: 1, strafe: 0 }, crouching: false, sprinting: false };
    const before = player.position.clone();

    player.hide();
    expect(player.camera.position.y).toBe(CONFIG.hiding.cameraHeight);
    for (let i = 0; i < 60; i++) player.update(1 / 60, input, FLOOR_1);
    expect(player.position.x).toBe(before.x);
    expect(player.position.z).toBe(before.z);
    expect(player.noiseRadius).toBe(0);

    player.unhide();
    expect(player.camera.position.y).toBe(CONFIG.player.eyeHeight);
    player.update(1 / 60, input, FLOOR_1);
    expect(player.noiseRadius).toBe(CONFIG.noise.walk);
  });
});

describe('hiding: the Manager cannot see you', () => {
  const waypoints = [new THREE.Vector3(5, 0, 19), new THREE.Vector3(41, 0, 19)];

  function managerAndPlayer() {
    const scene = new THREE.Scene();
    const manager = new Manager(scene, waypoints, FLOOR_1);
    manager.position.set(5, 0, 19);
    manager.facingYaw = Math.PI / 2; // looking east, straight at the player
    const player = { position: new THREE.Vector3(7, 0, 19), hidden: false };
    return { manager, player };
  }

  it('sees a standing player 2 m ahead, and not a hidden one', () => {
    const { manager, player } = managerAndPlayer();
    expect(manager.canSee(player, false)).toBe(true);
    expect(manager.canSee(player, true)).toBe(true);
    player.hidden = true;
    expect(manager.canSee(player, false)).toBe(false);
    expect(manager.canSee(player, true)).toBe(false);
  });

  it('does not chase a hidden player standing right in front of him', () => {
    const { manager, player } = managerAndPlayer();
    player.hidden = true;
    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    for (let i = 0; i < 30; i++) manager.update(1 / 60, player, noise, { torchOn: true });
    expect(manager.state).toBe('patrol');
  });

  it('cannot catch a hidden player, even standing on top of him', () => {
    const { manager, player } = managerAndPlayer();
    player.position.copy(manager.position);
    player.hidden = true;
    const caught = manager.update(1 / 60, player, new NoiseField(14), { torchOn: true });
    expect(caught).toBe(false);
  });

  it('walks to a spot a noise gave away and looks inside it', () => {
    const { manager, player } = managerAndPlayer();
    player.hidden = true;
    manager.checkSpot({ x: 7, z: 19 });
    expect(manager.state).toBe('investigate');
    expect(manager.checking).toBe(true);

    const noise = new NoiseField(CONFIG.noise.decayPerSecond);
    // One second: he has walked the 2 m to the spot and started looking inside.
    for (let i = 0; i < 60; i++) manager.update(1 / 60, player, noise, { torchOn: false });
    expect(manager.position.x).toBeCloseTo(7, 0);
    expect(manager.lookTimer).toBeGreaterThan(0);
    expect(manager.state).toBe('investigate');

    // Then the look ends and he goes back to the patrol.
    for (let i = 0; i < 240; i++) manager.update(1 / 60, player, noise, { torchOn: false });
    expect(manager.checking).toBe(false);
    expect(manager.state).toBe('patrol');
  });
});
