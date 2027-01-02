/**
 * Every player-facing string in the game, as a flat key -> string object.
 * No other module may hardcode player-facing text.
 * The email copy is the design book, chapter 22, verbatim.
 *
 * Conventions:
 *  - `{name}` is a placeholder, filled by the caller (see `fill()` in Hud.js).
 *  - The objective lines are one line each and never longer than
 *    OBJECTIVE_MAX_LENGTH (60) characters; tests/ui-strings.test.js enforces it.
 */

/** The five task keys, in the order the night hands them out. */
export const TASK_KEYS = ['printer', 'file', 'stamp', 'server', 'signature'];

/**
 * Q9: the five task keys of the second night (the Annexe), in its own order:
 * the triage desk, the drug trolley, the theatre table, the dispensary counter
 * and the records shelf. TASK_KEYS stays night 1's five, untouched.
 */
export const TASK_KEYS_NIGHT_2 = ['triage', 'trolley', 'theatre', 'dispensary', 'records'];

/** The five task keys of a night: 2 is the Annexe, anything else is night 1. */
export function taskKeysFor(night = 1) {
  return night === 2 ? TASK_KEYS_NIGHT_2 : TASK_KEYS;
}

/**
 * S1: the five filing-payoff emails, one per filed field. The key of the nth
 * field is `filed.<n>`, so the panel reads the mail out of the same table as
 * every other one: email.filed.<n>.from / .subject / .body.
 */
export const FILED_EMAIL_KEYS = ['filed.1', 'filed.2', 'filed.3', 'filed.4', 'filed.5'];

/**
 * S1: the email key a filed field lands, clamped to the five the table holds:
 * the fifth mail is the last one, however many fields are filed.
 * @param {number} filed how many fields are filed now (1 is the first)
 * @returns {string} 'filed.1' .. 'filed.5'
 */
export function filedEmailKey(filed) {
  const n = Number.isFinite(Number(filed)) ? Math.floor(Number(filed)) : 1;
  const i = Math.min(FILED_EMAIL_KEYS.length, Math.max(1, n));
  return FILED_EMAIL_KEYS[i - 1];
}

/** The longest an objective line may be, in characters. */
export const OBJECTIVE_MAX_LENGTH = 60;

/**
 * Which floor each objective line is worked on: the floor whose layout carries
 * the task's object, so the HUD can tell a player who is somewhere else to take
 * the lift. The printer and the terminal are both on floor 1 (Props builds them
 * there and Game.floorInteractables only offers them on floor 1); `filed` is
 * the walk back to the terminal. `done` and `night` have no floor: the job is
 * over, so no hint is given.
 */
export const OBJECTIVE_FLOORS = {
  printer: 1,
  file: 2,
  stamp: 3,
  server: 4,
  signature: 5,
  filed: 1,
};

/**
 * Q9: the floor each of night 2's five objective lines is worked on - the same
 * floors night 1 works its five on, because the Annexe's chain climbs the same
 * shaft. `filed` is the shared line: both nights file at the terminal on floor 1.
 */
export const OBJECTIVE_FLOORS_NIGHT_2 = {
  triage: 1,
  trolley: 2,
  theatre: 3,
  dispensary: 4,
  records: 5,
  filed: 1,
};

/**
 * The floor an objective line is worked on, or 0 when it names none.
 * The match is on the exact string the task system hands the HUD, so the HUD
 * needs no second channel to know where the job is.
 * @param {string} text an objective line from this table
 * @param {number} [night] 2 = the Annexe's five lines, anything else = night 1
 * @returns {number} 1..5, or 0 for a line with no floor (objective.done, objective.night)
 */
export function floorOfObjective(text, night = 1) {
  const table = night === 2 ? OBJECTIVE_FLOORS_NIGHT_2 : OBJECTIVE_FLOORS;
  for (const [task, floor] of Object.entries(table)) {
    if (STRINGS[objectiveKey(task, night)] === text) return floor;
  }
  return 0;
}

/**
 * The string key of an objective line: `objective.<task>` on night 1 and
 * `night2.objective.<task>` on night 2. The filing line and the two task-end
 * lines have no night-2 key of their own - the words hold for both nights.
 * @param {string} task a task id, or 'filed', 'done' or 'night'
 * @param {number} [night]
 * @returns {string} a key in STRINGS
 */
export function objectiveKey(task, night = 1) {
  if (night === 2 && task !== 'filed' && task !== 'done' && task !== 'night') {
    return `night2.objective.${task}`;
  }
  return `objective.${task}`;
}

/**
 * The first-run how-to-play card's lines, in the order they are listed. Five
 * lines: what the email is, how to change floor, how to work the object, where
 * the page is filed, and how to stay quiet. The card reads this list, so a line
 * added here is a line on the card.
 */
export const GUIDE_STEPS = [
  'guide.step.email',
  'guide.step.lift',
  'guide.step.work',
  'guide.step.file',
  'guide.step.quiet',
];

/**
 * Q9: the second night's how-to-play card, its own five lines in the same
 * order: what the email is, how to change floor, how to work the object (the
 * Annexe's first job, named), where the page is filed, and how to stay quiet.
 */
export const GUIDE_STEPS_NIGHT_2 = [
  'guide.night2.step.email',
  'guide.night2.step.lift',
  'guide.night2.step.work',
  'guide.night2.step.file',
  'guide.night2.step.quiet',
];

