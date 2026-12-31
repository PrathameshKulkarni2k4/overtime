export class Hud {
  constructor() {
    this.clockEl = document.getElementById('clock');
    this.stateEl = document.getElementById('state');
    this.noiseEl = document.getElementById('noise-bar');
    this.objectiveEl = document.getElementById('objective');
  }

  update({ clock, state, noise, maxNoise }) {
    this.clockEl.textContent = clock.label;
    this.stateEl.textContent = state;
    this.noiseEl.style.width = `${Math.min(100, (noise / maxNoise) * 100)}%`;
  }

  setObjective(text) {
    this.objectiveEl.textContent = text;
  }
}
