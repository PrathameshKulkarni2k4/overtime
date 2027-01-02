import {
  STRINGS,
  ENDING_KEYS,
  CAUGHT_LINE_COUNT,
  SUBTITLE_SECONDS,
  fill,
  floorOfObjective,
  taskKeysFor,
} from './strings.js';
import { settings as defaultSettings } from './Settings.js';
import { formatRunTime, formatClockLabel } from '../systems/Clock.js';
import { LOUD_CAUSES, NO_LOUD_CAUSE } from '../systems/NightRecord.js';
import { PauseScreen } from './PauseScreen.js';
import { GuideCard } from './GuideCard.js';

const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
const BUILD_TIME = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : 'dev';

/** Trim an ISO build timestamp to 'YYYY-MM-DD HH:MM UTC'. */
function formatBuildTime(iso) {
  if (!iso || iso === 'dev') return iso;
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

/**
 * Q15: the minutes left on the night's clock, read from the building's own
 * clock - the same state the HUD already prints as '8:14 pm'. Never negative,
 * and null when the clock cannot say (a stub with no numbers on it).
 * @param {{minutes?: number, endMinutes?: number}|null} clock
 * @returns {number|null}
 */
export function minutesToDeadline(clock) {
  if (!clock) return null;
  const end = Number(clock.endMinutes);
  const now = Number(clock.minutes);
  if (!Number.isFinite(end) || !Number.isFinite(now)) return null;
  return Math.max(0, end - now);
}

/**
 * Q15: the countdown line beside the clock: 'to 9:00 am · 42 min'. The deadline
 * is the clock's own endMinutes, so the words and the minutes come from the
 * same place; the minutes round up, so '1 min' is on screen for the whole last
 * minute and '0 min' only once the night is over.
 * @param {{minutes?: number, endMinutes?: number}|null} clock
 * @returns {string} the line, or '' when the clock cannot say
 */
export function deadlineLine(clock) {
  const left = minutesToDeadline(clock);
  if (left === null) return '';
  return fill(STRINGS['hud.deadline'], {
    time: formatClockLabel(Number(clock.endMinutes)),
    minutes: Math.ceil(left),
  });
}

/**
 * Q20: the night's record as the ending card's five rows, in order: the fields
 * filed, the times caught, the minutes the clock lost, the loudest thing the
 * player did and the ending reached. Pure: no DOM, so a test can read it.
 *
 * Every figure is the run's own number, and a counter the run never touched
 * reads its honest zero: nothing filed, nothing caught, no minutes lost and
 * no noise named. A record
 * nothing on it (no record at all, a nonsense value) reads the same zeros
 * rather than a guess.
 * @param {object|null} record the night's record (src/systems/NightRecord.js)
 * @returns {Array<{id:string, label:string, figure:string}>} five rows
 */
export function recordRows(record) {
  const src = record && typeof record === 'object' ? record : {};
  /** A whole number, never negative, never NaN: anything else is a zero. */
  const whole = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  };
  const filed = whole(src.filed);
  const total = whole(src.filedTotal);
  const caught = whole(src.caught);
  const lost = whole(src.minutesLost);
  // The loudest thing: its cause if the record has one, end.record.loud.none
  // (the honest zero) if it never heard a noise - and the same zero for a cause
  // the string table cannot name.
  const loudest = LOUD_CAUSES.includes(src.loudest) ? src.loudest : NO_LOUD_CAUSE;
  const ending = ENDING_KEYS.includes(src.ending) ? src.ending : null;
  return [
    {
      id: 'filed',
      label: STRINGS['end.record.filed'],
      figure: fill(STRINGS['end.record.filed.value'], { filed, total }),
    },
    {
      id: 'caught',
      label: STRINGS['end.record.caught'],
      figure: caught === 1
        ? STRINGS['end.record.caught.one']
        : fill(STRINGS['end.record.caught.many'], { n: caught }),
    },
    {
      id: 'minutes',
      label: STRINGS['end.record.minutes'],
      figure: fill(STRINGS['end.record.minutes.value'], { minutes: lost }),
    },
    {
      id: 'loudest',
      label: STRINGS['end.record.loudest'],
      figure: STRINGS[`end.record.loud.${loudest}`],
    },
    {
      id: 'ending',
      label: STRINGS['end.record.ending'],
      figure: ending === null
        ? STRINGS['end.record.ending.none']
        : STRINGS[`end.record.ending.${ending}`],
    },
  ];
}

