/**
 * The pause screen: resume, the control map, the options, restart night, and
 * the button that reopens the how-to-play card.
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
import { STRINGS, CONTROL_KEYS, TOUCH_CONTROL_KEYS, GAMEPAD_CONTROL_KEYS, fill } from './strings.js';
import { gamepadConnected } from '../core/Gamepad.js';
import { OptionsPanel } from './OptionsPanel.js';
import { ControlsPanel } from './ControlsPanel.js';
import { bindings as defaultBindings, keyLabel } from './Bindings.js';
import { settings as defaultSettings } from './Settings.js';

/** The overlays that must be down before Esc may pause the night. */
const BLOCKING_OVERLAYS = ['overlay', 'caught', 'ending'];

/**
 * The control map's keyboard rows and the actions whose keys each row shows.
 * Each row's text in the table is the line as the default keys render it; the
 * keys before the dash are replaced by whatever the binding table holds now, so
 * the map on the card follows a rebind. 'controls.look' has no key to swap:
 * the mouse is not bindable.
 */
const CONTROL_ACTIONS = {
  // W A S D: in the order the line reads them, forward, left, back, right.
  'controls.move': ['forward', 'left', 'back', 'right'],
  'controls.run': ['sprint'],
  'controls.crouch': ['crouch'],
  'controls.interact': ['interact'],
  'controls.torch': ['torch'],
  'controls.email': ['email'],
  'controls.pause': ['pause'],
};

/** The separator every control-map line puts between its keys and its words. */
const KEY_SEPARATOR = ' — ';

/** The word for each preset name, from the string table. */
const QUALITY_WORDS = {
  low: STRINGS['options.quality.low'],
  medium: STRINGS['options.quality.medium'],
  high: STRINGS['options.quality.high'],
};

