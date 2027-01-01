import * as THREE from 'three';
import { CONFIG } from '../config.js';

/**
 * Hold-to-work interaction. Holds the interact key inside the range of an
 * interactable, makes its noise, draws the progress ring and fires the job.
 */
export class Interact {
  /**
   * @param {THREE.Scene} scene
   * @param {Array<{id:string,x:number,z:number,holdSeconds:number,noiseRadius:number,warmupSeconds:number,dropSeconds:number,pickupNoise:number}>} items
   * @param {import('./NoiseField.js').NoiseField} noise
   */
  constructor(scene, items, noise) {
    this.items = items;
    this.noise = noise;
    this.target = null;
    this.item = null;
    this.timer = 0;
    this.committed = false;
    this.pulseTimer = 0;
    this.onComplete = null;
    this.ring = this.buildRing();
    scene.add(this.ring);
  }

  buildRing() {
    const cfg = CONFIG.interact;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(cfg.ringRadius, cfg.ringTube, 8, 24),
      new THREE.MeshBasicMaterial({ color: cfg.ringColor, transparent: true, opacity: cfg.ringOpacity }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    return ring;
  }

  /**
   * The interactable nearest the player, inside the interact range.
   * @param {{x:number,z:number}} playerPos
   * @returns {object|null} the interactable, or null
   */
  nearest(playerPos) {
    let best = null;
    let bestDist = CONFIG.interact.range;
    for (const item of this.items) {
      // An item that cannot be worked yet (the terminal before the page is
      // printed) takes no target, so no ring grows on it.
      if (item.ready === false) continue;
      const d = Math.hypot(item.x - playerPos.x, item.z - playerPos.z);
      if (d <= bestDist) {
        bestDist = d;
        best = item;
      }
    }
    return best;
  }

  /**
   * Advance the interaction one fixed step.
   * @param {number} dt seconds
   * @param {{playerPos: {x:number,z:number}, holding: boolean}} ctx
   * @returns {object|null} the interactable in range this step
   */
  update(dt, { playerPos, holding }) {
    const target = this.nearest(playerPos);
    this.target = target;

    if (this.committed) {
      this.timer += dt;
      this.runJob();
    } else if (holding && target && (!this.item || this.item.id === target.id)) {
      if (this.item !== target) this.pulseTimer = CONFIG.interact.pulseInterval;
      this.item = target;
      this.timer += dt;
      this.pulseTimer += dt;
      if (this.pulseTimer >= CONFIG.interact.pulseInterval) {
        this.pulseTimer -= CONFIG.interact.pulseInterval;
        this.noise.emit(CONFIG.interact.workNoise, playerPos.x, playerPos.z);
      }
      if (this.timer >= target.warmupSeconds) this.committed = true;
    } else {
      this.item = null;
      this.timer = 0;
      this.pulseTimer = 0;
    }

    this.syncRing();
    return target;
  }

  /** A committed job makes its noise and finishes at its drop time. */
  runJob() {
    const item = this.item;
    if (this.timer < item.holdSeconds) this.noise.emit(item.noiseRadius, item.x, item.z);
    if (this.timer < item.dropSeconds) return;
    this.noise.emit(item.pickupNoise ?? 0, item.x, item.z);
    this.item = null;
    this.timer = 0;
    this.committed = false;
    this.pulseTimer = 0;
    if (this.onComplete) this.onComplete(item);
  }

  syncRing() {
    const working = this.item !== null && this.timer > 0;
    this.ring.visible = working;
    if (!working) return;
    const progress = Math.min(1, this.timer / this.item.holdSeconds);
    this.ring.position.set(this.item.x, CONFIG.interact.ringHeight, this.item.z);
    this.ring.scale.setScalar(Math.max(0.05, progress));
  }

  /** True while a job is being worked on. */
  get working() {
    return this.item !== null && this.timer > 0;
  }

  /** 0..1 through the current job. */
  get progress() {
    if (!this.item) return 0;
    return Math.min(1, this.timer / this.item.holdSeconds);
  }
}
