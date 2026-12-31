/**
 * The fog thickens with the clock.
 *
 * A pure function of clock progress, so it can be checked without a scene:
 * 0 at 8:14 pm is the base density, 1 at 9:00 am is the maximum, linear
 * between. The effects layer writes the result into `scene.fog.density` when
 * the scene has a fog; a strength of 0 or a disabled layer leaves the fog alone.
 */

/**
 * @param {number} progress clock progress, 0..1 (Clock.progress)
 * @param {{baseDensity:number, maxDensity:number, strength?:number}} cfg
 * @returns {number} the fog density for that moment
 */
export function fogDensity(progress, cfg) {
  const t = Math.min(1, Math.max(0, typeof progress === 'number' && Number.isFinite(progress) ? progress : 0));
  const strength = typeof cfg.strength === 'number' ? Math.max(0, cfg.strength) : 1;
  const base = cfg.baseDensity;
  const top = base + (cfg.maxDensity - base) * strength;
  return base + (top - base) * t;
}