/**
 * The DOM layer over the canvas: the HUD, the caught overlay, the note card and
 * the ending screens. Every player-facing string comes from strings.js.
 *
 * The HUD is the clock with the 9:00 am countdown and the unread-mail counter
 * beside it, the floor, the objective line with the lift hint under it, the
 * noise bar, the Manager state word, the build stamp and the keycard level -
 * and nothing else.
 */
export class Hud {
  constructor() {
    // The HUD
    this.clockEl = document.getElementById('clock');
    // Q15: the countdown to 9:00 am, beside the clock, read from the same clock.
    this.deadlineEl = document.getElementById('deadline');
    // Q15: how many emails have arrived and not been read yet.
    this.unreadEl = document.getElementById('unread');
    // Q16: the lift's floor counter, in the same strip while the car travels.
    this.liftCounterEl = document.getElementById('lift-counter');
    this.stateEl = document.getElementById('state');
    this.noiseEl = document.getElementById('noise-bar');
    this.objectiveEl = document.getElementById('objective');
    this.objectiveHintEl = document.getElementById('objective-hint');
    this.floorEl = document.getElementById('floor');
    this.stampEl = document.getElementById('stamp');
    this.keycardEl = document.getElementById('keycard');

    // The caught overlay
    this.caughtEl = document.getElementById('caught');
    this.caughtLineEl = document.getElementById('caught-line');

    // The ending screens (all four kinds; data-ending says which one is up)
    this.endingEl = document.getElementById('ending');
    this.endingTitleEl = document.getElementById('ending-title');
    this.endingLineEl = document.getElementById('ending-line');
    this.endingParaEl = document.getElementById('ending-para');
    this.endingTasksLabelEl = document.getElementById('ending-tasks-label');
    this.endingTasksEl = document.getElementById('ending-tasks');
    // Q9: which night this ending belongs to, filled from end.night.line.
    this.endingNightEl = document.getElementById('ending-night');
    this.endingTimeEl = document.getElementById('ending-time');
    // Q5: the night's real duration and the best time on this device.
    this.endingRunEl = document.getElementById('ending-run');
    this.endingNightTimeEl = document.getElementById('ending-night-time');
    this.endingBestEl = document.getElementById('ending-best');
    // Q20: the night's record - the one small list of what the run did.
    this.endingRecordLabelEl = document.getElementById('ending-record-label');
    this.endingRecordEl = document.getElementById('ending-record');
    this.restartEl = document.getElementById('ending-restart');

    // The note card: one card, five uses (docs/story/twists.md §2)
    this.noteEl = document.getElementById('note');

    // Q9: the night picker at the title. Two buttons, one per night; the one in
    // force carries aria-checked="true". Its labels are filled from the string
    // table by applyStaticText(), and Game.setNight() is what a press calls.
    this.nightPickerEl = document.getElementById('night-picker');
    this.nightPickerLabelEl = document.getElementById('night-picker-label');
    this.nightChoiceEls = {
      1: document.getElementById('night-choice-1'),
      2: document.getElementById('night-choice-2'),
    };
    /** Which night is on screen: 1 the office, 2 the Annexe. Set by Game.setNight(). */
    this.night = 1;

    // Q19: the continue line on the title, shown beside the start button when
    // the last night was left unfinished. It ships hidden; Game reads the save
    // and calls setContinueLine(), and startNight() takes it down with the title.
    this.continueEl = document.getElementById('continue-line');
    this.continueBtnEl = document.getElementById('continue-night');

    // The subtitle line
    this.subtitleEl = document.getElementById('subtitle');
    this.subtitleTimer = null;
    /** True while the line on screen is a quiet cue (the player's own footsteps). */
    this.quietCue = false;
    if (this.subtitleEl && typeof this.subtitleEl.setAttribute === 'function') {
      this.subtitleEl.setAttribute('aria-label', STRINGS['subtitle.label']);
    }

    /** The accessibility options; Game reads them with settings.get('fov') etc. */
    this.settings = defaultSettings;

    /** Set by Game to start a new night; the default reloads the page. */
    this.onNewNight = null;
    /** Set by Game: called when the pause screen opens. Stop the clock and the Manager here. */
    this.onPause = null;
    /** Set by Game: called when the pause screen closes. Re-request the pointer lock here. */
    this.onResume = null;
    /**
     * Set by Game to show the frame-time readout in the pause card, e.g.
     * `hud.frameStats = () => game.frameStats()`. It returns
     * {frameMs, fps, budgetMs, drawCalls, drawCallBudget, withinBudget, quality}.
     * Left null (or returning nothing) the readout line stays hidden.
     */
    this.frameStats = null;

    // The pause screen (Esc): resume, the control map, the options, restart night.
    this.pause = new PauseScreen({
      settings: this.settings,
      onPause: () => {
        if (typeof this.onPause === 'function') this.onPause();
      },
      onResume: () => {
        if (typeof this.onResume === 'function') this.onResume();
      },
      onRestart: () => this.newNight(),
      onGuide: () => this.showGuide(),
      frameStats: () => (typeof this.frameStats === 'function' ? this.frameStats() : null),
    });

    // The how-to-play card: five lines, once on the first start, and again from
    // the pause screen's how-to-play button.
    this.guide = new GuideCard();

    // With subtitles off, a cue already on screen comes down straight away.
    if (typeof this.settings.subscribe === 'function') {
      this.settings.subscribe((key, value) => {
        if (key === 'subtitles' && !value) this.hideSubtitle();
      });
    }

    this.keycardLevel = null;
    /** Q15: the unread emails, counted up on arrival and cleared on a read. */
    this.unreadCount = 0;
    /** Q16: the floor the lift's counter is showing; 0 when no ride is running. */
    this.liftCounter = 0;
    /** Q15: minutes to the deadline, last drawn; null until a clock is handed over. */
    this.deadlineMinutes = null;
    if (this.unreadEl && typeof this.unreadEl.setAttribute === 'function') {
      this.unreadEl.setAttribute('aria-label', STRINGS['hud.unread.label']);
    }
    /** The floor the player is standing on, once Game has said (hud.setFloor). */
    this.floorNumber = 0;
    this.floorName = '';
    /** The objective line last set, so the lift hint can be recomputed on a floor change. */
    this.objectiveText = '';

    if (this.stampEl) {
      this.stampEl.textContent = fill(STRINGS['hud.stamp'], {
        version: VERSION,
        time: formatBuildTime(BUILD_TIME),
      });
    }
    this.setKeycard(0);

    // The caught overlay cannot be skipped: while it is up, the UI swallows
    // every input that could dismiss it or restart the night behind it.
    // keyup is let through so a key held when the Manager arrives is released.
    this.swallowInput = (event) => {
      if (!this.caughtEl || this.caughtEl.classList.contains('hidden')) return;
      if (event.type === 'keyup') return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    for (const type of ['keydown', 'mousedown', 'pointerdown', 'click', 'contextmenu', 'touchstart']) {
      window.addEventListener(type, this.swallowInput, true);
    }

    if (this.restartEl) {
      this.restartEl.addEventListener('click', (event) => {
        event.stopPropagation();
        this.newNight();
      });
    }

    // The first-run how-to-play card. It goes up at once, over the title, so a
    // player who has never seen the game reads the five lines before the night
    // starts; the card holds the title's Enter until it is dismissed, and the
    // flag it writes keeps it away on the next start.
    this.guide.showFirstRun();
  }

  /** True while the how-to-play card is on screen. */
  get guideVisible() {
    return Boolean(this.guide && this.guide.visible);
  }

  /**
   * Q9: tell the HUD which night is being played. Game calls this at boot and
   * again whenever the player picks the other night at the title, so the
   * how-to-play card, the lift hint under the objective and the ending all read
   * the right night. A HUD that is never told stays on night 1.
   * @param {number} night 1 the office, 2 the Annexe
   * @returns {number} the night now in force
   */
  setNight(night) {
    this.night = Number(night) === 2 ? 2 : 1;
    if (this.guide && typeof this.guide.setNight === 'function') this.guide.setNight(this.night);
    this.fillNightPicker();
    // The lift hint reads the night: the objective line is already on screen.
    this.renderLiftHint();
    return this.night;
  }

  /**
   * Q9: write the night picker's two labels and its group name from the string
   * table. Every word comes from strings.js; the markup ships empty.
   * @returns {number} how many of the three were filled
   */
  fillNightPicker() {
    let filled = 0;
    if (this.nightPickerLabelEl) {
      this.nightPickerLabelEl.textContent = STRINGS['title.pick.label'];
      filled += 1;
    }
    for (const night of [1, 2]) {
      const el = this.nightChoiceEls[night];
      if (!el) continue;
      el.textContent = STRINGS[`title.pick.${night}`];
      if (typeof el.setAttribute === 'function') {
        el.setAttribute('aria-checked', night === this.night ? 'true' : 'false');
      }
      filled += 1;
    }
    return filled;
  }

  /**
   * Q9: take the night picker down. It belongs to the title, so Game calls this
   * in startNight(), the moment the title overlay goes.
   * @returns {boolean} false - the picker is never on screen after this call
   */
  hideNightPicker() {
    if (this.nightPickerEl && this.nightPickerEl.classList) {
      this.nightPickerEl.classList.add('hidden');
    }
    return false;
  }

  /**
   * Q19: the continue line on the title - 'Continue — floor 3' - when there is
   * a night left unfinished. With no save (null, or a floor that is not a
   * number) the line stays down: the title looks exactly as it did before.
   * @param {{floor?: number}|null} save a save from readSave(), or null
   * @returns {string} the line now on screen, or '' when there is none
   */
  setContinueLine(save) {
    const el = this.continueEl;
    if (!el) return '';
    const floor = save && typeof save === 'object' ? Number(save.floor) : NaN;
    if (!Number.isFinite(floor)) {
      if (el.classList) el.classList.add('hidden');
      if (el.setAttribute) el.setAttribute('aria-hidden', 'true');
      return '';
    }
    const text = fill(STRINGS['title.continue'], { floor: Math.round(floor) });
    el.textContent = text;
    if (el.classList) el.classList.remove('hidden');
    if (el.setAttribute) el.setAttribute('aria-hidden', 'false');
    return text;
  }

  /**
   * Q19: take the continue line down. It belongs to the title, so Game calls
   * this in startNight(), the moment the title overlay goes.
   * @returns {boolean} false - the line is never on screen after this call
   */
  hideContinueLine() {
    if (this.continueEl && this.continueEl.classList) {
      this.continueEl.classList.add('hidden');
    }
    return false;
  }

  /** Show the how-to-play card (the pause screen's own button opens it). */
  showGuide() {
    return this.guide ? this.guide.show() : false;
  }

  /** Take the how-to-play card down. */
  hideGuide() {
    return this.guide ? this.guide.hide() : false;
  }

  /**
   * Show a sound cue on the subtitle line for SUBTITLE_SECONDS (2 s).
   *
   * The text is a cue, not dialogue: a bracketed direction, then what happened.
   * Either a string table key (see CUE_KEYS in strings.js) or the finished line
   * is accepted. A new cue replaces the one on screen and restarts the 2 s.
   *
   * @param {string} text a cue key from strings.js, or the cue itself
   * @param {{quiet?: boolean}} [options] quiet: a cue that must never take the
   *        line away from anything already on screen (the player's own
   *        footsteps, which would otherwise caption over the Manager's)
   * @returns {boolean} true when the cue went on screen; false when subtitles
   *          are switched off or the cue is empty
   */
  subtitle(text, options = {}) {
    const cue = STRINGS[text] !== undefined ? STRINGS[text] : text;
    if (!cue || typeof cue !== 'string' || cue.trim() === '') return false;
    if (!this.settings.get('subtitles')) {
      this.hideSubtitle();
      return false;
    }
    if (!this.subtitleEl) return false;

    const quiet = Boolean(options && options.quiet);
    const lineUp = this.subtitleEl.classList
      && typeof this.subtitleEl.classList.contains === 'function'
      && !this.subtitleEl.classList.contains('hidden');
    if (quiet && lineUp && !this.quietCue) return false;
    this.quietCue = quiet;

    this.subtitleEl.textContent = cue;
    this.subtitleEl.classList.remove('hidden');
    clearTimeout(this.subtitleTimer);
    this.subtitleTimer = setTimeout(() => this.hideSubtitle(), SUBTITLE_SECONDS * 1000);
    return true;
  }

  /** Take the subtitle line down and drop its timer. */
  hideSubtitle() {
    clearTimeout(this.subtitleTimer);
    this.subtitleTimer = null;
    this.quietCue = false;
    if (this.subtitleEl) this.subtitleEl.classList.add('hidden');
  }

  /**
   * Show the note card: the one card the five floor notes share - the notice on
   * the glass doors, the record and its back page, the expense sheet, the copy
   * job and the pad.
   *
   * The card is read, not answered. It takes no input, holds no key and no
   * focus, has no timer, and this method calls nothing on Game: no onPause, no
   * clock, no Manager. It stays up until hideNote() - it is a thing you read with
   * a man walking the floor.
   *
   * Either a string table key (the note.* keys in strings.js) or the finished
   * text is accepted, the same way subtitle() takes a cue.
   *
   * @param {string} text a note key from strings.js, or the note itself
   * @returns {boolean} true when the card went on screen; false when there is
   *          nothing to show (empty text) or the card is not in the markup
   */
  showNote(text) {
    const body = STRINGS[text] !== undefined ? STRINGS[text] : text;
    if (typeof body !== 'string' || body.trim() === '') return false;
    if (!this.noteEl) return false;
    this.noteEl.textContent = body;
    this.noteEl.classList.remove('hidden');
    return true;
  }

  /**
   * Take the note card down and clear its text.
   * @returns {boolean} false - the card is never on screen after this call
   */
  hideNote() {
    if (this.noteEl) {
      this.noteEl.textContent = '';
      this.noteEl.classList.add('hidden');
    }
    return this.noteVisible;
  }

  /** True while a note card is on screen with something to read on it. */
  get noteVisible() {
    if (!this.noteEl) return false;
    const classes = this.noteEl.classList;
    if (classes && typeof classes.contains === 'function' && classes.contains('hidden')) return false;
    const text = this.noteEl.textContent;
    return typeof text === 'string' && text.trim() !== '';
  }

  /**
   * Open the pause screen: resume, the control map, the options, restart night.
   * Calls onPause, where Game stops the clock and the Manager.
   */
  showPause() {
    if (this.pause) this.pause.show();
    return this.paused;
  }

  /** Close the pause screen. Calls onResume, where Game re-requests the pointer lock. */
  hidePause() {
    if (this.pause) this.pause.hide();
    return this.paused;
  }

  /** True while the pause screen is up. Game must not advance the night then. */
  get paused() {
    return Boolean(this.pause && this.pause.visible);
  }

  /**
   * Draw one frame of HUD state.
   * @param {{clock: object, state: string, noise: number, maxNoise: number,
   *          objective: string, keycard?: number,
   *          floor?: {number: number, name?: string}}} view
   *        floor: the same pair hud.setFloor() takes, when Game would rather
   *        hand it over with the rest of the frame's state.
   */
  update({ clock, state, noise, maxNoise, objective, keycard, floor }) {
    this.clockEl.textContent = clock.label;
    this.renderDeadline(clock);
    this.stateEl.textContent = STRINGS[`hud.state.${state}`] ?? state;
    this.noiseEl.style.width = `${Math.min(100, (noise / maxNoise) * 100)}%`;
    if (floor && typeof floor === 'object') this.setFloor(floor.number, floor.name);
    if (objective) this.setObjective(objective);
    if (typeof keycard === 'number') this.setKeycard(keycard);
  }

  /**
   * Q15: the 9:00 am countdown, beside the clock.
   *
   * It is not a wall-clock timer: it is the building's clock's own end minus its
   * own minutes, the two numbers the HUD is handed every frame (Game.update
   * passes `clock`). So it stops when the clock stops - pausing the night stops
   * the clock, and the countdown with it - and filing a task, which jumps the
   * clock forty minutes, takes forty minutes off the countdown.
   *
   * @param {{minutes?: number, endMinutes?: number}} clock
   * @returns {string} the line now on screen, or '' when the clock cannot say
   */
  renderDeadline(clock) {
    const left = minutesToDeadline(clock);
    this.deadlineMinutes = left;
    const text = deadlineLine(clock);
    if (this.deadlineEl) this.deadlineEl.textContent = text;
    return text;
  }

  /**
   * Q15: the unread-mail counter: '2 unread', or nothing at all when it is 0.
   * @param {number} count how many emails are waiting to be read
   * @returns {number} the count now on screen
   */
  setUnread(count) {
    const value = Number.isFinite(Number(count)) ? Math.max(0, Math.round(Number(count))) : 0;
    this.unreadCount = value;
    if (this.unreadEl) {
      this.unreadEl.textContent = value > 0 ? fill(STRINGS['hud.unread'], { count: value }) : '';
    }
    return value;
  }

  /**
   * Q15: an email has arrived. The counter goes up by one and the element is on
   * screen from that frame. Game calls this from deliverEmail(), on the same
   * frame the chime plays.
   * @returns {number} the count now on screen
   */
  mailArrived() {
    return this.setUnread(this.unreadCount + 1);
  }

  /**
   * Q16: the lift's floor counter - 'LIFT 2' while the car is travelling, and
   * nothing at all (the element empties, so the CSS hides it) when it is not.
   * Game calls this every frame from the lift's own state: the number is the
   * floor the car is passing, never a timer of the HUD's own.
   * @param {number} floor the floor the car is passing; 0 clears the readout
   * @returns {number} the floor now on screen, 0 when the readout is clear
   */
  setLiftCounter(floor) {
    const value = Number.isFinite(Number(floor)) ? Math.max(0, Math.round(Number(floor))) : 0;
    this.liftCounter = value;
    if (this.liftCounterEl) {
      this.liftCounterEl.textContent = value > 0 ? fill(STRINGS['hud.lift.counter'], { floor: value }) : '';
    }
    return value;
  }

  /**
   * Q15: the player has opened the email panel and read the mail. The counter
   * clears - 0, and the element is empty (and so hidden) again.
   * @returns {number} always 0
   */
  clearUnread() {
    return this.setUnread(0);
  }

  /**
   * Say which floor the player is standing on: 'FLOOR 2 · HR'.
   *
   * Game.loadFloor() knows the number and the name (Game.floorNumber,
   * Game.floorName) and is the only thing that does; this is the setter it
   * calls. The label stays hidden until it is told, so a build that has not
   * been wired yet shows no made-up floor.
   *
   * @param {number} number 1..5; 0 or nothing clears the label
   * @param {string} [name] the floor's name from its layout ('HR', 'Finance')
   * @returns {string} the label now on screen, or '' when it is cleared
   */
  setFloor(number, name = '') {
    const value = Number.isFinite(Number(number)) ? Math.round(Number(number)) : 0;
    const label = typeof name === 'string' ? name.trim() : '';
    this.floorNumber = value > 0 ? value : 0;
    this.floorName = this.floorNumber > 0 ? label : '';
    const text = this.floorNumber === 0
      ? ''
      : fill(STRINGS[this.floorName ? 'hud.floor' : 'hud.floor.bare'], {
        number: this.floorNumber,
        name: this.floorName,
      });
    if (this.floorEl) this.floorEl.textContent = text;
    // Which floor the job is on is half of the hint: the other half is where
    // the player is, so a floor change can raise or drop it.
    this.renderLiftHint();
    return text;
  }

  /** Set the objective line (already-translated text from the task system). */
  setObjective(text) {
    this.objectiveText = typeof text === 'string' ? text : '';
    if (this.objectiveEl) {
      this.objectiveEl.textContent = fill(STRINGS['hud.objective'], { text: this.objectiveText });
    }
    this.renderLiftHint();
  }

  /**
   * The line under the objective: 'Take the lift to floor 2' while the job is on
   * a floor the player is not standing on, and nothing once they are there.
   * The objective's own floor comes from the string table (floorOfObjective), so
   * the hint works with no change to what Game hands the HUD; it needs only
   * hud.setFloor() to know where the player is.
   * @returns {string} the hint now on screen, or '' when there is none
   */
  renderLiftHint() {
    if (!this.objectiveHintEl) return '';
    // A prompt the player is standing in (the lift) wins over the standing hint.
    if (this.actionHint) {
      this.objectiveHintEl.textContent = this.actionHint;
      return this.actionHint;
    }
    const target = floorOfObjective(this.objectiveText, this.night);
    const away = target > 0 && this.floorNumber > 0 && target !== this.floorNumber;
    const hint = away ? fill(STRINGS['hud.lift.hint'], { floor: target }) : '';
    this.objectiveHintEl.textContent = hint;
    return hint;
  }

  /**
   * A prompt shown while the player stands at something (the lift): '' clears it.
   * @param {string} text
   */
  setActionHint(text) {
    const next = typeof text === 'string' ? text : '';
    if (next === this.actionHint) return;
    this.actionHint = next;
    this.renderLiftHint();
  }

  /**
   * Set the keycard level shown on the HUD: 'KEYCARD 2'.
   * @param {number} level 0 = no card yet
   */
  setKeycard(level) {
    const value = Number.isFinite(level) ? Math.max(0, Math.round(level)) : 0;
    if (value === this.keycardLevel) return;
    this.keycardLevel = value;
    if (this.keycardEl) this.keycardEl.textContent = fill(STRINGS['hud.keycard'], { level: value });
  }

  /**
   * Show the caught overlay with one of its four lines.
   * It stays up until hideCaught(): there is no key, click or timer here that
   * dismisses it (the 2 s is Game's caught timer, not the UI's).
   * @param {number} index 1..4, wrapping
   */
  showCaught(index = 1) {
    const n = (((Math.round(index) - 1) % CAUGHT_LINE_COUNT) + CAUGHT_LINE_COUNT) % CAUGHT_LINE_COUNT + 1;
    if (this.caughtLineEl) this.caughtLineEl.textContent = STRINGS[`caught.${n}`];
    if (this.caughtEl) this.caughtEl.classList.remove('hidden');
  }

  /** Take the caught overlay down. Called when the 2 s are up. */
  hideCaught() {
    if (this.caughtEl) this.caughtEl.classList.add('hidden');
  }

  /**
   * Show an ending screen: the ending line, its closing paragraph, the five tasks
   * with their state, the time the night took, and the "start a new night" action.
   * One screen, four endings: `data-ending` on #ending says which one is up.
   * @param {'filed'|'left'|'disputed'|'appointed'} kind the ending key from
   *        ENDING_KEYS: filed = Ending A, left = Ending B, disputed = Ending C,
   *        appointed = Ending D; an unknown kind falls back to 'filed'
   * @param {{filedTasks?: string[], timeMinutes?: number, runSeconds?: number|null,
   *          bestSeconds?: number|null, record?: object|null}} [view] the task keys
   *        that were filed, the game minutes the night took, (Q5) the night's real
   *        duration and the best time on this device in seconds, and (Q20) the
   *        night's record from src/systems/NightRecord.js
   */
  showEnding(kind, { filedTasks = [], timeMinutes = 0, runSeconds = null, bestSeconds = null, night = this.night, record = null } = {}) {
    const ending = ENDING_KEYS.includes(kind) ? kind : 'filed';
    const filed = new Set(filedTasks);
    // Q20: the record's own five rows. A caller that hands over no record (a
    // HUD driven on its own, in a test) still gets the two figures the HUD can
    // know for itself - what was filed and the ending - and honest zeros for
    // the rest, never an invented number.
    const nightRecord = {
      ...(record && typeof record === 'object' ? record : {}),
      filed: record && Number.isFinite(Number(record.filed)) ? Number(record.filed) : filed.size,
      filedTotal: record && Number.isFinite(Number(record.filedTotal)) && Number(record.filedTotal) > 0
        ? Number(record.filedTotal)
        : taskKeysFor(Number(night) === 2 ? 2 : 1).length,
    };
    if (!ENDING_KEYS.includes(nightRecord.ending)) nightRecord.ending = ending;
    // Q9: the ending says which night it was. The view's own night wins; a HUD
    // that was never told about one ends on night 1's list.
    const played = Number(night) === 2 ? 2 : 1;
    if (this.endingEl) {
      this.endingEl.dataset.ending = ending;
      this.endingEl.classList.remove('hidden');
    }
    if (this.endingTitleEl) this.endingTitleEl.textContent = STRINGS[`end.title.${ending}`];
    if (this.endingNightEl) {
      this.endingNightEl.textContent = fill(STRINGS['end.night.line'], {
        n: played,
        building: STRINGS[`night.name.${played}`],
      });
    }
    if (this.endingLineEl) this.endingLineEl.textContent = STRINGS[`end.${ending}`];
    if (this.endingParaEl) this.endingParaEl.textContent = STRINGS[`end.para.${ending}`];
    if (this.endingTasksLabelEl) this.endingTasksLabelEl.textContent = STRINGS['end.tasks.label'];
    if (this.endingTimeEl) {
      this.endingTimeEl.textContent = fill(STRINGS['end.time'], { time: this.formatDuration(timeMinutes) });
    }
    // Q5: 'Night time 12:34' and, beside it, 'Best 11:02' - the wall-clock run
    // and the best on this device. A night with no run time (the timer was
    // never started) shows neither line rather than a made-up 0:00.
    this.showRunTime(runSeconds, bestSeconds);
    // Q20: the night's record, one list under the card.
    this.showRecord(nightRecord);
    if (this.restartEl) this.restartEl.textContent = STRINGS['end.restart'];
    // A-10: the ending has exactly one action. The keyboard focus goes to it,
    // so a new night can be started without a pointer.
    if (this.restartEl && typeof this.restartEl.focus === 'function') this.restartEl.focus();
    if (this.endingTasksEl) {
      this.endingTasksEl.textContent = '';
      // Q9: the five tasks the ending lists are the night's own five.
      for (const task of taskKeysFor(played)) {
        const done = filed.has(task);
        const item = document.createElement('li');
        item.className = `ending-task ${done ? 'is-filed' : 'is-missed'}`;
        item.textContent = fill(STRINGS[done ? 'end.task.filed' : 'end.task.missed'], {
          task: STRINGS[`end.task.${task}`],
        });
        this.endingTasksEl.appendChild(item);
      }
    }
  }

  /**
   * Q5: fill the ending screen's run-time row.
   * @param {number|null} runSeconds the night's wall-clock duration, in seconds
   * @param {number|null} bestSeconds the best time on this device, in seconds
   */
  showRunTime(runSeconds, bestSeconds) {
    const run = Number.isFinite(runSeconds) && runSeconds >= 0 ? runSeconds : null;
    const best = Number.isFinite(bestSeconds) && bestSeconds >= 0 ? bestSeconds : null;
    if (this.endingNightTimeEl) {
      this.endingNightTimeEl.textContent = run === null
        ? ''
        : fill(STRINGS['end.nightTime'], { time: formatRunTime(run) });
    }
    if (this.endingBestEl) {
      this.endingBestEl.textContent = best === null
        ? ''
        : fill(STRINGS['end.best'], { time: formatRunTime(best) });
    }
    // An empty row would leave a gap in the card: hide it when neither line has text.
    if (this.endingRunEl && this.endingRunEl.classList) {
      this.endingRunEl.classList.toggle('hidden', run === null && best === null);
    }
  }

  /**
   * Q20: fill the night's record - one small list of what the run did. Five
   * rows, each a label and a figure, built from the record Game handed over
   * (src/systems/NightRecord.js). Every figure is the run's own number; an
   * untouched counter reads its honest zero: 0 filed, 0 times, 0 minutes, and
   * the loudest line's own zero, which is end.record.loud.none.
   * @param {object|null} record the night's record, as recordView() returns it
   * @returns {Array<{id:string, label:string, figure:string}>} what was written
   */
  showRecord(record) {
    const rows = recordRows(record);
    if (this.endingRecordLabelEl) this.endingRecordLabelEl.textContent = STRINGS['end.record.label'];
    if (!this.endingRecordEl) return rows;
    this.endingRecordEl.textContent = '';
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'ending-record-row';
      const label = document.createElement('span');
      label.className = 'ending-record-label';
      label.textContent = row.label;
      const figure = document.createElement('span');
      figure.className = 'ending-record-figure';
      figure.textContent = row.figure;
      item.appendChild(label);
      item.appendChild(figure);
      this.endingRecordEl.appendChild(item);
    }
    return rows;
  }

