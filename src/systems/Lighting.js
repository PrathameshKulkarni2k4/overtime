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
  constructor(scene) {
    const cfg = CONFIG.lighting;
    this.scene = scene;
    this.hemi = new THREE.HemisphereLight(0x8899aa, 0x0a0c10, cfg.hemiBase);
    scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0x404a56, cfg.ambientBase);
    scene.add(this.ambient);
    this.lamps = [];
    this.flickerTime = 0;
    this.level = 1;
  }

  addLamp(x, z, intensity = 45, distance = 18) {
    const lamp = new THREE.PointLight(0xffe2b0, intensity, distance, 2);
    lamp.position.set(x, 2.7, z);
    this.scene.add(lamp);
    this.lamps.push({ light: lamp, base: intensity, seed: Math.random() * 100 });
  }

  /**
   * Dim the floor for the clock's time, with the sine-pair flicker on top.
   * @param {number} dt seconds
   * @param {number} minutes clock minutes since midnight (Clock.minutes)
   */
  update(dt, minutes) {
    const cfg = CONFIG.lighting;
    this.flickerTime += dt;
    this.level = dimLevel(minutes);
    for (const lamp of this.lamps) {
      const phase = this.flickerTime * cfg.flickerRate + lamp.seed;
      const flicker = cfg.flickerBase
        + cfg.flickerDepth * Math.sin(phase) * Math.sin(phase * 0.37);
      lamp.light.intensity = lamp.base * flicker * this.level;
    }
    this.hemi.intensity = cfg.hemiBase * this.level;
    this.ambient.intensity = cfg.ambientBase * this.level;
  }
}
