import * as THREE from 'three';
import { CONFIG } from '../config.js';

/**
 * The lamp level for a clock time: the book's dim table, interpolated between
 * its rows. 100 percent at 8:14 pm, 80 at 10:30 pm, 60 at midnight, 45 at 2 am,
 * 30 at 4 am - and it stays at 30 to 9 am.
 * @param {number} minutes clock minutes since midnight
 * @returns {number} 0..1
 */
export function dimLevel(minutes) {
  const table = CONFIG.lighting.dimTable;
  if (minutes <= table[0].minutes) return table[0].level;
  for (let i = 1; i < table.length; i++) {
    const a = table[i - 1];
    const b = table[i];
    if (minutes <= b.minutes) {
      const t = (minutes - a.minutes) / (b.minutes - a.minutes);
      return a.level + (b.level - a.level) * t;
    }
  }
  return table[table.length - 1].level;
}

export class Lighting {
  /**
   * @param {THREE.Scene} scene
   * @param {{reduceFlicker?: boolean}} [options] reduceFlicker: the reduce
   *        flicker option (audit A-05) - the lamps hold a steady level instead
   *        of the sine-pair flicker. Game sets it from the settings store.
   */
  constructor(scene, { reduceFlicker = false } = {}) {
    const cfg = CONFIG.lighting;
    this.scene = scene;
    this.hemi = new THREE.HemisphereLight(0x8899aa, 0x0a0c10, cfg.hemiBase);
    scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0x404a56, cfg.ambientBase);
    scene.add(this.ambient);
    this.lamps = [];
    this.flickerTime = 0;
    this.level = 1;
    /** A-05: with this on the flicker is dropped; only the clock's dim is left. */
    this.reduceFlicker = Boolean(reduceFlicker);
  }

  /**
   * The reduce flicker option (audit A-05).
   * @param {boolean} on true = steady lamps, no flicker
   */
  setReduceFlicker(on) {
    this.reduceFlicker = Boolean(on);
  }

  addLamp(x, z, intensity = 45, distance = 18, decay = 2) {
    const lamp = new THREE.PointLight(0xffe2b0, intensity, distance, decay);
    lamp.position.set(x, 2.7, z);
    this.scene.add(lamp);
    this.lamps.push({ light: lamp, base: intensity, seed: Math.random() * 100 });
  }

  /**
   * Dim the floor for the clock's time, with the sine-pair flicker on top.
   *
   * With reduce flicker on (audit A-05) the sine pair is not applied: the lamp
   * holds cfg.flickerBase, which is the flicker's own mean, so the room keeps
   * the brightness it averages and the clock's smooth dim is the only change
   * left on screen.
   * @param {number} dt seconds
   * @param {number} minutes clock minutes since midnight (Clock.minutes)
   */
  update(dt, minutes) {
    const cfg = CONFIG.lighting;
    this.flickerTime += dt;
    this.level = dimLevel(minutes);
    for (const lamp of this.lamps) {
      let factor = cfg.flickerBase;
      if (!this.reduceFlicker) {
        const phase = this.flickerTime * cfg.flickerRate + lamp.seed;
        factor = cfg.flickerBase
          + cfg.flickerDepth * Math.sin(phase) * Math.sin(phase * 0.37);
      }
      lamp.light.intensity = lamp.base * factor * this.level;
    }
    this.hemi.intensity = cfg.hemiBase * this.level;
    this.ambient.intensity = cfg.ambientBase * this.level;
  }
}
