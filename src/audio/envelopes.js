/**
 * Envelope maths — pure, no Web Audio, so it is testable in node and reused by
 * the voices (which hand the sampled curve to setValueCurveAtTime).
 */

/**
 * A short attack then a falling curve to zero.
 * @param {number} t seconds since the sound started
 * @param {number} duration seconds the sound lasts
 * @param {{attack?: number, curve?: number}} [opts] attack seconds; curve >1 falls faster
 * @returns {number} 0..1
 */
export function attackDecay(t, duration, opts = {}) {
  if (!(duration > 0)) return 0;
  if (!(t > 0) || t >= duration) return 0;
  const attack = Math.min(opts.attack ?? 0.004, duration * 0.5);
  if (t < attack) return t / attack;
  const span = duration - attack;
  if (span <= 0) return 0;
  const x = (t - attack) / span;
  return Math.pow(1 - x, opts.curve ?? 3);
}

/**
 * Sample an envelope into a curve for AudioParam.setValueCurveAtTime.
 * Starts at 0, peaks at 1 and ends at 0, so the curve never clicks.
 * @param {number} duration seconds
 * @param {{attack?: number, curve?: number}} [opts]
 * @param {number} [rate] samples per second
 * @returns {Float32Array}
 */
export function sampleEnvelope(duration, opts = {}, rate = 200) {
  const steps = Math.max(2, Math.ceil(duration * rate));
  const curve = new Float32Array(steps + 1);
  for (let i = 0; i <= steps; i += 1) {
    curve[i] = attackDecay((i / steps) * duration, duration, opts);
  }
  return curve;
}
