export class NoiseField {
  constructor(decayPerSecond) {
    this.decayPerSecond = decayPerSecond;
    this.level = 0;
    this.origin = { x: 0, z: 0 };
  }

  emit(radius, x, z) {
    if (radius <= this.level) return;
    this.level = radius;
    this.origin = { x, z };
  }

  decay(dt) {
    this.level = Math.max(0, this.level - this.decayPerSecond * dt);
  }

  heardAt(x, z) {
    if (this.level <= 0) return false;
    const dx = x - this.origin.x;
    const dz = z - this.origin.z;
    return Math.hypot(dx, dz) <= this.level;
  }
}
