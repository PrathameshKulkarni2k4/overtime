import * as THREE from 'three';

export class Lighting {
  constructor(scene) {
    this.scene = scene;
    this.hemi = new THREE.HemisphereLight(0x8899aa, 0x0a0c10, 0.6);
    scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0x404a56, 0.5);
    scene.add(this.ambient);
    this.lamps = [];
    this.flickerTime = 0;
  }

  addLamp(x, z, intensity = 45, distance = 18) {
    const lamp = new THREE.PointLight(0xffe2b0, intensity, distance, 2);
    lamp.position.set(x, 2.7, z);
    this.scene.add(lamp);
    this.lamps.push({ light: lamp, base: intensity, seed: Math.random() * 100 });
  }

  update(dt, progress) {
    this.flickerTime += dt;
    for (const lamp of this.lamps) {
      const phase = this.flickerTime * 7 + lamp.seed;
      const flicker = 0.85 + 0.15 * Math.sin(phase) * Math.sin(phase * 0.37);
      const wear = 1 - progress * 0.7;
      lamp.light.intensity = lamp.base * flicker * wear;
    }
    this.hemi.intensity = 0.6 * (1 - progress * 0.8);
    this.ambient.intensity = 0.5 * (1 - progress * 0.8);
  }
}
