import { STRINGS, TASK_KEYS } from './strings.js';

/**
 * The email panel. Holding Tab shows the current email; releasing hides it.
 * It never pauses the game.
 */
export class EmailPanel {
  constructor() {
    this.panelEl = document.getElementById('email-panel');
    this.fromEl = document.getElementById('email-from');
    this.subjectEl = document.getElementById('email-subject');
    this.bodyEl = document.getElementById('email-body');
    this.key = null;
    this.visible = false;
    /**
     * Q15: called when the panel comes up, i.e. the player has opened the mail
     * and is reading it. Game wires it to hud.clearUnread(); the panel itself
     * knows nothing about a HUD, and it still never pauses the game.
     */
    this.onRead = null;
  }

  /**
   * Receive an email and make it the one the panel shows.
   * Any of the five task keys works: 'printer', 'file', 'stamp', 'server',
   * 'signature'. A reminder key ('reminder.printer', ...) works too.
   * @param {string} key
   */
  receive(key) {
    this.key = key;
    // A new email drops the hand-set sender: only the signed record has one.
    this.fromOverride = '';
    this.render();
  }

  /**
   * Fill the From line by hand. The fifth email has no sender until the record
   * is signed - that is the story's last beat (email.signature.from.signed).
   * @param {string} text the sender, or '' to fall back to the string table
   */
  setFrom(text) {
    this.fromOverride = typeof text === 'string' ? text : '';
    if (this.fromEl && this.key) {
      this.fromEl.textContent = this.fromOverride
        ? `${STRINGS['email.label.from']}: ${this.fromOverride}`
        : this.senderLine(this.key);
    }
    return this;
  }

  /** The sender line for a key: 'From: <sender>'. The fifth email has no sender. */
  senderLine(key) {
    const from = STRINGS[`email.${key}.from`];
    return `${STRINGS['email.label.from']}: ${from ?? ''}`;
  }

  /** True when the string table holds an email under this key. */
  has(key) {
    return STRINGS[`email.${key}.subject`] !== undefined || STRINGS[`email.${key}.body`] !== undefined;
  }

  render() {
    if (!this.key) {
      if (this.fromEl) this.fromEl.textContent = '';
      if (this.subjectEl) this.subjectEl.textContent = '';
      if (this.bodyEl) this.bodyEl.textContent = STRINGS['email.empty'];
      return;
    }

    if (this.has(this.key)) {
      if (this.fromEl) {
        this.fromEl.textContent = this.fromOverride
          ? `${STRINGS['email.label.from']}: ${this.fromOverride}`
          : this.senderLine(this.key);
      }
      if (this.subjectEl) {
        this.subjectEl.textContent = `${STRINGS['email.label.subject']}: ${STRINGS[`email.${this.key}.subject`] ?? ''}`;
      }
      if (this.bodyEl) this.bodyEl.textContent = STRINGS[`email.${this.key}.body`] ?? '';
      return;
    }

    // A reminder, or any key that carries its own text: the panel shows the
    // text as the body and leaves the sender and subject lines blank.
    if (this.fromEl) this.fromEl.textContent = '';
    if (this.subjectEl) this.subjectEl.textContent = '';
    if (this.bodyEl) this.bodyEl.textContent = STRINGS[this.key] ?? STRINGS['email.empty'];
  }

  /**
   * Show or hide the panel.
   * @param {boolean} visible
   */
  setVisible(visible) {
    if (visible === this.visible) return;
    this.visible = visible;
    this.panelEl.classList.toggle('hidden', !visible);
    // Q15: the mail has been read the moment the panel is held open.
    if (visible && typeof this.onRead === 'function') this.onRead();
  }
}

/** The five task keys the panel can be handed, in order. */
export const EMAIL_KEYS = TASK_KEYS;
