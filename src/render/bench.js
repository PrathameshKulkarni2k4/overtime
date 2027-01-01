/**
 * A short scripted benchmark, so the 60 fps check is one number instead of a
 * guess. Run the game with ?bench=10 (seconds): the camera sweeps the room and
 * the frame deltas are collected; the pause card shows the median and the 95th
 * percentile of that window.
 *
 * Pure maths, no DOM: the caller feeds the frame deltas.
 */

/**
 * @param {{seconds?: number, cfg?: object}} [options]
 */
export function createBench({ seconds = 10 } = {}) {
  const windowSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 10;
  /** @type {number[]} */
  const times = [];
  let elapsed = 0;
  let done = false;

  return {
    /** Feed one frame delta (seconds). Returns true on the frame the window closes. */
    push(dtSeconds) {
      if (done) return false;
      const ms = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds * 1000 : 0;
      if (ms <= 0) return false;
      times.push(ms);
      elapsed += dtSeconds;
      if (elapsed < windowSeconds) return false;
      done = true;
      return true;
    },

    get done() {
      return done;
    },

    get windowSeconds() {
      return windowSeconds;
    },

    /** The finished measurement, or null while it is still running. */
    result() {
      if (!done || times.length === 0) return null;
      const sorted = [...times].sort((a, b) => a - b);
      const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))];
      const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
      return {
        frames: sorted.length,
        seconds: Math.round(elapsed * 10) / 10,
        medianMs: at(0.5),
        p95Ms: at(0.95),
        maxMs: sorted[sorted.length - 1],
        meanMs: mean,
        fps: mean > 0 ? 1000 / mean : 0,
      };
    },
  };
}

/** One line for the pause card and the console. */
export function formatBench(result) {
  if (!result) return '';
  return `bench ${result.frames} frames in ${result.seconds} s: median ${result.medianMs.toFixed(1)} ms, p95 ${result.p95Ms.toFixed(1)} ms, ${result.fps.toFixed(1)} fps`;
}
