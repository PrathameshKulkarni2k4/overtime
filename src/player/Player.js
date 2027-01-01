import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { moveWithCollision } from '../world/Collision.js';

/** Head bob: the camera dip at 100 % head bob, in metres (3.5 cm). */
const BOB_AMPLITUDE = 0.035;
/** How far you walk for one step - and so for one dip of the bob, in metres. */
const STRIDE = 1.4;
/** How fast the camera settles back to the eye height when you stop, per second. */
const BOB_SETTLE = 12;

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
    /** A-04: the head bob amount, 0..1, from the headBob option (0 % = none). */
    this.headBob = 1;
    this.bobPhase = 0;
    this.bobOffset = 0;
    /** True on the frame a footstep lands; Game plays the cue. */
    this.stepped = false;
    this.stepDistance = 0;
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 200);
    this.camera.rotation.order = 'YXZ';
    this.syncCamera();
    scene.add(this.camera);
  }

  /**
   * A-04: the head bob amount, from the headBob option. 0 is no bob at all.
   * @param {number} percent 0..100
   */
  setHeadBob(percent) {
    const p = Number(percent);
    this.headBob = Number.isFinite(p) ? Math.max(0, Math.min(1, p / 100)) : 1;
    if (this.headBob === 0) this.bobOffset = 0;
  }

  applyMouse(yawDelta, pitchDelta) {
    const s = CONFIG.player.mouseSensitivity;
    this.yaw -= yawDelta * s;
    this.pitch -= pitchDelta * s;
    this.pitch = Math.max(-CONFIG.player.pitchLimit, Math.min(CONFIG.player.pitchLimit, this.pitch));
  }

  update(dt, input, grid, blocked = null) {
    const { forward, strafe } = input.moveAxis;
    this.crouching = input.crouching;
    const moving = forward !== 0 || strafe !== 0;
    this.stepped = false;

    // Hidden is the one place you cannot walk out of: E leaves the spot.
    if (this.hidden) {
      this.noiseRadius = 0;
      this.resetBob();
      this.syncCamera();
      return;
    }

    let speed = CONFIG.player.walkSpeed;
    if (this.crouching) speed = CONFIG.player.crouchSpeed;
    else if (input.sprinting) speed = CONFIG.player.sprintSpeed;

    let walked = 0;
    if (moving) {
      const len = Math.hypot(forward, strafe) || 1;
      const f = forward / len;
      const s = strafe / len;
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const dx = (-sin * f + cos * s) * speed * dt;
      const dz = (-cos * f - sin * s) * speed * dt;
      const fromX = this.position.x;
      const fromZ = this.position.z;
      moveWithCollision(grid, CONFIG.cell, this.position, dx, dz, CONFIG.player.radius, blocked);
      // What the collision actually let through: walking into a wall is not a step.
      walked = Math.hypot(this.position.x - fromX, this.position.z - fromZ);
    }

    this.noiseRadius = moving ? (this.crouching ? CONFIG.noise.crouch : input.sprinting ? CONFIG.noise.sprint : CONFIG.noise.walk) : 0;
    this.advanceBob(walked, dt);
    this.syncCamera();
  }

  /**
   * Advance the head bob and the footstep cadence by the distance walked this
   * frame. Standing still settles the camera back to the eye height.
   * @param {number} walked metres actually moved this frame
   * @param {number} dt seconds
   */
  advanceBob(walked, dt) {
    const amplitude = BOB_AMPLITUDE * this.headBob * (this.crouching ? 0.6 : 1);
    if (walked > 0) {
      this.bobPhase += (walked / STRIDE) * Math.PI * 2;
      this.bobOffset = Math.sin(this.bobPhase) * amplitude;
      this.stepDistance += walked;
      if (this.stepDistance >= STRIDE) {
        this.stepDistance -= STRIDE;
        this.stepped = true;
      }
      return;
    }
    // Standing still: the camera settles back to the eye height, and the bob
    // starts from the top of the next step.
    if (amplitude === 0 || this.bobOffset === 0) {
      this.bobOffset = 0;
      this.bobPhase = 0;
      return;
    }
    this.bobOffset *= Math.exp(-Math.max(0, dt) * BOB_SETTLE);
    if (Math.abs(this.bobOffset) < 1e-4) {
      this.bobOffset = 0;
      this.bobPhase = 0;
    }
  }

  /** Put the camera back at the eye height and the bob back to rest. */
  resetBob() {
    this.bobPhase = 0;
    this.bobOffset = 0;
    this.stepDistance = 0;
  }

  syncCamera() {
    const eye = this.hidden
      ? CONFIG.hiding.cameraHeight
      : this.crouching
        ? CONFIG.player.crouchEyeHeight
        : CONFIG.player.eyeHeight;
    // A-04: the bob rides on the eye height, so 0 % head bob is exactly the eye.
    this.camera.position.set(this.position.x, eye + this.bobOffset, this.position.z);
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
    this.resetBob();
    this.syncCamera();
  }

  /** Come out of the hiding spot. */
  unhide() {
    this.hidden = false;
    this.resetBob();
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
    this.resetBob();
    this.syncCamera();
  }

  respawn() {
    this.position.set(this.spawn.x, 0, this.spawn.z);
    this.yaw = Math.PI;
    this.pitch = 0;
    this.hidden = false;
    this.resetBob();
    this.syncCamera();
  }
}
