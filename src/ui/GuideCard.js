/**
 * The how-to-play card: five lines on what the night asks of the player.
 *
 * It is shown once, on the first start, and again whenever the pause screen's
 * how-to-play button is pressed. The first-run flag lives in localStorage
 * under GUIDE_STORAGE_KEY; where there is no storage (node tests, a private
 * window that refuses it) the card still works and simply shows again next
 * time, the same rule src/ui/Settings.js follows.
 *
 * While the card is up it swallows the input that would start or pause the
 * night behind it - the title overlay is a button that starts on Enter, so a
 * card over it has to hold that Enter - except for its own close button, which
 * is what takes the press. Esc closes the card too.
 *
 * Every word comes from strings.js; the markup in index.html ships empty.
 */
import { STRINGS, GUIDE_STEPS, guideStepsFor } from './strings.js';

/** The localStorage key the "already seen" flag is saved under. */
export const GUIDE_STORAGE_KEY = 'overtime.guide.v1';

/** localStorage where there is one, and null where there is not. */
function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' && localStorage ? localStorage : null;
  } catch {
    return null; // a window that refuses storage must not break the card
  }
}

export class GuideCard {
  /**
   * @param {{storage?: {getItem: Function, setItem: Function}, onClose?: Function}} [hooks]
   *        storage: where the "seen" flag persists; defaults to localStorage
   *        onClose: called after the card is dismissed (Hud gives the focus back)
   */
  constructor({ storage, onClose } = {}) {
    this.storage = storage !== undefined ? storage : defaultStorage();
    this.onClose = onClose;

    this.el = document.getElementById('guide');
    this.headingEl = document.getElementById('guide-heading');
    this.stepsEl = document.getElementById('guide-steps');
    this.noteEl = document.getElementById('guide-note');
    this.closeEl = document.getElementById('guide-close');

    /** True while the card is on screen. */
    this.visible = false;
    /**
     * Q9: which night's five lines the card shows. 1 is the office (GUIDE_STEPS),
     * 2 is the Annexe (GUIDE_STEPS_NIGHT_2, whose third line names its own first
     * job). Game tells the HUD, and the HUD tells the card, at boot and again when
     * the player picks the other night at the title.
     */
    this.night = 1;
    /** Where the keyboard focus was before the card opened. */
    this.previousFocus = null;

    this.fillStaticText();
    if (this.el && typeof this.el.setAttribute === 'function') {
      this.el.setAttribute('aria-modal', 'true');
    }

    if (this.closeEl && typeof this.closeEl.addEventListener === 'function') {
      this.closeEl.addEventListener('click', (event) => {
        if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
        this.dismiss();
      });
    }

    // The card holds the keyboard while it is up: the title overlay behind it
    // starts the night on Enter, and the pause screen behind it closes on Esc.
    // Capture phase, so the card sees the key before either of them does.
    this.keyHandler = (event) => this.onKeyDown(event);
    this.swallowHandler = (event) => this.swallow(event);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', this.keyHandler, true);
      for (const type of ['mousedown', 'pointerdown', 'click', 'touchstart', 'contextmenu']) {
        window.addEventListener(type, this.swallowHandler, true);
      }
    }
  }

  /** Fill the heading, the five lines, the note and the button from strings.js. */
  fillStaticText() {
    if (this.headingEl) this.headingEl.textContent = STRINGS['guide.heading'];
    if (this.noteEl) this.noteEl.textContent = STRINGS['guide.note'];
    if (this.closeEl) this.closeEl.textContent = STRINGS['guide.close'];
    if (!this.stepsEl) return;
    this.stepsEl.textContent = '';
    for (const key of guideStepsFor(this.night)) {
      const item = document.createElement('li');
      item.className = 'guide-step';
      item.textContent = STRINGS[key];
      this.stepsEl.appendChild(item);
    }
  }

  /**
   * Q9: show another night's five lines. The card is filled again in place, so a
   * card that is already up (the first-run card goes up over the title) reads the
   * night the player has just picked.
   * @param {number} night 1 the office, 2 the Annexe
   * @returns {string[]} the five string keys now on the card
   */
  setNight(night) {
    this.night = Number(night) === 2 ? 2 : 1;
    this.fillStaticText();
    return guideStepsFor(this.night);
  }

  /** The five string keys this card is showing, in order. */
  get steps() {
    return guideStepsFor(this.night);
  }

  /** True once the card has been dismissed on this device. */
  get seen() {
    if (!this.storage) return false;
    try {
      return this.storage.getItem(GUIDE_STORAGE_KEY) === 'seen';
    } catch {
      return false;
    }
  }

  /** Remember that the card has been read. A blocked storage just does not persist. */
  markSeen() {
    if (!this.storage) return false;
    try {
      this.storage.setItem(GUIDE_STORAGE_KEY, 'seen');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Show the card on the first start only: the flag decides.
   * @param {{focus?: boolean}} [options]
   * @returns {boolean} true when the card went up
   */
  showFirstRun(options = {}) {
    if (this.seen) return false;
    return this.show({ focus: false, ...options });
  }

  /**
   * Put the card on screen. Idempotent: a card already up stays up.
   * @param {{focus?: boolean}} [options] focus: give the close button the
   *        keyboard focus (true when the player asked for the card; false on
   *        the first-run card, which sits over the title the page just focused)
   * @returns {boolean} true when the card went up
   */
  show({ focus = true } = {}) {
    if (this.visible) return false;
    this.visible = true;
    this.fillStaticText();
    const doc = typeof document !== 'undefined' ? document : null;
    const active = doc ? doc.activeElement : null;
    this.previousFocus = active && active !== (doc ? doc.body : null) ? active : null;
    if (this.el) this.el.classList.remove('hidden');
    if (focus && this.closeEl && typeof this.closeEl.focus === 'function') this.closeEl.focus();
    return true;
  }

  /**
   * Take the card down and remember that it has been read.
   * @returns {boolean} true when it was up
   */
  hide() {
    if (!this.visible) return false;
    this.visible = false;
    if (this.el) this.el.classList.add('hidden');
    this.markSeen();
    // The first-run card opens over the title before anything was focused, so
    // previousFocus is empty: hand the focus to the title instead, or Enter no
    // longer starts the night once the card is dismissed.
    const target = this.previousFocus
      || (typeof document !== 'undefined' ? document.getElementById('overlay') : null);
    this.previousFocus = null;
    if (target && typeof target.focus === 'function') target.focus();
    if (typeof this.onClose === 'function') this.onClose();
    return true;
  }

  /** The close button's job: take the card down. */
  dismiss() {
    return this.hide();
  }

  /**
   * True when the event belongs to the card itself (its close button), so the
   * press must reach the button rather than be swallowed.
   */
  owns(event) {
    const target = event ? event.target : null;
    if (!target) return false;
    if (target === this.closeEl) return true;
    if (this.el && typeof this.el.contains === 'function') {
      try {
        return this.el.contains(target);
      } catch {
        return false;
      }
    }
    return false;
  }

  /** Esc closes the card; everything else falls through to swallow(). */
  onKeyDown(event) {
    if (!this.visible || !event) return;
    const isEscape = event.key === 'Escape' || event.key === 'Esc';
    if (isEscape) {
      if (typeof event.preventDefault === 'function') event.preventDefault();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      this.dismiss();
      return;
    }
    // Any other key would reach the title behind the card (Enter starts the
    // night) or the pause card behind it: hold it while the card is up.
    this.swallow(event);
  }

  /**
   * Hold every press that is not the card's own while the card is up, so the
   * title behind it cannot start the night and the pause card behind it cannot
   * take a click through it. keyup is let through: a key held when the card
   * went up is still released.
   */
  swallow(event) {
    if (!this.visible || !event) return;
    if (event.type === 'keyup') return;
    if (this.owns(event)) return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
  }
}