/**
 * The five how-to-play lines of a night: night 2 is the Annexe's card,
 * anything else is the office's. The card reads this list, so a line added to
 * one of the two is a line on that night's card.
 * @param {number} [night]
 * @returns {string[]} five keys in STRINGS
 */
export function guideStepsFor(night = 1) {
  return night === 2 ? GUIDE_STEPS_NIGHT_2 : GUIDE_STEPS;
}

/** The number of lines the caught screen cycles through (caught.1 .. caught.4). */
export const CAUGHT_LINE_COUNT = 4;

/**
 * The four endings, in the order docs/story/twists.md §4 evaluates them:
 * 'filed' (Ending A), 'left' (Ending B), 'disputed' (Ending C) and
 * 'appointed' (Ending D). The Hud accepts exactly these four kinds in
 * showEnding() and reads end.title.<kind>, end.<kind> and end.para.<kind>.
 */
export const ENDING_KEYS = ['filed', 'left', 'disputed', 'appointed'];

/**
 * The pause screen's touch control map, in the order it is listed. The pause
 * screen picks this list instead of CONTROL_KEYS when body[data-touch] is on,
 * so a phone player reads the controls they have, not a keyboard's.
 */
export const TOUCH_CONTROL_KEYS = [
  'controls.touch.look',
  'controls.touch.move',
  'controls.touch.run',
  'controls.touch.crouch',
  'controls.touch.interact',
  'controls.touch.torch',
  'controls.touch.email',
  'controls.touch.pause',
];

/** The pause screen's control map, in the order it is listed. */
export const CONTROL_KEYS = [
  'controls.look',
  'controls.move',
  'controls.run',
  'controls.crouch',
  'controls.interact',
  'controls.torch',
  'controls.email',
  'controls.pause',
];

/**
 * The pause screen's gamepad control map (Q3), in the order it is listed. The
 * pause screen adds these rows under the keyboard map while a pad is plugged
 * in and drops them again when it is not, so a player with no pad reads the
 * eight rows they always did.
 */
export const GAMEPAD_CONTROL_KEYS = [
  'controls.gamepad.move',
  'controls.gamepad.look',
  'controls.gamepad.interact',
  'controls.gamepad.crouch',
  'controls.gamepad.torch',
  'controls.gamepad.pause',
];

/**
 * The sound cues the subtitle line can caption, in the order they are listed.
 * A cue is '[where] what happened' - never dialogue, never a full sentence.
 */
export const CUE_KEYS = ['cue.lift.ding', 'cue.footsteps.slow', 'cue.printer.start', 'cue.phone.ring'];

/**
 * The sound-recipe captions (Q4: 13, Q12: 18), in the order src/audio/recipes.js
 * lists them. These are the keys a recipe row's `subtitleKey` names; CUE_KEYS
 * above is the four fixed lines the game says by hand. Together with the three
 * footstep variants (SUBTITLE_VARIANT_KEYS) they are every subtitle string.
 */
export const SUBTITLE_KEYS = [
  'sub.footstep_manager',
  'sub.caught_sting',
  'sub.footstep_carpet',
  'sub.keyboard',
  'sub.printer',
  'sub.stamp',
  'sub.phone_ring',
  'sub.server_beep',
  'sub.lift_ding',
  'sub.email_chime',
  'sub.hum',
  'sub.lamp_buzz',
  'sub.ambient_bed',
  // Q12: the building's night sounds, in recipe-table order after the bed.
  'sub.hvac_hum',
  'sub.rain_glass',
  'sub.printer_far',
  'sub.door_far',
  'sub.lift_ding_far',
  // Q15: the new-mail ping that plays when an email arrives in the panel.
  'sub.new_mail',
  // Q17: the badge reader at the lift, when the Manager walks past it.
  'sub.badge_beep',
];

/**
 * Q17 — the building's own paperwork, as keys into the table below.
 *
 * The desk monitors and the noticeboard draw their words from this table like
 * everything else in the game: no text is typed into a canvas texture in code.
 * `MONITOR_STRING_KEYS` is the atlas order of the monitor screens — one panel
 * of the atlas per key, in this order — and `NOTICEBOARD_RULE_KEYS` is the
 * noticeboard's list, top to bottom, under its heading and above its footer.
 */
export const MONITOR_STRING_KEYS = [
  'screen.session.expired',
  'screen.session.signin',
  'screen.session.locked',
  'screen.session.monday',
];

export const NOTICEBOARD_HEADING_KEY = 'noticeboard.heading';
export const NOTICEBOARD_RULE_KEYS = [
  'noticeboard.rule.1',
  'noticeboard.rule.2',
  'noticeboard.rule.3',
  'noticeboard.rule.4',
  'noticeboard.rule.5',
];
export const NOTICEBOARD_FOOTER_KEY = 'noticeboard.footer';

/** The three footstep states the player's own cue is captioned by. */
export const SUBTITLE_VARIANT_KEYS = [
  'sub.footstep_carpet.walk',
  'sub.footstep_carpet.crouch',
  'sub.footstep_carpet.sprint',
];

/** The direction tags a subtitle cue may open with. */
export const SUBTITLE_DIRECTIONS = [
  'behind you',
  'left',
  'right',
  'near',
  'far',
  'above',
  'below',
];

