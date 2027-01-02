/**
 * The accessibility options, in one place.
 *
 * Every option is a setting, never a separate mode: one table
 * (SETTINGS_SPEC), one store (createSettings), one place to read a value
 * (settings.get('fov')). Nothing in the UI or in Game keeps its own copy of a
 * value; a value is coerced against its spec on the way in, so a bad
 * localStorage entry or a slider past its end can never reach the game.
 *
 * The numbers are the design book's (chapter 11) and the M3 brief:
 *   mouse sensitivity 0.0008 .. 0.006, default 0.0022
 *   field of view     65 .. 90 degrees, default 72
 *   head bob          0 .. 100 percent
 *   HUD scale         80 .. 140 percent
 *   difficulty        assisted | standard | overtime
 *   quality           low | medium | high, default medium (M5)
 *
 * Q5 adds one more, beside reduceFlicker: reduceMotion, off by default. It is
 * its own switch and not folded into reduceFlicker because the two are two
 * different needs - flicker is about flashing light (photosensitivity), motion
 * is about the screen moving (vestibular). A player who cannot take the caught
 * cut should not have to stop the lamps flickering, and the other way round.
 * Game reads it: with it on, the caught cut and the respawn fade are never
 * raised (Game.triggerVfx). The option table is therefore eleven entries, and
 * tests/ui-options.test.js and tests/ui-controls.test.js pin eleven.
 *
 * The 'quality' key is the one the render pipeline reads: Game subscribes to
 * this store and its applySetting('quality') switches the preset live, and
 * resolveQualityName() in src/render/presets.js reads the same key at boot.
 * The option lives here so the player can change it; the renderer owns what
 * each preset does.
 *
 * Persistence: one JSON object under SETTINGS_STORAGE_KEY in localStorage.
 * Where there is no localStorage (node tests, a private window that refuses
 * storage), the store still works and simply does not persist.
 */
import { STRINGS, fill } from './strings.js';

/** The localStorage key the options are saved under. */
export const SETTINGS_STORAGE_KEY = 'overtime.settings.v1';

/**
 * One entry per option.
 *
 *  kind        'range' | 'checkbox' | 'select' - which input the markup uses
 *  min/max/step  the range, inclusive, for kind 'range'
 *  values      the allowed values, for kind 'select'
 *  default     the value before the player changes anything
 *  labelKey    the string table key for the option's label
 *  formatKey   how the value reads out, for kind 'range'
 *  onKey/offKey  the two words a checkbox reads out as
 *  valueKeys   the word for each value of a select
 *  decimals    digits after the point in the readout
 */
export const SETTINGS_SPEC = {
  mouseSensitivity: {
    kind: 'range',
    min: 0.0008,
    max: 0.006,
    step: 0.0002,
    default: 0.0022,
    decimals: 4,
    labelKey: 'options.mouseSensitivity.label',
    formatKey: 'options.value.plain',
  },
  invertY: {
    kind: 'checkbox',
    default: false,
    labelKey: 'options.invertY.label',
    onKey: 'options.on',
    offKey: 'options.off',
  },
  fov: {
    kind: 'range',
    min: 65,
    max: 90,
    step: 1,
    default: 72,
    decimals: 0,
    labelKey: 'options.fov.label',
    formatKey: 'options.value.degrees',
  },
  headBob: {
    kind: 'range',
    min: 0,
    max: 100,
    step: 5,
    default: 100,
    decimals: 0,
    labelKey: 'options.headBob.label',
    formatKey: 'options.value.percent',
  },
  reduceFlicker: {
    kind: 'checkbox',
    default: false,
    labelKey: 'options.reduceFlicker.label',
    onKey: 'options.on',
    offKey: 'options.off',
  },
  // Q5: one switch for the night's motion - the caught cut and the respawn
  // fade. Read by Game.applySetting('reduceMotion') -> Game.triggerVfx().
  reduceMotion: {
    kind: 'checkbox',
    default: false,
    labelKey: 'options.reduceMotion.label',
    onKey: 'options.on',
    offKey: 'options.off',
  },
  subtitles: {
    kind: 'checkbox',
    default: true,
    labelKey: 'options.subtitles.label',
    onKey: 'options.on',
    offKey: 'options.off',
  },
  hudScale: {
    kind: 'range',
    min: 80,
    max: 140,
    step: 5,
    default: 100,
    decimals: 0,
    labelKey: 'options.hudScale.label',
    formatKey: 'options.value.percent',
  },
  holdToInteract: {
    kind: 'select',
    values: ['hold', 'toggle'],
    default: 'hold',
    labelKey: 'options.holdToInteract.label',
    valueKeys: { hold: 'options.hold', toggle: 'options.toggle' },
  },
  difficulty: {
    kind: 'select',
    values: ['assisted', 'standard', 'overtime'],
    default: 'standard',
    labelKey: 'options.difficulty.label',
    valueKeys: {
      assisted: 'options.difficulty.assisted',
      standard: 'options.difficulty.standard',
      overtime: 'options.difficulty.overtime',
    },
  },
  // M5: the render preset the player can change. The values are the preset
  // names in src/render/presets.js (QUALITY_PRESETS) and must stay in step with
  // them - a value the renderer does not know would fall back to the config.
  quality: {
    kind: 'select',
    values: ['low', 'medium', 'high'],
    default: 'medium',
    labelKey: 'options.quality.label',
    valueKeys: {
      low: 'options.quality.low',
      medium: 'options.quality.medium',
      high: 'options.quality.high',
    },
  },
};

