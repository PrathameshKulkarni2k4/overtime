/**
 * The controls panel: the rebinding screen that opens from the pause card (Q2).
 *
 * The pause card's option table is pinned to ten options by
 * tests/ui-options.test.js, so rebinding is not an eleventh option: it is a
 * second dialog opened by the card's Controls button (index.html
 * #pause-controls-open -> #controls-panel).
 *
 * How it is used, all of it from the keyboard:
 *   - Tab and Shift+Tab walk the ten binding buttons, Reset and Done; the focus
 *     never leaves the card, and it goes back to the button that opened the
 *     panel when the panel closes.
 *   - Enter or Space on a binding button puts that row in "listening" (its key
 *     is replaced by the word for it and the status line says which control is
 *     waiting), and the next key pressed is bound to it.
 *   - Esc cancels the waiting row and leaves the binding alone; a second Esc
 *     closes the panel.
 *   - the reset button puts all ten back on their defaults and saves that.
 *
 * Every word comes from strings.js; the markup in index.html ships empty and
 * the rows are built here from the binding table.
 */
import { STRINGS, fill } from './strings.js';
import { BINDING_SPEC, BINDING_ACTIONS, keyLabel, bindings as defaultBindings } from './Bindings.js';

export class ControlsPanel {
  /**
   * @param {{bindings?: object, onChange?: Function}} [hooks]
   *        bindings: the key-binding store; the game's own by default
   *        onChange: called after a binding or a reset changed the map, so the
   *        pause card's control map can be redrawn
   */
  constructor({ bindings = defaultBindings, onChange } = {}) {
    this.bindings = bindings;
    this.onChange = typeof onChange === 'function' ? onChange : null;

    this.el = document.getElementById('controls-panel');
    this.headingEl = document.getElementById('controls-heading');
    this.noteEl = document.getElementById('controls-note');
    this.listEl = document.getElementById('controls-list');
    this.statusEl = document.getElementById('controls-status');
    this.resetEl = document.getElementById('controls-reset');
    this.closeEl = document.getElementById('controls-close');

    /** True while the panel is on screen. */
    this.visible = false;
    /** The action whose next key press will be bound, or null. */
    this.listening = null;
    /** Where the keyboard focus was before the panel opened. */
    this.previousFocus = null;
    /** @type {Map<string, {button: HTMLElement, nameEl: HTMLElement, keyEl: HTMLElement}>} */
    this.rows = new Map();

    this.fillStaticText();
    this.buildRows();
    this.bind();

    // The panel holds the keyboard while it is up: capture phase, so the pause
    // screen behind it (and the game's own input) never sees the key that is
    // being bound.
    this.keyHandler = (event) => this.onKeyDown(event);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', this.keyHandler, true);
    }
  }

  /** Fill the static labels and the two buttons from the string table. */
  fillStaticText() {
    if (this.headingEl) this.headingEl.textContent = STRINGS['bind.heading'];
    if (this.noteEl) this.noteEl.textContent = STRINGS['bind.note'];
    if (this.resetEl) this.resetEl.textContent = STRINGS['bind.reset'];
    if (this.closeEl) this.closeEl.textContent = STRINGS['bind.close'];
    if (this.el && typeof this.el.setAttribute === 'function') {
      this.el.setAttribute('aria-modal', 'true');
    }
  }

  /** Build one button per action, in the order the table lists them. */
  buildRows() {
    if (!this.listEl || typeof document === 'undefined') return;
    this.listEl.textContent = '';
    this.rows.clear();
    for (const action of BINDING_ACTIONS) {
      const item = document.createElement('li');
      item.className = 'binding-row';

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'binding-btn';
      button.id = `bind-${action}`;

      const nameEl = document.createElement('span');
      nameEl.className = 'binding-action';
      const keyEl = document.createElement('span');
      keyEl.className = 'binding-key';
      button.appendChild(nameEl);
      button.appendChild(keyEl);

      if (typeof button.addEventListener === 'function') {
        button.addEventListener('click', (event) => {
          if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
          this.listen(action);
        });
      }

      item.appendChild(button);
      this.listEl.appendChild(item);
      this.rows.set(action, { button, nameEl, keyEl });
    }
    this.render();
  }

  /** Wire Reset and Done. */
  bind() {
    const on = (el, type, handler) => {
      if (el && typeof el.addEventListener === 'function') el.addEventListener(type, handler);
    };
    on(this.resetEl, 'click', () => this.reset());
    on(this.closeEl, 'click', () => this.hide());
  }

  /** The name of an action, from the string table. */
  actionLabel(action) {
    const spec = BINDING_SPEC[action];
    return spec ? STRINGS[spec.labelKey] ?? action : action;
  }

  /** Redraw every row from the binding table. */
  render() {
    for (const [action, row] of this.rows) {
      const waiting = this.listening === action;
      if (row.nameEl) row.nameEl.textContent = this.actionLabel(action);
      if (row.keyEl) {
        row.keyEl.textContent = waiting ? STRINGS['bind.listening'] : this.bindings.label(action);
      }
      if (row.button) {
        if (row.button.classList && typeof row.button.classList.toggle === 'function') {
          row.button.classList.toggle('listening', waiting);
        }
        if (typeof row.button.setAttribute === 'function') {
          // The state is a word as well as a colour: the row reads out as
          // waiting, and the button's name says which control it is and what
          // key it holds.
          row.button.setAttribute(
            'aria-label',
            fill(STRINGS['bind.button.label'], {
              action: this.actionLabel(action),
              key: waiting ? STRINGS['bind.listening'] : this.bindings.label(action),
            }),
          );
        }
      }
    }
  }

  /** Write the status line, which is the panel's live region. */
  setStatus(text) {
    if (this.statusEl) this.statusEl.textContent = text ?? '';
  }

  /** True while a row is waiting for its key. */
  isListening(action) {
    return this.listening === action;
  }

  /**
   * Put one row into "listening": the next key pressed is bound to it.
   * @param {string} action
   */
  listen(action) {
    if (!Object.prototype.hasOwnProperty.call(BINDING_SPEC, action)) return false;
    this.listening = action;
    this.render();
    this.setStatus(fill(STRINGS['bind.status.listening'], { action: this.actionLabel(action) }));
    return true;
  }

  /** Stop listening and leave the binding as it was. */
  cancel() {
    if (!this.listening) return false;
    this.listening = null;
    this.render();
    this.setStatus(STRINGS['bind.cancelled']);
    return true;
  }

  /**
   * Bind the waiting action to a key code.
   * @param {string} code a KeyboardEvent.code
   * @returns {object} the store's result
   */
  commit(code) {
    const action = this.listening;
    if (!action) return { ok: false, action: null, reason: 'not-listening' };
    const result = this.bindings.set(action, code);
    if (!result.ok) {
      // An unusable code: keep listening, and say why in words.
      this.setStatus(STRINGS['bind.refused']);
      return result;
    }
    this.listening = null;
    this.render();
    if (result.swapped) {
      this.setStatus(
        fill(STRINGS['bind.swapped'], {
          action: this.actionLabel(action),
          key: keyLabel(result.code),
          other: this.actionLabel(result.swapped),
          old: keyLabel(result.old),
        }),
      );
    } else {
      this.setStatus(
        fill(STRINGS['bind.saved'], {
          action: this.actionLabel(action),
          key: keyLabel(result.code),
        }),
      );
    }
    this.changed();
    return result;
  }

  /** Put every action back on its default and save that. */
  reset() {
    this.listening = null;
    this.bindings.reset();
    this.render();
    this.setStatus(STRINGS['bind.reset.done']);
    this.changed();
    return this.bindings.all();
  }

  /** Tell the pause card the map moved on. */
  changed() {
    if (this.onChange) this.onChange(this.bindings.all());
  }

  /**
   * Open the panel.
   * @returns {boolean} true when it was closed and is now open
   */
  show() {
    if (this.visible) return false;
    this.visible = true;
    this.listening = null;
    const doc = typeof document !== 'undefined' ? document : null;
    const active = doc ? doc.activeElement : null;
    this.previousFocus = active && active !== (doc ? doc.body : null) ? active : null;
    if (this.el) this.el.classList.remove('hidden');
    this.render();
    this.setStatus('');
    // The first row takes the focus, so the panel is operable from the keyboard
    // the moment it opens.
    const first = this.rows.get(BINDING_ACTIONS[0]);
    this.focusOn(first ? first.button : this.closeEl);
    return true;
  }

  /**
   * Close the panel and give the focus back to where it came from.
   * @returns {boolean} true when it was open
   */
  hide() {
    if (!this.visible) return false;
    this.visible = false;
    this.listening = null;
    this.render();
    if (this.el) this.el.classList.add('hidden');
    const target = this.previousFocus;
    this.previousFocus = null;
    this.focusOn(target);
    return true;
  }

  /** Move the keyboard focus to an element, when it can take it. */
  focusOn(el) {
    if (el && typeof el.focus === 'function') el.focus();
    return Boolean(el);
  }

  /**
   * Every control inside the panel that can take the focus, in markup order.
   * @returns {HTMLElement[]}
   */
  focusables() {
    const root = this.el;
    if (!root || typeof root.querySelectorAll !== 'function') return [];
    const list = [...root.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')];
    return list.filter((el) => {
      if (!el || el.disabled) return false;
      if (typeof el.closest === 'function' && el.closest('.hidden')) return false;
      return true;
    });
  }

  /** Keep Tab and Shift+Tab cycling inside the panel. */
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

  /** True when the event is Esc: the cancel key, whatever pause is bound to. */
  isEscape(event) {
    return Boolean(event) && (event.key === 'Escape' || event.key === 'Esc');
  }

  /**
   * The panel's key handling: the key being bound, or Esc, or Tab.
   * Runs in the capture phase and stops the event, so the pause card and the
   * game's input never see a key that was meant for the panel.
   */
  onKeyDown(event) {
    if (!this.visible || !event) return;
    const swallow = () => {
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      if (typeof event.stopPropagation === 'function') event.stopPropagation();
    };

    if (this.listening) {
      if (typeof event.preventDefault === 'function') event.preventDefault();
      swallow();
      if (this.isEscape(event)) {
        this.cancel();
        return;
      }
      this.commit(event.code);
      return;
    }

    if (this.isEscape(event)) {
      if (typeof event.preventDefault === 'function') event.preventDefault();
      swallow();
      this.hide();
      return;
    }

    if (event.key === 'Tab') {
      swallow();
      this.trapTab(event);
      return;
    }

    // Anything else belongs to the panel's own buttons: the browser's default
    // action still runs (Space and Enter press the focused button), but no
    // listener behind the panel hears it.
    swallow();
  }
}
