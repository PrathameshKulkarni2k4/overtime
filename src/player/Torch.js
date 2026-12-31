import * as THREE from 'three';
import { CONFIG } from '../config.js';

/**
 * The torch: a spotlight on the camera with a battery that burns down.
 *
 * It starts off with a full cell and CONFIG.torch.spareBatteries spares. Each
 * second on burns CONFIG.torch.drainPerSecond of battery; an empty cell clicks
 * the torch off. Swapping a spare in refills it and is a noise event the caller
 * makes (the swap's radius comes back from swap()).
 */
export class Torch {
  /**
   * @param {THREE.Camera} camera the light rides on the camera
   */
  constructor(camera) {
    const cfg = CONFIG.torch;
    this.camera = camera;
    this.on = false;
    this.battery = cfg.batteryPercent;
    this.spares = cfg.spareBatteries;
    // How many times an empty cell has clicked the torch off, for the audio worker.
    this.clicks = 0;

    this.light = new THREE.SpotLight(
      cfg.color,
      cfg.intensity,
      cfg.range,
      THREE.MathUtils.degToRad(cfg.angleDegrees),
      cfg.penumbra,
      cfg.decay,
    );
    this.light.position.set(0, 0, 0);
    this.light.visible = false;
    // A spotlight shines at its target, which must be in the scene graph too.
    this.light.target.position.set(0, 0, -1);
    camera.add(this.light);
    camera.add(this.light.target);
  }

  /** True while a cell has anything left in it. */
  get hasCharge() {
    return this.battery > 0;
  }

  /** 0..1 of the cell that is in the torch. */
  get charge() {
    return this.battery / CONFIG.torch.batteryPercent;
  }

  /**
   * F: switch the torch on or off. An empty cell cannot be switched on: it
   * clicks instead.
   * @returns {'on'|'off'|'click'} what the torch did
   */
  toggle() {
    if (this.on) {
      this.on = false;
      this.syncLight();
      return 'off';
    }
    if (this.battery <= 0) {
      this.clicks += 1;
      return 'click';
    }
    this.on = true;
    this.syncLight();
    return 'on';
  }

  /**
   * R: put a spare battery in. The torch stays as it was (on stays on).
   * @returns {{noiseRadius: number}|null} the noise the swap makes, or null if there is no spare
   */
  swap() {
    if (this.spares <= 0) return null;
    this.spares -= 1;
    this.battery = CONFIG.torch.batteryPercent;
    return { noiseRadius: CONFIG.torch.swapNoiseRadius };
  }

  /**
   * Burn the battery for one step.
   * @param {number} dt seconds
   * @returns {'click'|null} 'click' on the step the cell empties
   */
  update(dt) {
    if (!this.on) return null;
    this.battery = Math.max(0, this.battery - CONFIG.torch.drainPerSecond * dt);
    if (this.battery <= 0) {
      this.on = false;
      this.syncLight();
      this.clicks += 1;
      return 'click';
    }
    return null;
  }

  /** The light is visible exactly while the torch is on. */
  syncLight() {
    this.light.visible = this.on;
  }
}
