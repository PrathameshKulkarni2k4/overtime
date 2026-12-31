import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { moveWithCollision } from '../world/Collision.js';

const STATE = { PATROL: 'patrol', INVESTIGATE: 'investigate', CHASE: 'chase' };

export class Manager {
  constructor(scene, waypoints, grid) {
    this.grid = grid;
    this.waypoints = waypoints;
    this.index = 0;
    this.position = waypoints[0].clone();
    this.state = STATE.PATROL;
    this.target = waypoints[0].clone();
    this.graceTimer = 0;
    this.mesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.35, 1.1, 4, 8),
      new THREE.MeshStandardMaterial({ color: 0x8a2f2f, roughness: 0.7, emissive: 0x220000 }),
    );
    this.mesh.position.set(this.position.x, 0.9, this.position.z);
    scene.add(this.mesh);
  }

  /**
   * Stand still for a moment (after a catch), then resume the patrol.
   * @param {number} seconds
   */
  startGrace(seconds) {
    this.graceTimer = seconds;
  }

  update(dt, player, noise) {
    if (this.graceTimer > 0) {
      this.graceTimer -= dt;
      return false;
    }

    const distToPlayer = Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);

    if (distToPlayer < CONFIG.manager.alertDistance && noise.heardAt(this.position.x, this.position.z)) {
      this.state = STATE.CHASE;
      this.target.set(player.position.x, 0, player.position.z);
    } else if (this.state === STATE.CHASE) {
      this.state = STATE.PATROL;
      this.target.copy(this.waypoints[this.index]);
    } else if (noise.heardAt(this.position.x, this.position.z) && this.state === STATE.PATROL) {
      this.state = STATE.INVESTIGATE;
      this.target.set(noise.origin.x, 0, noise.origin.z);
    }

    const speed = this.state === STATE.CHASE
      ? CONFIG.manager.chaseSpeed
      : this.state === STATE.INVESTIGATE
        ? CONFIG.manager.investigateSpeed
        : CONFIG.manager.patrolSpeed;

    const dx = this.target.x - this.position.x;
    const dz = this.target.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.1) {
      moveWithCollision(this.grid, CONFIG.cell, this.position, (dx / dist) * speed * dt, (dz / dist) * speed * dt, 0.35);
    }

    if (this.state === STATE.PATROL && dist < 0.4) {
      this.index = (this.index + 1) % this.waypoints.length;
      this.target.copy(this.waypoints[this.index]);
    } else if (this.state === STATE.INVESTIGATE && dist < 0.4) {
      this.state = STATE.PATROL;
      this.target.copy(this.waypoints[this.index]);
    }

    this.mesh.position.set(this.position.x, 0.9, this.position.z);
    this.mesh.rotation.y = Math.atan2(dx, dz);

    return distToPlayer < CONFIG.manager.catchDistance;
  }
}