  /** Hide the ending screens. */
  hideEnding() {
    if (this.endingEl) this.endingEl.classList.add('hidden');
  }

  /**
   * Format game minutes as '2 h 40 m' (or '40 m' under an hour).
   * @param {number} minutes
   */
  formatDuration(minutes) {
    const total = Math.max(0, Math.round(minutes));
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    return hours > 0
      ? fill(STRINGS['end.time.hours'], { hours, minutes: mins })
      : fill(STRINGS['end.time.minutes'], { minutes: mins });
  }

  /**
   * Begin a fresh night: Game's handler if it set one, otherwise a page reload.
   * Game may replace this with `hud.onNewNight = () => ...`.
   */
  newNight() {
    if (typeof this.onNewNight === 'function') return this.onNewNight();
    if (typeof location !== 'undefined' && typeof location.reload === 'function') location.reload();
    return undefined;
  }

  /** Fill the static markup (title overlay, ending labels) from the string table. */
  /**
   * The second-night line on the title: 'Night 2 - the building remembers'.
   * Nothing is written on the first night.
   * @param {number} n the night about to be played (2, 3, ...)
   */
  setNightLine(n) {
    const night = Number.isFinite(n) ? Math.round(n) : 0;
    if (night < 2 || typeof document === 'undefined') return '';
    const hint = document.querySelector('#overlay p:not(.keys)');
    if (!hint) return '';
    const text = (STRINGS['title.night'] || '').replace('{n}', String(night));
    hint.textContent = text;
    return text;
  }

  applyStaticText() {
    const title = document.querySelector('#overlay h1');
    const hint = document.querySelector('#overlay p:not(.keys)');
    const keys = document.querySelector('#overlay .keys');
    // A phone player has no Enter key and no WASD: the title says what the
    // touch layer does. body[data-touch] is set by the touch layer itself.
    const body = typeof document !== 'undefined' ? document.body : null;
    const touch = Boolean(body && body.dataset && body.dataset.touch === 'on');
    if (title) title.textContent = STRINGS['title.heading'];
    if (hint) hint.textContent = STRINGS[touch ? 'title.hint.touch' : 'title.hint'];
    if (keys) keys.textContent = STRINGS[touch ? 'title.keys.touch' : 'title.keys'];
    this.fillNightPicker();
    if (this.restartEl) this.restartEl.textContent = STRINGS['end.restart'];
    if (this.endingTasksLabelEl) this.endingTasksLabelEl.textContent = STRINGS['end.tasks.label'];
  }
}
