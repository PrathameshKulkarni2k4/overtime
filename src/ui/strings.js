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

/** The longest an objective line may be, in characters. */
export const OBJECTIVE_MAX_LENGTH = 60;

/** The number of lines the caught screen cycles through (caught.1 .. caught.4). */
export const CAUGHT_LINE_COUNT = 4;

/** The two endings: 'filed' (Ending A) and 'left' (Ending B). */
export const ENDING_KEYS = ['filed', 'left'];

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
 * The sound cues the subtitle line can caption, in the order they are listed.
 * A cue is '[where] what happened' - never dialogue, never a full sentence.
 */
export const CUE_KEYS = ['cue.lift.ding', 'cue.footsteps.slow', 'cue.printer.start', 'cue.phone.ring'];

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

  // Objective lines - one per task, and one for each end of a task.
  // 60 characters or fewer, one line each.
  'objective.printer': 'Reach the printer room',
  'objective.file': 'Pull your record from the archive',
  'objective.stamp': 'Stamp the expense sheet',
  'objective.server': 'Copy the report from the server room',
  'objective.signature': 'Sign the report in the corner office',
  'objective.filed': 'Take the page to a terminal',
  'objective.done': 'Task filed - wait for the next email',
  'objective.night': 'The doors are unlocked - leave',

  // Pause screen (Esc)
  'pause.heading': 'Paused',
  'pause.resume': 'Resume',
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

  // Email panel labels
  'email.label.from': 'From',
  'email.label.subject': 'Subject',
  'email.empty': '(no mail)',

  // The five task emails. The fifth email's sender is empty on purpose:
  // there is nobody to put in the From line.
  'email.printer.from': 'Facilities',
  'email.printer.subject': 'Re: printer access (floor 2)',
  'email.printer.body':
    'The printer on your floor has been decommissioned.\nPlease use the unit on floor 2. The lift will take you there.\nPlease do not use the stairs.',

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
  'end.restart': 'Start a new night',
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