/** The option keys, in the order the options panel lists them. */
export const SETTING_KEYS = Object.keys(SETTINGS_SPEC);

/** A fresh copy of every default, in key order. */
export function defaultSettings() {
  const out = {};
  for (const key of SETTING_KEYS) out[key] = SETTINGS_SPEC[key].default;
  return out;
}

/**
 * Force one raw value - from a slider, a checkbox, or a saved JSON blob - into
 * the shape its spec allows. Anything unusable falls back to the default.
 * @param {string} key
 * @param {unknown} raw
 */
export function coerceSetting(key, raw) {
  const spec = SETTINGS_SPEC[key];
  if (!spec) return undefined;
  if (raw === undefined || raw === null) return spec.default;

  if (spec.kind === 'checkbox') {
    if (typeof raw === 'boolean') return raw;
    if (raw === 'true' || raw === 'on' || raw === 1 || raw === '1') return true;
    if (raw === 'false' || raw === 'off' || raw === 0 || raw === '0') return false;
    return spec.default;
  }

  if (spec.kind === 'select') {
    const value = String(raw);
    return spec.values.includes(value) ? value : spec.default;
  }

  // kind === 'range': clamp into the range, then snap to the step grid.
  const number = Number(raw);
  if (!Number.isFinite(number)) return spec.default;
  const clamped = Math.min(spec.max, Math.max(spec.min, number));
  const step = spec.step ?? 1;
  const snapped = spec.min + Math.round((clamped - spec.min) / step) * step;
  return Number(Math.min(spec.max, Math.max(spec.min, snapped)).toFixed(6));
}

/**
 * How one value reads out on screen: 0.0022, 72°, 100%, On, Standard - the
 * words and the units all come from the string table.
 * @param {string} key
 * @param {unknown} value
 */
export function formatSettingValue(key, value) {
  const spec = SETTINGS_SPEC[key];
  if (!spec) return String(value);
  if (spec.kind === 'checkbox') return STRINGS[value ? spec.onKey : spec.offKey];
  if (spec.kind === 'select') return STRINGS[spec.valueKeys[value]] ?? String(value);
  const number = Number(value);
  const text = spec.decimals > 0 ? number.toFixed(spec.decimals) : String(Math.round(number));
  return fill(STRINGS[spec.formatKey], { value: text });
}

/**
 * Build a settings store.
 *
 * @param {{storage?: {getItem: Function, setItem: Function}}} [options]
 *        storage: where the options persist; defaults to localStorage when the
 *        page has one, and to no persistence at all when it does not.
 */
export function createSettings({ storage } = {}) {
  const store =
    storage ?? (typeof localStorage !== 'undefined' && localStorage ? localStorage : null);
  const values = defaultSettings();
  const listeners = new Set();

  const persist = () => {
    if (!store || typeof store.setItem !== 'function') return;
    try {
      store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(values));
    } catch {
      // A full or blocked storage must never break the pause screen.
    }
  };

  const notify = (key, value) => {
    for (const listener of [...listeners]) {
      try {
        listener(key, value, api);
      } catch {
        // One broken listener must not stop the others.
      }
    }
  };

  // Read what was saved last time, key by key, each one coerced.
  if (store && typeof store.getItem === 'function') {
    try {
      const raw = store.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && typeof saved === 'object') {
          for (const key of SETTING_KEYS) {
            if (Object.prototype.hasOwnProperty.call(saved, key)) {
              values[key] = coerceSetting(key, saved[key]);
            }
          }
        }
      }
    } catch {
      // Corrupt saved options: keep the defaults and carry on.
    }
  }

  const api = {
    /** @param {string} key @returns {unknown} the current value */
    get(key) {
      return values[key];
    },

    /** A copy of every value. */
    all() {
      return { ...values };
    },

    /**
     * Change one option. The value is coerced into its spec first.
     * @returns {unknown} the value that is now stored
     */
    set(key, raw) {
      if (!Object.prototype.hasOwnProperty.call(SETTINGS_SPEC, key)) return undefined;
      const value = coerceSetting(key, raw);
      if (values[key] === value) return value;
      values[key] = value;
      persist();
      notify(key, value);
      return value;
    },

    /** Put every option back to its default and save that. */
    reset() {
      for (const key of SETTING_KEYS) {
        const value = SETTINGS_SPEC[key].default;
        if (values[key] !== value) {
          values[key] = value;
          notify(key, value);
        }
      }
      persist();
      return api.all();
    },

    /**
     * Be told when an option changes: listener(key, value, settings).
     * @returns {Function} unsubscribe
     */
    subscribe(listener) {
      if (typeof listener !== 'function') return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** The number of listeners, so a test can prove unsubscribe works. */
    get listenerCount() {
      return listeners.size;
    },
  };

  return api;
}

/** The one settings store the game uses. */
export const settings = createSettings();

export default settings;
