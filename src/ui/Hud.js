import { STRINGS } from './strings.js';

const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
const BUILD_TIME = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : 'dev';

/** Trim an ISO build timestamp to 'YYYY-MM-DD HH:MM UTC'. */
function formatBuildTime(iso) {
  if (!iso || iso === 'dev') return iso;
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

export class Hud {
  constructor() {
    this.clockEl = document.getElementById('clock');
    this.stateEl = document.getElementById('state');
    this.noiseEl = document.getElementById('noise-bar');
    this.objectiveEl = document.getElementById('objective');
    this.stampEl = document.getElementById('stamp');
    this.stampEl.textContent = STRINGS['hud.stamp']
      .replace('{version}', VERSION)
      .replace('{time}', formatBuildTime(BUILD_TIME));
  }

  /**
   * Draw one frame of HUD state.
   * @param {{clock: object, state: string, noise: number, maxNoise: number, objective: string}} view
   */
  update({ clock, state, noise, maxNoise, objective }) {
    this.clockEl.textContent = clock.label;
    this.stateEl.textContent = STRINGS[`hud.state.${state}`] ?? state;
    this.noiseEl.style.width = `${Math.min(100, (noise / maxNoise) * 100)}%`;
    if (objective) this.setObjective(objective);
  }

  /** Set the objective line (already-translated text from the task system). */
  setObjective(text) {
    this.objectiveEl.textContent = STRINGS['hud.objective'].replace('{text}', text);
  }

  /** Fill the static markup (title overlay) from the string table. */
  applyStaticText() {
    const title = document.querySelector('#overlay h1');
    const hint = document.querySelector('#overlay p:not(.keys)');
    const keys = document.querySelector('#overlay .keys');
    if (title) title.textContent = STRINGS['title.heading'];
    if (hint) hint.textContent = STRINGS['title.hint'];
    if (keys) keys.textContent = STRINGS['title.keys'];
  }
}
