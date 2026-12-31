import { STRINGS } from './strings.js';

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
  }

  /**
   * Receive an email by its strings key ('printer', 'file', ... or 'reminder.printer').
   * The newest email is the one the panel shows.
   * @param {string} key
   */
  receive(key) {
    this.key = key;
    this.render();
  }

  render() {
    if (!this.key) return;
    const from = STRINGS[`email.${this.key}.from`];
    this.fromEl.textContent = `${STRINGS['email.label.from']}: ${from ?? ''}`;
    this.subjectEl.textContent = `${STRINGS['email.label.subject']}: ${STRINGS[`email.${this.key}.subject`] ?? ''}`;
    this.bodyEl.textContent = STRINGS[`email.${this.key}.body`] ?? STRINGS[this.key] ?? STRINGS['email.empty'];
  }

  /**
   * Show or hide the panel.
   * @param {boolean} visible
   */
  setVisible(visible) {
    if (visible === this.visible) return;
    this.visible = visible;
    this.panelEl.classList.toggle('hidden', !visible);
  }
}
