import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { moveWithCollision } from '../world/Collision.js';

export class Player {
  constructor(scene, spawn) {
    this.position = new THREE.Vector3(spawn.x, 0, spawn.z);
    this.spawn = { x: spawn.x, z: spawn.z };
    this.yaw = Math.PI;
    this.pitch = 0;
    this.crouching = false;
    this.noiseRadius = 0;
    // True while the player is inside a hiding spot: no movement, no noise.
    this.hidden = false;
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 200);
    this.camera.rotation.order = 'YXZ';
    this.syncCamera();
    scene.add(this.camera);
  }

  applyMouse(yawDelta, pitchDelta) {
    const s = CONFIG.player.mouseSensitivity;
    this.yaw -= yawDelta * s;
    this.pitch -= pitchDelta * s;
    this.pitch = Math.max(-CONFIG.player.pitchLimit, Math.min(CONFIG.player.pitchLimit, this.pitch));
  }

  update(dt, input, grid) {
    const { forward, strafe } = input.moveAxis;
    this.crouching = input.crouching;
    const moving = forward !== 0 || strafe !== 0;

    // Hidden is the one place you cannot walk out of: E leaves the spot.
    if (this.hidden) {
      this.noiseRadius = 0;
      this.syncCamera();
      return;
    }

    let speed = CONFIG.player.walkSpeed;
    if (this.crouching) speed = CONFIG.player.crouchSpeed;
    else if (input.sprinting) speed = CONFIG.player.sprintSpeed;

    if (moving) {
      const len = Math.hypot(forward, strafe) || 1;
      const f = forward / len;
      const s = strafe / len;
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const dx = (-sin * f + cos * s) * speed * dt;
      const dz = (-cos * f - sin * s) * speed * dt;
      moveWithCollision(grid, CONFIG.cell, this.position, dx, dz, CONFIG.player.radius);
    }

    this.noiseRadius = moving ? (this.crouching ? CONFIG.noise.crouch : input.sprinting ? CONFIG.noise.sprint : CONFIG.noise.walk) : 0;
    this.syncCamera();
  }

  syncCamera() {
    const eye = this.hidden
      ? CONFIG.hiding.cameraHeight
      : this.crouching
        ? CONFIG.player.crouchEyeHeight
        : CONFIG.player.eyeHeight;
    this.camera.position.set(this.position.x, eye, this.position.z);
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
  }

  /**
   * Get into a hiding spot: the camera drops to the spot's height and the
   * player stops where they are.
   */
  hide() {
    this.hidden = true;
    this.noiseRadius = 0;
    this.syncCamera();
  }

  /** Come out of the hiding spot. */
  unhide() {
    this.hidden = false;
    this.syncCamera();
  }

  /**
   * Put the player on a spot — a new floor, the lift — and make it the place
   * they wake up if the Manager catches them.
   * @param {number} x
   * @param {number} z
   * @param {number} [yaw]
   */
  placeAt(x, z, yaw = Math.PI) {
    this.spawn = { x, z };
    this.position.set(x, 0, z);
    this.yaw = yaw;
    this.pitch = 0;
    this.noiseRadius = 0;
    this.crouching = false;
    this.hidden = false;
    this.syncCamera();
  }

  respawn() {
    this.position.set(this.spawn.x, 0, this.spawn.z);
    this.yaw = Math.PI;
    this.pitch = 0;
    this.hidden = false;
    this.syncCamera();
  }
}