/** How long one subtitle cue stays on screen, in seconds. */
export const SUBTITLE_SECONDS = 2;

/** The longest a subtitle cue may be, in characters. */
export const SUBTITLE_MAX_LENGTH = 60;

export const STRINGS = {
  // Title / start overlay
  'title.heading': 'OVERTIME',
  'title.hint': 'Click or press Enter to look around',
  'title.keys': 'WASD move · Shift run · C crouch · E interact · Tab email · Esc pause',

  // HUD
  'hud.objective': 'Objective: {text}',
  'hud.keycard': 'KEYCARD {level}',
  'hud.stamp': 'v{version} · built {time}',
  'hud.state.patrol': 'patrol',
  'hud.state.investigate': 'investigate',
  'hud.state.chase': 'chase',

  // The floor the player is standing on: 'FLOOR 2 · HR'. Set by hud.setFloor().
  'hud.floor': 'FLOOR {number} · {name}',
  // The same line when the floor has no name to give.
  'hud.floor.bare': 'FLOOR {number}',
  // Said under the objective when the job is on another floor: plain words,
  // so a player who cannot find the lift is told what to do with it.
  'hud.lift.call': 'Hold E — call the lift',
  'hud.lift.ride': 'Hold E — ride to floor {floor}',
  'hud.lift.coming': 'The lift is coming…',
  'hud.lift.hint': 'Take the lift to floor {floor}',
  // Q16: the lift's floor counter, in the top strip while the car is
  // travelling: 'LIFT 2'. It ticks as the car passes each floor and is empty
  // (so hidden) the moment the ride ends - Hud.setLiftCounter(0).
  'hud.lift.counter': 'LIFT {floor}',

  // Q15: the inbox is the tension. The countdown to the end of the night sits
  // beside the clock - 'to 9:00 am · 42 min' - and is read from the building's
  // own clock, the one the HUD already shows, so it never runs while paused.
  'hud.deadline': 'to {time} · {minutes} min',
  // The unread counter in the same strip: '2 unread'. Nothing on screen when
  // the inbox is empty (Hud.setUnread() clears the element).
  'hud.unread': '{count} unread',
  // Its accessible name, so the count is never carried by the glyph alone.
  'hud.unread.label': 'Unread emails',

  // Objective lines - one per task, and one for each end of a task.
  // 60 characters or fewer, one line each. Each one says what to DO and WHICH
  // FLOOR; OBJECTIVE_FLOORS above is the floor each line names.
  'objective.printer': 'Floor 1 · Hold E at the printer',
  'objective.file': 'Floor 2 · Hold E at the archive cabinet',
  'objective.stamp': 'Floor 3 · Hold E at the expense sheet',
  'objective.server': 'Floor 4 · Hold E at the server terminal',
  'objective.signature': 'Floor 5 · Sign the report in the corner office',
  'objective.filed': 'Floor 1 · Hold E at the terminal to file',
  'objective.done': 'Task filed - wait for the next email',
  'objective.night': 'The doors are unlocked - leave',

  // The first-run how-to-play card. Shown once on the first start (a
  // localStorage flag), and again from the pause screen's How to play button.
  // One line each, short enough for a 360 px phone.
  'guide.heading': 'How to play',
  'guide.step.email': 'Read the email: Tab, or the Email button',
  'guide.step.lift': 'Take the lift: hold E, or the Interact button',
  'guide.step.work': 'Hold E on the object until the ring fills',
  'guide.step.file': 'Ride back to floor 1 and file it at the terminal',
  'guide.step.quiet': 'Stay quiet: running is loud, crouch is quiet',
  'guide.note': 'Open this again from the pause screen.',
  'guide.close': 'Got it',

  // Pause screen (Esc)
  'pause.heading': 'Paused',
  'pause.resume': 'Resume',
  // The button that reopens the how-to-play card from the pause screen.
  'pause.guide': 'How to play',
  'pause.hint': 'Esc — resume',
  // The same line on a touch device, where there is no Esc key
  'pause.hint.touch': 'Tap Resume to carry on',
  'pause.controls.heading': 'Controls',
  'pause.restart': 'Restart night',
  'pause.restart.question': 'Restart the night? Everything filed is lost.',
  'pause.restart.yes': 'Restart the night',
  'pause.restart.no': 'Stay paused',
  // The frame-time readout: the average frame time, the draw calls and the
  // preset in force - the numbers Game measures, never a guess from the UI.
  'pause.stats': '{frameMs} ms · {drawCalls} draws · {quality}',
  'pause.stats.over': ' · over budget',
  'pause.stats.label': 'Frame time',

  // The pause screen's control map, one line per row
  'controls.look': 'Mouse — look',
  'controls.move': 'W A S D — move',
  'controls.run': 'Shift — run (loud)',
  'controls.crouch': 'C — crouch (quiet)',
  'controls.interact': 'E — interact, hold to work',
  'controls.torch': 'F — torch',
  'controls.email': 'Tab — objective and email log',
  'controls.pause': 'Esc — pause',

  // The pause screen's touch control map (TOUCH_CONTROL_KEYS), one line per row
  'controls.touch.look': 'Right half — drag to look',
  'controls.touch.move': 'Left half — drag to move',
  'controls.touch.run': 'Stick past the ring — run (loud)',
  'controls.touch.crouch': 'Crouch button — crouch (quiet)',
  'controls.touch.interact': 'Interact button — hold to work',
  'controls.touch.torch': 'Torch button — torch',
  'controls.touch.email': 'Email button — objective and email log',
  'controls.touch.pause': 'Pause button — pause',

  // The pause screen's gamepad map (Q3, GAMEPAD_CONTROL_KEYS): listed under the
  // keyboard map while a pad is plugged in, so a player holding one reads the
  // controls they have. The buttons are not bindable, so no line here follows
  // a rebind - the keyboard rows above already do.
  'controls.gamepad.move': 'Left stick — move',
  'controls.gamepad.look': 'Right stick — look',
  'controls.gamepad.interact': 'A — interact, hold to work',
  'controls.gamepad.crouch': 'B — crouch (quiet)',
  'controls.gamepad.torch': 'X — torch',
  'controls.gamepad.pause': 'Start — pause',

  // Key rebinding (Q2): the controls panel that opens from the pause card, and
  // the names of the ten actions in it. One line each, so a phone can read them.
  'bind.open': 'Controls',
  'bind.heading': 'Controls',
  'bind.note': 'Press a control, then press the key it should use. Esc cancels.',
  'bind.listening': 'Press a key…',
  'bind.status.listening': 'Press a key for {action}. Esc cancels.',
  'bind.saved': '{action} is now {key}.',
  'bind.swapped': '{action} is now {key}; {other} moved to {old}.',
  'bind.cancelled': 'Left as it was.',
  'bind.refused': 'That key cannot be bound. Press another.',
  'bind.reset': 'Reset to defaults',
  'bind.reset.done': 'Controls back to their defaults.',
  'bind.close': 'Done',
  'bind.button.label': '{action}: {key}. Press to change.',
  // The ten actions the binding table names, in the order the panel lists them
  'bind.action.forward': 'Move forward',
  'bind.action.back': 'Move back',
  'bind.action.left': 'Strafe left',
  'bind.action.right': 'Strafe right',
  'bind.action.sprint': 'Sprint',
  'bind.action.crouch': 'Crouch',
  'bind.action.interact': 'Interact and hide',
  'bind.action.torch': 'Torch',
  'bind.action.email': 'Email log',
  'bind.action.pause': 'Pause',
  // The key names a binding row and the pause card's control map read out:
  // the codes whose browser name is not the word a player uses for the key.
  'key.shift': 'Shift',
  'key.ctrl': 'Ctrl',
  'key.alt': 'Alt',
  'key.meta': 'Meta',
  'key.esc': 'Esc',
  'key.space': 'Space',
  'key.tab': 'Tab',
  'key.enter': 'Enter',
  'key.backspace': 'Backspace',
  'key.delete': 'Delete',
  'key.capslock': 'Caps Lock',
  'key.arrowup': 'Up arrow',
  'key.arrowdown': 'Down arrow',
  'key.arrowleft': 'Left arrow',
  'key.arrowright': 'Right arrow',

  // The touch layer's own words: the button labels, the stick, the hint
  'touch.label': 'Touch controls',
  'touch.move.label': 'Move — drag on the left half',
  'touch.look.label': 'Look — drag on the right half',
  'touch.interact': 'Interact',
  'touch.crouch': 'Crouch',
  'touch.torch': 'Torch',
  'touch.email': 'Email',
  'touch.pause': 'Pause',
  'touch.run': 'RUN',
  'touch.rotate': 'Turn your phone sideways',
  // The title screen on a touch device: the hint and the key list both
  'title.hint.touch': 'Tap to start the night',
  'title.keys.touch': 'Left half move · right half look · buttons for the rest',

  // Options panel, inside the pause screen. Every option is a setting.
  'options.heading': 'Options',
  'options.reset': 'Reset to defaults',
  'options.note': 'Options are saved on this device.',
  'options.value.plain': '{value}',
  'options.value.percent': '{value}%',
  'options.value.degrees': '{value}°',
  'options.on': 'On',
  'options.off': 'Off',
  'options.hold': 'Hold',
  'options.toggle': 'Toggle',
  'options.difficulty.assisted': 'Assisted',
  'options.difficulty.standard': 'Standard',
  'options.difficulty.overtime': 'Overtime',
  'options.quality.low': 'Low',
  'options.quality.medium': 'Medium',
  'options.quality.high': 'High',
  'options.mouseSensitivity.label': 'Mouse sensitivity',
  'options.invertY.label': 'Invert Y',
  'options.fov.label': 'Field of view',
  'options.headBob.label': 'Head bob',
  'options.reduceFlicker.label': 'Reduce flicker',
  'options.reduceMotion.label': 'Reduce motion',
  'options.subtitles.label': 'Subtitles',
  'options.hudScale.label': 'HUD scale',
  'options.holdToInteract.label': 'Hold to interact',
  'options.difficulty.label': 'Difficulty',
  'options.quality.label': 'Graphics quality',

  // Subtitle line: sound cues, not dialogue. '[where] what happened'.
  'subtitle.label': 'Sound cue',
  'cue.lift.ding': '[behind you] a lift dings',
  'cue.footsteps.slow': '[left] footsteps, slow',
  'cue.printer.start': '[far] a printer starts',
  'cue.phone.ring': '[far] a phone rings',

  // The sound recipes, captioned (Q4: 13, Q12: the building's five night
  // sounds): one key per row of
  // src/audio/recipes.js, named by that row's `subtitleKey`. The wording is the
  // recipe's own subtitle column, word for word — the direction, when there is
  // one, is added by src/audio/subtitles.js from the real pan, so these lines
  // carry no bracket of their own. tests/audio-subtitles.test.js holds the two
  // tables together: one key per recipe, none empty.
  'sub.footstep_manager': 'footsteps, heavy',
  'sub.caught_sting': 'caught',
  'sub.footstep_carpet': 'footsteps, slow',
  // the player's footstep, by state (RECIPES.footstep_carpet.variantKeys)
  'sub.footstep_carpet.walk': 'footsteps, slow',
  'sub.footstep_carpet.crouch': 'footsteps, quiet',
  'sub.footstep_carpet.sprint': 'footsteps, running',
  'sub.keyboard': 'keyboard clatter',
  'sub.printer': 'a printer starts',
  'sub.stamp': 'a stamp comes down',
  'sub.phone_ring': 'a phone rings',
  'sub.server_beep': 'a server beeps',
  'sub.lift_ding': 'the lift dings',
  'sub.email_chime': 'a new email',
  'sub.hum': 'fluorescent hum',
  'sub.lamp_buzz': 'a lamp buzzes',
  'sub.ambient_bed': 'the building hums',

  // Q12: the building's night sounds - the air, the rain, a printer and a door
  // somewhere else, a lift on a floor you are not on. Same voice: a short
  // lowercase phrase, no full stop, no direction of its own.
  'sub.hvac_hum': 'the air conditioning hums',
  'sub.rain_glass': 'rain on the glass',
  'sub.printer_far': 'a printer spools, far off',
  'sub.door_far': 'a door closes, another floor',
  'sub.lift_ding_far': 'a lift dings, far off',
  // Q15: the cue for the new-mail ping (recipe new_mail).
  'sub.new_mail': 'new mail in the inbox',
  // Q17: the badge reader at the lift (recipe badge_beep).
  'sub.badge_beep': 'a badge reader beeps',

  // Q17: the building's own paperwork. The desk monitors, in the voice of the
  // caught lines (caught.1-caught.4) - a session, not an employee. One panel of
  // the screen atlas per key in MONITOR_STRING_KEYS, in that order.
  'screen.session.expired': 'Session expired.',
  'screen.session.signin': 'Sign in to continue.',
  'screen.session.locked': 'Locked. Please contact your manager.',
  // The one wrong detail, never explained: nobody was signed in on Monday.
  'screen.session.monday': 'Last sign-in: Monday, 9:00 am.',

  // Q17: the noticeboard by the lift - the building's rules, posted by
  // Facilities. NOTICEBOARD_RULE_KEYS in order, under the heading and above the
  // footer. Nothing here contradicts docs/story/twists.md: the building closes
  // at 20:14, there are no stairs, and Monday is when a record is read.
  'noticeboard.heading': 'BUILDING RULES',
  'noticeboard.rule.1': 'This building closes at 20:14.',
  'noticeboard.rule.2': 'Anything left inside will be actioned on Monday.',
  'noticeboard.rule.3': 'Please do not use the stairs. There are no stairs.',
  'noticeboard.rule.4': 'The lift serves all five floors. Please do not count them.',
  'noticeboard.rule.5': 'Report anything still working to Facilities.',
  'noticeboard.footer': 'Posted by Facilities. Reviewed every Monday.',

  // Email panel labels
  'email.label.from': 'From',
  'email.label.subject': 'Subject',
  'email.empty': '(no mail)',

  // The five task emails. The fifth email's sender is empty on purpose:
  // there is nobody to put in the From line.
  'email.printer.from': 'Facilities',
  'email.printer.subject': 'Re: printer access',
  'email.printer.body':
    'The printer on your floor has been decommissioned.\nPlease use the unit in reception, by the glass doors. It is the only one left.\nPlease do not use the stairs.',

  'email.file.from': 'HR Automated',
  'email.file.subject': 'Records request - action required',
  'email.file.body':
    'A record has been created in your name, dated Monday.\nPlease review it in the archive on floor 2 and confirm the details are correct.\n\nThe archive door is unlocked for you.',

  'email.stamp.from': 'Finance Ops',
  'email.stamp.subject': 'Expense sheet - signature required',
  'email.stamp.body':
    'An expense sheet is waiting on the finance desk on floor 3.\nPlease stamp it before you leave.\n\nNote: the floor is running a little loud tonight.',

  'email.server.from': 'IT Service Desk',
  'email.server.subject': 'Ticket 4417 - copy the report',
  'email.server.body':
    'We need a copy of the report on the server before 9:00 am.\nThe terminal is in the server room on floor 4.\n\nPlease note that the lift on that floor is being serviced.',

  'email.signature.from': '',
  'email.signature.subject': 'The report is due.',
  'email.signature.body':
    'The corner office on floor 5 is open.\nThe pad is on the desk.\n\nHe is already there.',

  // S1: the filing payoff. A filed field lands one of these in the inbox -
  // the building answering, one step at a time. Night-neutral: both nights
  // file fields, and the building is the same building. Read by EmailPanel
  // through the ordinary email.<key>.* lookup (see filedEmailKey).
  'email.filed.1.from': 'Building Services',
  'email.filed.1.subject': 'Field 1 filed - lights adjusted',
  'email.filed.1.body':
    'Field 1 is filed.\nThe floor has been dimmed a step.\nHe walks a little quicker now.',
  'email.filed.2.from': 'Building Services',
  'email.filed.2.subject': 'Field 2 filed - lights adjusted',
  'email.filed.2.body':
    'Field 2 is filed.\nAnother step off the lights.\nHe hears a little further.',
  'email.filed.3.from': 'Building Services',
  'email.filed.3.subject': 'Field 3 filed - lights adjusted',
  'email.filed.3.body':
    'Field 3 is filed.\nThe floor is dimmer again.\nTwo fields left to file.',
  'email.filed.4.from': 'Building Services',
  'email.filed.4.subject': 'Field 4 filed - lights adjusted',
  'email.filed.4.body':
    'Field 4 is filed.\nThe lights are down to their floor.\nOne field left.',
  'email.filed.5.from': 'Building Services',
  'email.filed.5.subject': 'Field 5 filed - the record is complete',
  'email.filed.5.body':
    'Field 5 is filed.\nThe lights stay where they are.\nThere is nothing left to file.',

  // The three reminders
  'reminder.printer':
    'From: Facilities\nSubject: Re: printer access\n\nThis is a reminder that the printer on your floor has been decommissioned.',
  'reminder.file': 'From: HR Automated\nSubject: Records request\n\nYour record is still pending.',
  'reminder.server':
    'From: IT Service Desk\nSubject: Ticket 4417\n\nYour ticket is still open. The night is still open.',

  // Caught screen (one line is shown)
  'caught.1': 'Your session has expired.',
  'caught.2': 'You have been signed out.',
  'caught.3': 'Thank you for your patience.',
  'caught.4': 'Please try again later.',

  // Ending lines
  'end.filed': 'The report is filed. Nobody is in yet.',
  'end.left': 'You can leave. It will still be due on Monday.',

  // Ending screens
  'end.title.filed': 'Ending A - the night is over',
  'end.title.left': 'Ending B - the night is over',
  'end.tasks.label': 'The night',
  'end.task.filed': '{task} - filed',
  'end.task.missed': '{task} - not filed',
  'end.task.printer': 'Printer page',
  'end.task.file': 'Your record',
  'end.task.stamp': 'Expense sheet',
  'end.task.server': 'Server copy',
  'end.task.signature': 'Signature',
  'end.time': 'Time taken: {time}',
  'end.time.hours': '{hours} h {minutes} m',
  'end.time.minutes': '{minutes} m',
  // Q5: the night's real duration, and the best on this device. Both read a
  // speedrun clock ('12:34'), formatted by formatRunTime() in Clock.js.
  'end.nightTime': 'Night time {time}',
  'end.best': 'Best {time}',
  'end.restart': 'Start a new night',

  // Q20: the night's record - the one small list under the ending card that
  // says what the run actually did. Five rows, each a label and a figure; the
  // figures are the run's own numbers (src/systems/NightRecord.js). Every cause
  // the record can name has a line here, and a run that never made a noise
  // reads 'nothing' rather than a made-up number. Flat voice, no exclamation
  // marks, and short enough for the 360 px card: the label is 15 characters at
  // most, the figure 14.
  'end.record.label': 'What the night did',
  'end.record.filed': 'Fields filed',
  'end.record.filed.value': '{filed} / {total}',
  'end.record.caught': 'Caught',
  'end.record.caught.one': '1 time',
  'end.record.caught.many': '{n} times',
  'end.record.minutes': 'Minutes lost',
  'end.record.minutes.value': '{minutes}',
  'end.record.loudest': 'Loudest',
  'end.record.ending': 'Ending',
  // The loudest thing the player did, one line per cause the record knows.
  'end.record.loud.sprint': 'a sprint',
  'end.record.loud.walk': 'a walk',
  'end.record.loud.crouch': 'a crouch',
  'end.record.loud.phone': 'a phone',
  'end.record.loud.printer': 'the printer',
  'end.record.loud.lift': 'the lift',
  'end.record.loud.work': 'the job you held',
  'end.record.loud.reply': 'the reply',
  'end.record.loud.battery': 'a battery swap',
  'end.record.loud.other': 'something else',
  // Nothing was ever loud: the honest zero, in words.
  'end.record.loud.none': 'no noise at all',
  // The ending reached, in the record's own words - the same four phrases the
  // ending titles carry (the record stands, the seat is filled).
  'end.record.ending.filed': 'the report is filed',
  'end.record.ending.left': 'left early',
  'end.record.ending.disputed': 'the record stands',
  'end.record.ending.appointed': 'the seat is filled',
  // A record with no ending on it at all (no kind was passed): said plainly
  // rather than filled in with a guess.
  'end.record.ending.none': 'not recorded',

  // ------------------------------------------------------------------ the story
  // The whole block from docs/story/twists.md §7, verbatim and in the order it
  // is revealed: the five floor notes and their prompts, the three sound cues,
  // the reply to the blank sender, the four endings' paragraphs and titles, and
  // the second-night hook. Every key here is new; no key above was edited.
  'note.reception':
    'OUT OF HOURS\nThis building closes at 20:14.\nAnything left inside will be\nactioned on Monday.',
  'hud.note.read':
    'Hold E — read the notice',
  'note.record':
    'RECORD\nCreated: Friday 20:14\nDated: Monday\nFields complete: 1 of 5\nSigned by: (blank)',
  'note.record.back':
    'RECORD (continued)\nPosition: held\nHolder: see field 5\nField 5 is a signature.',
  'hud.record.read':
    'Hold E — turn the record over',
  'note.sheet':
    'EXPENSE SHEET\nOvertime: 1 night, 12 h 46 m\nPrevious claims: 41\nApproved by: (blank)',
  'note.server':
    'COPY JOB 4417\nFrom: pending  To: Monday\nCopies on file: 41\nOwner: Manager\nStatus: walking',
  'cue.terminal.tick':
    '[near] a terminal ticks, slowly',
  'note.pad':
    'Please sign below.\nBy signing, you confirm\nthe record is complete.',
  'note.pad.signed':
    'Signed.\nThe record has been sent.',
  'email.signature.from.signed':
    'You',
  'hud.state.absent':
    'not on this floor',
  'cue.rearrange.stop':
    '[far] the building settles and stops',
  'cue.lift.ding.elsewhere':
    '[far] a lift dings on another floor',
  'hud.terminal.notYet': 'Not yet — print the page first',
  'hud.terminal.reply':
    'Hold E — reply to the blank sender',
  'hud.terminal.replied':
    'Replied. The sender is you.',
  'end.title.disputed':
    'Ending C - the record stands',
  'end.title.appointed':
    'Ending D - the seat is filled',
  'end.disputed':
    'The objection is noted. The record is filed.',
  'end.appointed':
    'You did not leave. The position is filled.',
  'end.para.filed':
    'The report is on the desk.\nNobody is in to read it.\nIt will be read on Monday, by whoever is.',
  'end.para.left':
    'You are outside at 9:00 am.\nThe record is still pending.\nThe building closes again at 20:14.',
  'end.para.disputed':
    'You replied to a message with no sender.\nThe reply was received.\nIt is attached to the record.\nThe record is filed.',
  'end.para.appointed':
    'The record is signed and the desk is taken.\nYou will read Monday yourself.\nThe building did not keep you.',
  'title.night':
    'Night {n} - the building remembers',
  'note.record.again':
    'RECORD\nSigned by: you\nDated: Monday\nFiled: last night',
  // Q19: the continue line on the title, beside the start button, when the
  // last night was left unfinished. The floor is the one the save holds.
  'title.continue': 'Continue — floor {floor}',

  // ------------------------------------------------------------------ S2: the desk drawers
  // What a drawer holds, one card per kind (src/systems/DrawerLoot.js). The
  // same four lines on both nights: a drawer is a drawer. Each line stays
  // inside the 40-character note card the rest of these are drawn on. This
  // block sits above the night-2 block, which stays the table's last block.
  'loot.battery':
    'DESK DRAWER\nA spare battery.\nOne more for the torch.',
  'loot.keycard':
    'DESK DRAWER\nA keycard with a higher\nnumber on it.',
  'loot.note':
    'DESK DRAWER\nA note in a hand not yours:\nDo not file the last one.',
  'loot.phone':
    'DESK DRAWER\nA desk phone, off the hook.\nIt starts to ring.',

  // ------------------------------------------------------------------ Q9: night 2
  // The second building (the Annexe, the disused hospital wing the office
  // shares a lift shaft with). Every key below is new and starts with a
  // night-2 prefix, so no night-1 string is touched: the five task emails and
  // the three reminders live under `email.night2.*` / `reminder.night2.*`,
  // the five objective lines under `night2.objective.*`, and the how-to-play
  // card's own five lines under `guide.night2.step.*`.
  //
  // The voice is the first night's, unchanged (docs/story/twists.md): flat,
  // polite, no exclamation marks, one wrong detail per piece of text and
  // never explained, nobody says ghost, dead, loop or it is you.

  // The night picker on the title, and the ending's line saying which night it
  // was. The names are the two buildings, as the picker labels them.
  'title.pick.label': 'Choose a night',
  'title.pick.1': 'Night 1 - the office',
  'title.pick.2': 'Night 2 - The Annexe',
  'night.name.1': 'the office',
  'night.name.2': 'The Annexe',
  'end.night.line': 'Night {n} - {building}',

  // Night 2's five objective lines. One line each, 49 characters or fewer so
  // the 'Objective: ' prefix (11) keeps the rendered line inside the 60 the
  // night-1 lines are held to. The filing line and the two task-end lines are
  // night 1's own: the terminal is still on floor 1 and the wording still holds.
  'night2.objective.triage': 'Floor 1 · Hold E at the triage desk',
  'night2.objective.trolley': 'Floor 2 · Hold E at the drug trolley',
  'night2.objective.theatre': 'Floor 3 · Hold E at the theatre table',
  'night2.objective.dispensary': 'Floor 4 · Hold E at the dispensary counter',
  'night2.objective.records': 'Floor 5 · Hold E at the records shelf',

  // The five night-2 task emails, in the order the night hands them out. The
  // one wrong detail, in order: a full waiting room, a ward in use, a list
  // running to time, the only printer left, and a file signed before you
  // arrived. None of them is explained.
  'email.night2.triage.from': 'Triage',
  'email.night2.triage.subject': 'Waiting list - please confirm',
  'email.night2.triage.body':
    'Your name has been added to the waiting list for this evening.\nPlease confirm at the triage desk on floor 1.\n\nThe waiting room is at capacity.',

  'email.night2.trolley.from': 'Ward Clerical',
  'email.night2.trolley.subject': 'Drug trolley - round not recorded',
  'email.night2.trolley.body':
    'The drug trolley on floor 2 has not been signed out.\nPlease complete the round and return the trolley to the far end of the ward.\n\nBoth bays are in use tonight.',

  'email.night2.theatre.from': 'Theatre Scheduling',
  'email.night2.theatre.subject': 'Theatre list - one name on it',
  'email.night2.theatre.body':
    'The theatre on floor 3 has been held open for you.\nPlease prepare the table and keep hold of it until the light is off.\n\nThe list is running to time.',

  'email.night2.dispensary.from': 'Pharmacy Stock',
  'email.night2.dispensary.subject': 'Dispensary label - reprint required',
  'email.night2.dispensary.body':
    'The label on the dispensary counter has printed incorrectly.\nPlease reprint it at the dispensary on floor 4. It is the only printer left.\nPlease do not use the stairs.',

  'email.night2.records.from': 'Records Office',
  'email.night2.records.subject': 'The file is due.',
  'email.night2.records.body':
    'The archive on floor 5 is open.\nThe file is on the top shelf, in your name.\n\nIt was signed before you arrived.',

  // The three night-2 reminders, in the shape of night 1's three.
  'reminder.night2.triage':
    'From: Triage\nSubject: Waiting list\n\nYour name is still on the waiting list.',
  'reminder.night2.trolley':
    'From: Ward Clerical\nSubject: Drug trolley\n\nThe round is still open.',
  'reminder.night2.dispensary':
    'From: Pharmacy Stock\nSubject: Dispensary label\n\nThe label is still waiting to be reprinted.',

  // The five night-2 task names the ending screen lists, one per task.
  'end.task.triage': 'Triage desk',
  'end.task.trolley': 'Drug trolley',
  'end.task.theatre': 'Theatre table',
  'end.task.dispensary': 'Dispensary label',
  'end.task.records': 'Records file',

  // The how-to-play card's five lines on night 2. The same five things as
  // night 1's card, in the Annexe's own words: the third line names the first
  // job the night-2 email asks for.
  'guide.night2.step.email': 'Read the email: Tab, or the Email button',
  'guide.night2.step.lift': 'Take the lift: hold E, or the Interact button',
  'guide.night2.step.work': 'Hold E at the triage desk until the ring fills',
  'guide.night2.step.file': 'Ride back to floor 1 and file it at the terminal',
  'guide.night2.step.quiet': 'Stay quiet: running is loud, crouch is quiet',

  // The Manager's night-2 state word: he is standing at a lift, waiting.
  'hud.state.wait': 'waiting at the lift',

  // ------------------------------------------------------------------ R2: the Annexe's own notes
  // Night 2's five floors were showing night 1's text - the HR record, the
  // expense sheet, the copy job - on the hospital's own furniture. These are
  // the Annexe's five notes, one per floor, in the same voice and the same
  // order of reveals (docs/story/twists.md 2): the building is closed and
  // what is left in it is seen on Monday; the card in the ward is you; the
  // theatre list has been run 41 times before; the reprint is job 4417 and its
  // owner is walking; and the file on the top shelf was signed before you
  // arrived. Every key is new and starts with note.night2., so no night-1
  // string is touched: NOTE_KEYS in src/systems/Notes.js is still the office's
  // five. The same 40 characters a line and 5 lines as every other note card.
  'note.night2.triage':
    'THE ANNEXE\nClosed to admissions\nAnyone still in the waiting\nroom is seen on Monday.',
  'note.night2.trolley':
    'ADMISSION CARD\nWard: the Annexe\nAdmitted: Friday 20:14\nBeds filled: 1 of 5\nSigned for by: (blank)',
  'note.night2.trolley.back':
    'ADMISSION CARD (continued)\nWard: the Annexe\nBed: held\nOccupant: whoever signs\nBed 5 is a signature.',
  'note.night2.trolley.again':
    'ADMISSION CARD\nWard: the Annexe\nSigned for by: you\nFiled: last night',
  'note.night2.theatre':
    'THEATRE LIST (the Annexe)\nOperations booked: 42\nPrevious lists: 41\nRunning to time.\nSurgeon: (blank)',
  'note.night2.dispensary':
    'REPRINT 4417 (the Annexe)\nFrom: pending  To: Monday\nLabels on file: 41\nOwner: Manager\nStatus: walking',
  'note.night2.records':
    'THE ANNEXE FILE\nSigned before you arrived.\nPlease sign below.\nBy signing, you confirm\nthe file is complete.',
};

/**
 * Fill `{name}` placeholders in a string from the table.
 * An unknown placeholder is left as-is so a missing value is visible, not blank.
 * @param {string} template a value from STRINGS
 * @param {Record<string, string|number>} values
 * @returns {string}
 */
export function fill(template, values) {
  return String(template ?? '').replace(/\{(\w+)\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match,
  );
}
