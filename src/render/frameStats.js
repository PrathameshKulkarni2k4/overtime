/**
 * The frame-time readout: a rolling average of the frame delta, the frame
 * budget and the draw-call count, so the pause screen can show what the frame
 * actually costs instead of a guess.
 *
 * The numbers come from CONFIG.render: frameBudgetMs (16.6 ms at 1080p),
 * drawCallBudget (120 per floor) and frameSamples (how many frames the
 * average runs over).
 */

/**
 * @param {object} [cfg] CONFIG.render
 */
export function createFrameTimer(cfg = CONFIG.render) {
  const samples = Math.max(1, Math.round(cfg.frameSamples));
  const ring = new Float64Array(samples);
  let count = 0;
  let index = 0;
  let sum = 0;
  let drawCalls = 0;

  const timer = {
    /** @param {number} dtSeconds the frame's delta, in seconds */
    push(dtSeconds) {
      const ms = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds * 1000 : 0;
      if (count === samples) sum -= ring[index];
      else count += 1;
      ring[index] = ms;
      sum += ms;
      index = (index + 1) % samples;
      return timer;
    },

    /** Remember this frame's draw calls (renderer.info.render.calls). */
    setDrawCalls(calls) {
      drawCalls = Number.isFinite(calls) ? calls : 0;
      return timer;
    },

    /** Frames in the average so far. */
    get frames() {
      return count;
    },

    /** The average frame time in ms over the last frameSamples frames. */
    get frameMs() {
      return count === 0 ? 0 : sum / count;
    },

    /** Frames per second from the same average. */
    get fps() {
      const ms = timer.frameMs;
      return ms > 0 ? 1000 / ms : 0;
    },

    get drawCalls() {
      return drawCalls;
    },

    get budgetMs() {
      return cfg.frameBudgetMs;
    },

    get withinBudget() {
      return timer.frameMs > 0 && timer.frameMs <= cfg.frameBudgetMs;
    },

    reset() {
      ring.fill(0);
      count = 0;
      index = 0;
      sum = 0;
      drawCalls = 0;
      return timer;
    },

    /**
     * Everything the pause screen shows, rounded for display.
     * @returns {{frameMs:number, fps:number, budgetMs:number, drawCalls:number, drawCallBudget:number, withinBudget:boolean}}
     */
    readout() {
      return {
        frameMs: Math.round(timer.frameMs * 10) / 10,
        fps: Math.round(timer.fps),
        budgetMs: cfg.frameBudgetMs,
        drawCalls,
        drawCallBudget: cfg.drawCallBudget,
        withinBudget: timer.withinBudget,
      };
    },
  };

  return timer;
}