export class PauseScreen {
  /**
   * @param {{settings?: object, onPause?: Function, onResume?: Function,
   *          onRestart?: Function, onGuide?: Function, frameStats?: Function,
   *          bindings?: object, gamepads?: Function}} [hooks]
   *        frameStats: returns Game's frameStats() reading for the pause card's
   *        readout; absent or empty, the readout line stays hidden.
   *        onGuide: opens the how-to-play card over the pause screen.
   *        bindings: the key-binding store the control map and the Controls
   *        panel read; the game's own by default.
   *        gamepads: () => array-like of pads, for the gamepad rows (Q3); the
   *        browser's navigator.getGamepads() by default.
   */
  constructor({ settings = defaultSettings, onPause, onResume, onRestart, onGuide, frameStats, bindings = defaultBindings, gamepads } = {}) {
    this.settings = settings;
    this.bindings = bindings;
    this.gamepads = typeof gamepads === 'function' ? gamepads : undefined;
    this.onPause = onPause;
    this.onResume = onResume;
    this.onRestart = onRestart;
    this.onGuide = onGuide;
    /** The readout's source: () => {frameMs, drawCalls, quality, ...} or null. */
    this.frameStats = typeof frameStats === 'function' ? frameStats : null;

    /** True while the overlay is up. Game reads this through hud.paused. */
    this.visible = false;
    /** True while the restart question is showing. */
    this.confirming = false;
    /** Where the keyboard focus was before the pause screen opened (A-18). */
    this.previousFocus = null;

    this.el = document.getElementById('pause');
    this.headingEl = document.getElementById('pause-heading');
    this.hintEl = document.getElementById('pause-hint');
    this.resumeEl = document.getElementById('pause-resume');
    this.statsEl = document.getElementById('pause-stats');
    this.restartEl = document.getElementById('pause-restart');
    this.guideEl = document.getElementById('pause-guide');
    this.controlsOpenEl = document.getElementById('pause-controls-open');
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
    // The rebinding screen (Q2): a second dialog over the pause card, opened by
    // the Controls button. It redraws the control map here whenever a binding
    // or a reset changes the table.
    this.controlsPanel = new ControlsPanel({
      bindings: this.bindings,
      onChange: () => this.fillControls(),
    });
    this.fillStaticText();
    this.bind();

    if (this.statsEl && typeof this.statsEl.setAttribute === 'function') {
      this.statsEl.setAttribute('aria-label', STRINGS['pause.stats.label']);
    }

    this.keyHandler = (event) => this.onKeyDown(event);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', this.keyHandler);
    }
  }

  /** Fill every static label and the control map from the string table. */
  fillStaticText() {
    if (this.headingEl) this.headingEl.textContent = STRINGS['pause.heading'];
    if (this.hintEl) {
      this.hintEl.textContent = this.isTouchUi()
        ? STRINGS['pause.hint.touch']
        : this.withKeys(STRINGS['pause.hint'], ['pause']);
    }
    if (this.resumeEl) this.resumeEl.textContent = STRINGS['pause.resume'];
    if (this.restartEl) this.restartEl.textContent = STRINGS['pause.restart'];
    if (this.guideEl) this.guideEl.textContent = STRINGS['pause.guide'];
    if (this.controlsOpenEl) this.controlsOpenEl.textContent = STRINGS['bind.open'];
    if (this.confirmTextEl) this.confirmTextEl.textContent = STRINGS['pause.restart.question'];
    if (this.confirmYesEl) this.confirmYesEl.textContent = STRINGS['pause.restart.yes'];
    if (this.confirmNoEl) this.confirmNoEl.textContent = STRINGS['pause.restart.no'];
    if (this.controlsHeadingEl) this.controlsHeadingEl.textContent = STRINGS['pause.controls.heading'];
    if (this.optionsHeadingEl) this.optionsHeadingEl.textContent = STRINGS['options.heading'];
    if (this.optionsNoteEl) this.optionsNoteEl.textContent = STRINGS['options.note'];
    if (this.resetEl) this.resetEl.textContent = STRINGS['options.reset'];

    if (this.controlsEl) {
      this.fillControls();
    }
  }

  /**
   * A control-map line with the keys it was written with swapped for the keys
   * bound now: the pause hint's leading key reads as the key the player bound
   * to pause instead of the one the table was written with, and the line is
   * exactly the string in the table while the binding is the default one.
   * @param {string} text a line from the string table
   * @param {string[]} actions the actions whose bound keys the line names
   * @returns {string}
   */
  withKeys(text, actions) {
    const at = text.indexOf(KEY_SEPARATOR);
    if (at < 0) return text;
    const keys = actions.map((action) => keyLabel(this.bindings.get(action))).join(' ');
    if (!keys) return text;
    return `${keys}${text.slice(at)}`;
  }

  /**
   * The control map, rebuilt from the string table. Called when the card is
   * built and again every time it opens: the touch layer may have been built
   * after this screen was constructed, and body[data-touch] is what decides
   * which map a player should read.
   *
   * The keyboard map reads the bound keys, so a rebind shows up here at once
   * (the Controls panel calls fillControls() through onChange). The touch map
   * is unchanged: the touch layer's buttons are not bindable.
   */
  fillControls() {
    if (!this.controlsEl) return;
    this.controlsEl.textContent = '';
    for (const key of this.controlKeys()) {
      const row = document.createElement('li');
      row.className = 'pause-control';
      const actions = CONTROL_ACTIONS[key];
      row.textContent = actions ? this.withKeys(STRINGS[key], actions) : STRINGS[key];
      this.controlsEl.appendChild(row);
    }
    // Q3: the pad's own rows go under the device map, and only while a pad is
    // plugged in. A player with no pad reads exactly the rows they always did.
    for (const key of this.gamepadKeys()) {
      const row = document.createElement('li');
      row.className = 'pause-control pause-control-pad';
      row.textContent = STRINGS[key];
      this.controlsEl.appendChild(row);
    }
  }

  /**
   * The gamepad rows (Q3): listed only while a pad is connected, so the card
   * follows the device the way the touch map already does.
   * @returns {string[]} the string keys, in the order they are listed
   */
  gamepadKeys() {
    return gamepadConnected(this.gamepads) ? GAMEPAD_CONTROL_KEYS : [];
  }

  /**
   * Which control map the card lists: the touch one on a phone or a tablet
   * (body[data-touch] is set by the touch layer), the keyboard's everywhere
   * else. A phone player reads the controls they have.
   * @returns {string[]} the string keys, in the order they are listed
   */
  controlKeys() {
    return this.isTouchUi() ? TOUCH_CONTROL_KEYS : CONTROL_KEYS;
  }

  /**
   * True on a phone or a tablet. body[data-touch] is written by the touch layer
   * (src/ui/TouchControls.js) when it is shown, so the card follows the device.
   */
  isTouchUi() {
    const body = typeof document !== 'undefined' ? document.body : null;
    return Boolean(body && body.dataset && body.dataset.touch === 'on');
  }

  /**
   * The frame-time readout as one line, from the numbers Game measured:
   * the STRINGS['pause.stats'] line filled with frameMs, drawCalls and the
   * preset name, and a word appended when the frame is over budget so
   * the over-budget state is never carried by colour alone.
   * Empty when there is no usable reading.
   * @param {object|null} stats Game's frameStats() reading
   * @returns {string}
   */
  formatFrameStats(stats) {
    if (!stats || typeof stats !== 'object') return '';
    const frameMs = Number(stats.frameMs);
    const drawCalls = Number(stats.drawCalls);
    if (!Number.isFinite(frameMs) || !Number.isFinite(drawCalls)) return '';
    const preset = typeof stats.quality === 'string' ? stats.quality : '';
    const quality = (QUALITY_WORDS[preset] ?? preset).toLowerCase();
    const line = fill(STRINGS['pause.stats'], {
      frameMs: Number(frameMs.toFixed(1)),
      drawCalls: Math.round(drawCalls),
      quality,
    });
    const base = stats.withinBudget === false ? `${line}${STRINGS['pause.stats.over']}` : line;
    return typeof stats.bench === 'string' && stats.bench ? `${base} · ${stats.bench}` : base;
  }

  /**
   * Read the frame-time callback and write the line into the pause card.
   * With no callback, or a callback that returns nothing usable, the line is
   * emptied and hidden - the card never shows a number nobody measured.
   * @returns {string|null} the line shown, or null when it is hidden
   */
  renderFrameStats() {
    if (!this.statsEl) return null;
    let stats = null;
    if (typeof this.frameStats === 'function') {
      try {
        stats = this.frameStats();
      } catch {
        stats = null; // a broken readout must never keep the pause screen shut
      }
    }
    const line = this.formatFrameStats(stats);
    if (!line) {
      this.statsEl.textContent = '';
      this.statsEl.classList.add('hidden');
      if (this.statsEl.dataset) this.statsEl.dataset.overBudget = 'false';
      return null;
    }
    this.statsEl.textContent = line;
    this.statsEl.classList.remove('hidden');
    if (this.statsEl.dataset) {
      this.statsEl.dataset.overBudget = stats.withinBudget === false ? 'true' : 'false';
    }
    return line;
  }

  /** Wire the buttons and the restart question. */
  bind() {
    const on = (el, type, handler) => {
      if (el && typeof el.addEventListener === 'function') el.addEventListener(type, handler);
    };

    on(this.resumeEl, 'click', (event) => {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      this.hide();
    });

    on(this.restartEl, 'click', () => this.askRestart());
    on(this.guideEl, 'click', () => {
      if (typeof this.onGuide === 'function') this.onGuide();
    });
    // The Controls button opens the rebinding panel over this card (Q2). It is
    // a button, not an eleventh option: the option table stays at ten.
    on(this.controlsOpenEl, 'click', () => this.openControls());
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
    // A-17: the question takes the keyboard focus, on the answer that keeps
    // the night, so an Enter meant for the danger button cannot throw the
    // night away by accident.
    this.focusOn(this.confirmNoEl || this.confirmYesEl);
  }

  /**
   * Open the controls panel over this card (Q2).
   * @returns {boolean} true when it opened
   */
  openControls() {
    if (!this.controlsPanel) return false;
    return this.controlsPanel.show();
  }

  /** Close the controls panel, if it is up. */
  closeControls() {
    return this.controlsPanel ? this.controlsPanel.hide() : false;
  }

  /** True while the rebinding panel is on screen. */
  get controlsOpen() {
    return Boolean(this.controlsPanel && this.controlsPanel.visible);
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

  /** Esc opens the pause screen and closes it again; Tab cycles inside it. */
  onKeyDown(event) {
    if (!event) return;
    // While the rebinding panel is up it owns the keyboard: it cancels itself
    // on Esc and traps Tab in its own card, so this screen must not also toggle.
    if (this.controlsOpen) return;
    if (this.isPauseKey(event)) {
      if (!this.visible && !this.canPause()) return;
      if (typeof event.preventDefault === 'function') event.preventDefault();
      this.toggle();
      return;
    }
    // A-08/A-17: with Tab no longer swallowed by the game input, the dialog
    // keeps the focus inside its own card.
    if (this.visible && event.key === 'Tab') this.trapTab(event);
  }

  /**
   * True when the event is the pause key. The key comes from the binding table
   * (Escape until the player binds another); the event's own name is matched
   * too, because a synthetic key event may carry only one of code or key.
   * @param {object} event
   * @returns {boolean}
   */
  isPauseKey(event) {
    const bound = this.bindings.get('pause');
    if (!bound) return false;
    if (event.code && event.code === bound) return true;
    if (!event.key) return false;
    // Older engines report the escape key as 'Esc' rather than 'Escape'.
    if (event.key === 'Esc' && bound === 'Escape') return true;
    return event.key === bound;
  }

  /**
   * Every control inside the pause card that can take the focus, in the order
   * the markup lists them - which is the order Tab walks them in.
   * @returns {HTMLElement[]}
   */
  focusables() {
    const root = this.el;
    if (!root || typeof root.querySelectorAll !== 'function') return [];
    const list = [...root.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')];
    return list.filter((el) => {
      if (!el || el.disabled) return false;
      // the restart question is hidden until it is asked
      if (typeof el.closest === 'function' && el.closest('.hidden')) return false;
      return true;
    });
  }

  /** Keep Tab and Shift+Tab cycling inside the pause card. */
  trapTab(event) {
    const items = this.focusables();
    if (items.length === 0) return; // no DOM list to walk: leave it to the browser
    const doc = typeof document !== 'undefined' ? document : null;
    const active = doc ? doc.activeElement : null;
    const index = items.indexOf(active);
    const last = items.length - 1;
    const next = event.shiftKey
      ? (index <= 0 ? items[last] : items[index - 1])
      : (index === -1 || index === last ? items[0] : items[index + 1]);
    if (typeof event.preventDefault === 'function') event.preventDefault();
    this.focusOn(next);
  }

  /** Move the keyboard focus to an element, when the element can take it. */
  focusOn(el) {
    if (el && typeof el.focus === 'function') el.focus();
    return Boolean(el);
  }

  /**
   * Open the pause screen.
   * @returns {boolean} true when it was closed and is now open
   */
  show() {
    if (this.visible) return false;
    this.visible = true;
    this.cancelRestart();
    // The labels and the control map are rebuilt here, not only when the card
    // was built: the touch layer can be created after this screen, and both the
    // map and the resume hint follow the device that is holding the night.
    this.fillStaticText();
    this.renderFrameStats();
    // A-18: remember where the focus came from, so closing gives it back.
    const doc = typeof document !== 'undefined' ? document : null;
    const active = doc ? doc.activeElement : null;
    this.previousFocus = active && active !== doc.body ? active : null;
    if (this.el) this.el.classList.remove('hidden');
    this.focusOn(this.resumeEl);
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
    // The rebinding panel never outlives the card it was opened from.
    this.closeControls();
    if (this.el) this.el.classList.add('hidden');
    // A-18: the focus goes back where it was, before the pointer lock is asked
    // for again (onResume), so a keyboard player is not dropped on the body.
    const target = this.previousFocus;
    this.previousFocus = null;
    this.focusOn(target);
    if (typeof this.onResume === 'function') this.onResume();
    return true;
  }

  /** Flip the pause screen. */
  toggle() {
    return this.visible ? this.hide() : this.show();
  }
}
