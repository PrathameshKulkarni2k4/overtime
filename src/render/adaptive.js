/**
 * Adaptive boot quality (the M4 fix for the slow first frame loop).
 *
 * The quality presets existed at v0.5.0 but nothing ever chose one: the game
 * booted at CONFIG.render.quality = 'medium' on every machine, so a software
 * renderer (SwiftShader in the cloud browser, llvmpipe on a headless box) drew
 * the full post chain at full resolution and the main thread never got back to
 * the click handler on the title screen.
 *
 * Two rules, both numbers in CONFIG.render:
 *
 *   1. software renderer  - the GL renderer string names SwiftShader, llvmpipe
 *                           or a Mesa offscreen driver: boot at adaptive.dropTo
 *                           straight away. No measurement: a software rasteriser
 *                           cannot hold 16.6 ms and 30 frames of it take half a
 *                           minute to find that out.
 *   2. measured frame time - the median of the first adaptive.sampleFrames
 *                           frame deltas is over CONFIG.render.frameBudgetMs:
 *                           drop to adaptive.dropTo. The median and not the mean,
 *                           because the first frames of a run carry the shader
 *                           compile and one 400 ms hitch must not condemn a GPU.
 *
 * The switch is one way and one time: once the game has decided, it stays
 * decided, and a preset the player chose (the settings store's 'quality' key,
 * or ?quality= in the URL) is never overridden.
 *
 * Nothing here touches the DOM or a GL context: the renderer's name is passed
 * in as a string, so the whole rule is testable in node.
 */
import { CONFIG } from '../config.js';

/** Renderer strings that mean "there is no GPU here". */
export const SOFTWARE_RENDERER_PATTERN =
  /swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen|microsoft basic/i;

/**
 * Does this GL renderer string name a software rasteriser?
 * @param {unknown} rendererName the UNMASKED_RENDERER_WEBGL string
 * @returns {boolean}
 */
export function isSoftwareRenderer(rendererName) {
  if (typeof rendererName !== 'string' || rendererName.length === 0) return false;
  return SOFTWARE_RENDERER_PATTERN.test(rendererName);
}

/**
 * The adaptive quality rule.
 *
 * @param {object} [options]
 * @param {object} [options.cfg] CONFIG.render
 * @param {string} [options.from] the preset the game booted at
 * @returns {{push: (dtSeconds:number)=>string|null, readonly decided:boolean,
 *           readonly frames:number, readonly medianMs:number,
 *           readonly samples:number, readonly budgetMs:number, readonly dropTo:string}}
 */
export function createAdaptiveQuality({ cfg = CONFIG.render, from } = {}) {
  const adaptive = cfg.adaptive || {};
  const budgetMs = cfg.frameBudgetMs;
  const dropTo = typeof adaptive.dropTo === 'string' ? adaptive.dropTo : 'low';
  const samples = Math.max(1, Math.round(Number(adaptive.sampleFrames) || 0) || 1);
  const booted = typeof from === 'string' ? from : cfg.quality;

  /** @type {number[]} */
  const times = [];
  let decided = false;

  const median = () => {
    if (times.length === 0) return 0;
    const sorted = [...times].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  };

  const api = {
    /**
     * Feed one frame delta. Returns the preset to switch to on the frame the
     * decision is made, and null on every other call.
     * @param {number} dtSeconds the frame delta the loop handed to render()
     * @returns {string|null}
     */
    push(dtSeconds) {
      if (decided) return null;
      const ms = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds * 1000 : 0;
      if (ms <= 0) return null; // a zero or nonsense delta says nothing about the frame

      times.push(ms);
      if (times.length < samples) return null;

      decided = true;
      if (median() <= budgetMs) return null;
      if (booted === dropTo) return null;
      return dropTo;
    },

    /** True once the samples are in and the decision is made. */
    get decided() {
      return decided;
    },

    /** Frames measured so far. */
    get frames() {
      return times.length;
    },

    /** The median frame time of the samples, in ms. */
    get medianMs() {
      return median();
    },

    /** How many frames the rule measures before it decides. */
    get samples() {
      return samples;
    },

    /** The budget the median is measured against, in ms. */
    get budgetMs() {
      return budgetMs;
    },

    /** The preset a slow machine drops to. */
    get dropTo() {
      return dropTo;
    },
  };

  return api;
}

/**
 * Which preset the game should boot at, before any frame is drawn.
 *
 * The order is: a ?quality= URL parameter (the player or a test asked for it
 * by name), then the settings store's 'quality' key when the store has one,
 * then CONFIG.render.quality. The software-renderer rule is applied by
 * bootQuality(), not here.
 *
 * @param {{settings?: object|null, cfg?: object, search?: string}} [options]
 * @returns {{name: string, forced: boolean}}
 *   forced: true when the name came from the URL, so the adaptive rule must
 *   leave it alone.
 */
export function bootQuality({ settings = null, cfg = CONFIG.render, search = '' } = {}) {
  const url = qualityFromSearch(search);
  if (url) return { name: url, forced: true };

  const configured = typeof cfg.quality === 'string' && cfg.presets && cfg.presets[cfg.quality]
    ? cfg.quality
    : 'medium';

  const fromStore =
    settings && typeof settings.get === 'function' ? settings.get('quality') : undefined;
  if (typeof fromStore === 'string' && cfg.presets && cfg.presets[fromStore]) {
    // The settings store has a 'quality' key with a default, so a value equal
    // to the config default is not a choice the player made: it must not
    // switch the adaptive rule off, or a slow machine would never drop.
    return { name: fromStore, forced: fromStore !== configured };
  }

  return { name: configured, forced: false };
}

/**
 * The quality name in a query string, e.g. '?quality=low' -> 'low'. Null when
 * the parameter is missing or names a preset that does not exist.
 * @param {unknown} search window.location.search
 * @param {object} [cfg] CONFIG.render
 * @returns {string|null}
 */
export function qualityFromSearch(search, cfg = CONFIG.render) {
  if (typeof search !== 'string' || search.length === 0) return null;
  const match = /[?&]quality=([a-z]+)/i.exec(search);
  if (!match) return null;
  const name = match[1].toLowerCase();
  return cfg.presets && cfg.presets[name] ? name : null;
}

/**
 * The whole boot decision, in one call: the software-renderer rule on top of
 * bootQuality().
 *
 * @param {{settings?: object|null, cfg?: object, search?: string,
 *          rendererName?: string}} [options]
 * @returns {{name: string, forced: boolean, reason: string}}
 *   reason: 'url' | 'settings' | 'software-renderer' | 'config'
 */
export function chooseBootQuality({
  settings = null,
  cfg = CONFIG.render,
  search = '',
  rendererName = '',
} = {}) {
  const boot = bootQuality({ settings, cfg, search });
  if (boot.forced) {
    return { ...boot, reason: qualityFromSearch(search) ? 'url' : 'settings' };
  }

  const adaptive = cfg.adaptive || {};
  if (adaptive.softwareRenderer !== false && isSoftwareRenderer(rendererName)) {
    const dropTo = typeof adaptive.dropTo === 'string' ? adaptive.dropTo : 'low';
    if (cfg.presets && cfg.presets[dropTo] && boot.name !== dropTo) {
      return { name: dropTo, forced: false, reason: 'software-renderer' };
    }
  }

  return { ...boot, reason: 'config' };
}
