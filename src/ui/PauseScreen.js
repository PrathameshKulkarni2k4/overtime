/**
 * The pause screen: resume, the control map, the options, restart night.
 *
 * The markup is in index.html (#pause) and every label in it is filled from
 * the string table here, so no sentence lives in a component.
 *
 * Esc is handled here rather than in Game: the screen owns the overlay, so it
 * owns the key that opens and closes it. It only opens once the night has
 * started (the title overlay is down) and never over the caught screen or an
 * ending. Opening calls onPause, closing calls onResume; Game is what stops the
 * clock and the Manager, and what re-requests the pointer lock.
 */
import { STRINGS, CONTROL_KEYS } from './strings.js';
import { OptionsPanel } from './OptionsPanel.js';
import { settings as defaultSettings } from './Settings.js';

/** The overlays that must be down before Esc may pause the night. */
const BLOCKING_OVERLAYS = ['overlay', 'caught', 'ending'];

export class PauseScreen {
  /**
   * @param {{settings?: object, onPause?: Function, onResume?: Function,
   *          onRestart?: Function}} [hooks]
   */
  constructor({ settings = defaultSettings, onPause, onResume, onRestart } = {}) {
    this.settings = settings;
    this.onPause = onPause;
    this.onResume = onResume;
    this.onRestart = onRestart;

    /** True while the overlay is up. Game reads this through hud.paused. */
    this.visible = false;
    /** True while the restart question is showing. */
    this.confirming = false;

    this.el = document.getElementById('pause');
    this.headingEl = document.getElementById('pause-heading');
    this.hintEl = document.getElementById('pause-hint');
    this.resumeEl = document.getElementById('pause-resume');
    this.restartEl = document.getElementById('pause-restart');
    this.confirmEl = document.getElementById('pause-confirm');
    this.confirmTextEl = document.getElementById('pause-confirm-text');
    this.confirmYesEl = document.getElementById('pause-restart-yes');
    this.confirmNoEl = document.getElementById('pause-restart-no');
    this.controlsHeadingEl = document.getElementById('pause-controls-heading');
    this.controlsEl = document.getElementById('pause-controls');
    this.optionsHeadingEl = document.getElementById('options-heading');
    this.optionsNoteEl = document.getElementById('options-note');
    this.resetEl = document.getElementById('options-reset');

    this.options = new OptionsPanel(this.settings);
    this.fillStaticText();
    this.bind();

    this.keyHandler = (event) => this.onKeyDown(event);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', this.keyHandler);
    }
  }

  /** Fill every static label and the control map from the string table. */
  fillStaticText() {
    if (this.headingEl) this.headingEl.textContent = STRINGS['pause.heading'];
    if (this.hintEl) this.hintEl.textContent = STRINGS['pause.hint'];
    if (this.resumeEl) this.resumeEl.textContent = STRINGS['pause.resume'];
    if (this.restartEl) this.restartEl.textContent = STRINGS['pause.restart'];
    if (this.confirmTextEl) this.confirmTextEl.textContent = STRINGS['pause.restart.question'];
    if (this.confirmYesEl) this.confirmYesEl.textContent = STRINGS['pause.restart.yes'];
    if (this.confirmNoEl) this.confirmNoEl.textContent = STRINGS['pause.restart.no'];
    if (this.controlsHeadingEl) this.controlsHeadingEl.textContent = STRINGS['pause.controls.heading'];
    if (this.optionsHeadingEl) this.optionsHeadingEl.textContent = STRINGS['options.heading'];
    if (this.optionsNoteEl) this.optionsNoteEl.textContent = STRINGS['options.note'];
    if (this.resetEl) this.resetEl.textContent = STRINGS['options.reset'];

    if (this.controlsEl) {
      this.controlsEl.textContent = '';
      for (const key of CONTROL_KEYS) {
        const row = document.createElement('li');
        row.className = 'pause-control';
        row.textContent = STRINGS[key];
        this.controlsEl.appendChild(row);
      }
    }
  }

  /** Wire the three buttons and the restart question. */
  bind() {
    const on = (el, type, handler) => {
      if (el && typeof el.addEventListener === 'function') el.addEventListener(type, handler);
    };

    on(this.resumeEl, 'click', (event) => {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      this.hide();
    });

    on(this.restartEl, 'click', () => this.askRestart());
    on(this.confirmNoEl, 'click', () => this.cancelRestart());
    on(this.confirmYesEl, 'click', () => {
      this.cancelRestart();
      this.hide();
      if (typeof this.onRestart === 'function') this.onRestart();
    });
    on(this.resetEl, 'click', () => this.settings.reset());
  }

  /** Show the restart question. Restarting throws the night away, so it is asked twice. */
  askRestart() {
    this.confirming = true;
    if (this.confirmEl) this.confirmEl.classList.remove('hidden');
  }

  /** Put the restart question away again. */
  cancelRestart() {
    this.confirming = false;
    if (this.confirmEl) this.confirmEl.classList.add('hidden');
  }

  /** True when nothing else is on screen that Esc should belong to. */
  canPause() {
    for (const id of BLOCKING_OVERLAYS) {
      const el = document.getElementById(id);
      if (el && el.classList && typeof el.classList.contains === 'function') {
        if (!el.classList.contains('hidden')) return false;
      }
    }
    return true;
  }

  /** Esc opens the pause screen and closes it again. */
  onKeyDown(event) {
    if (!event || (event.key !== 'Escape' && event.key !== 'Esc')) return;
    if (!this.visible && !this.canPause()) return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    this.toggle();
  }

  /**
   * Open the pause screen.
   * @returns {boolean} true when it was closed and is now open
   */
  show() {
    if (this.visible) return false;
    this.visible = true;
    this.cancelRestart();
    if (this.el) this.el.classList.remove('hidden');
    if (this.resumeEl && typeof this.resumeEl.focus === 'function') this.resumeEl.focus();
    if (typeof this.onPause === 'function') this.onPause();
    return true;
  }

  /**
   * Close the pause screen.
   * @returns {boolean} true when it was open and is now closed
   */
  hide() {
    if (!this.visible) return false;
    this.visible = false;
    this.cancelRestart();
    if (this.el) this.el.classList.add('hidden');
    if (typeof this.onResume === 'function') this.onResume();
    return true;
  }

  /** Flip the pause screen. */
  toggle() {
    return this.visible ? this.hide() : this.show();
  }
}
