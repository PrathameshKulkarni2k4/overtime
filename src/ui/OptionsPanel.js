/**
 * The options panel that sits inside the pause screen.
 *
 * The markup in index.html carries one input per option, named by id:
 *   #opt-<key>        the input - <input type="range">, a checkbox, or a <select>
 *   #label-<key>      the option's label, filled from the string table
 *   #value-<key>      the value read out as a word or a number
 *
 * Nothing about an option's range, step or allowed values is written in the
 * markup: it all comes from SETTINGS_SPEC in Settings.js, which is also what
 * the store coerces against. The panel only moves a value between the input
 * and the store, and applies the two options the DOM layer owns itself
 * (HUD scale, and the subtitle line's visibility).
 */
import { STRINGS } from './strings.js';
import {
  SETTINGS_SPEC,
  SETTING_KEYS,
  formatSettingValue,
  settings as defaultSettings,
} from './Settings.js';

export class OptionsPanel {
  /**
   * @param {object} [store] a settings store from Settings.js; the game's own by default
   */
  constructor(store = defaultSettings) {
    this.settings = store;
    /** @type {Map<string, HTMLElement>} */
    this.inputs = new Map();
    this.unsubscribe = null;

    for (const key of SETTING_KEYS) this.bind(key);
    this.apply();

    if (typeof store.subscribe === 'function') {
      this.unsubscribe = store.subscribe((key) => {
        this.render(key);
        this.apply();
      });
    }
  }

  /** Wire one option's input to the store and fill its label. */
  bind(key) {
    const spec = SETTINGS_SPEC[key];
    const input = document.getElementById(`opt-${key}`);
    if (!input || !spec) return;

    const label = document.getElementById(`label-${key}`);
    if (label) label.textContent = STRINGS[spec.labelKey];

    if (spec.kind === 'range') {
      input.min = String(spec.min);
      input.max = String(spec.max);
      input.step = String(spec.step);
    } else if (spec.kind === 'select') {
      input.textContent = '';
      for (const value of spec.values) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = STRINGS[spec.valueKeys[value]];
        input.appendChild(option);
      }
    }

    if (typeof input.addEventListener === 'function') {
      const handler = () => this.commit(key);
      input.addEventListener('input', handler);
      input.addEventListener('change', handler);
    }

    this.inputs.set(key, input);
    this.render(key);
  }

  /** Read one input and write its value into the store. */
  commit(key) {
    const spec = SETTINGS_SPEC[key];
    const input = this.inputs.get(key);
    if (!spec || !input) return;
    this.settings.set(key, spec.kind === 'checkbox' ? Boolean(input.checked) : input.value);
  }

  /** Move the stored value onto the input and its readout. */
  render(key) {
    const spec = SETTINGS_SPEC[key];
    const value = this.settings.get(key);
    const input = this.inputs.get(key);
    if (!spec) return;

    if (input) {
      if (spec.kind === 'checkbox') input.checked = Boolean(value);
      else input.value = String(value);
    }
    const output = document.getElementById(`value-${key}`);
    if (output) output.textContent = formatSettingValue(key, value);
  }

  /**
   * Apply the options the DOM layer owns itself: the HUD scale, as a CSS
   * variable the stylesheet multiplies its text sizes by, and the subtitle
   * line's visibility, as a class on the body.
   * The rest (sensitivity, FOV, head bob, flicker, hold-to-interact,
   * difficulty) are read by Game and the player with settings.get().
   */
  apply() {
    const scale = Number(this.settings.get('hudScale')) / 100;
    const root =
      typeof document !== 'undefined'
        ? document.documentElement || document.getElementById('hud')
        : null;
    if (root && root.style && typeof root.style.setProperty === 'function') {
      root.style.setProperty('--hud-scale', String(Number.isFinite(scale) ? scale : 1));
    }

    const body = typeof document !== 'undefined' ? document.body : null;
    if (body && body.dataset) {
      body.dataset.subtitles = this.settings.get('subtitles') ? 'on' : 'off';
      body.dataset.reduceFlicker = this.settings.get('reduceFlicker') ? 'on' : 'off';
    }
  }

  /** Stop listening to the store. */
  dispose() {
    if (typeof this.unsubscribe === 'function') this.unsubscribe();
    this.unsubscribe = null;
  }
}
