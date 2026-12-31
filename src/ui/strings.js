/**
 * Every player-facing string in the game, as a flat key -> string object.
 * No other module may hardcode player-facing text.
 * The email copy is the design book, chapter 22, verbatim.
 */
export const STRINGS = {
  // Title / start overlay
  'title.heading': 'OVERTIME',
  'title.hint': 'Click to look around',
  'title.keys': 'WASD move · Shift run · C crouch · E interact · Tab email · Esc release',

  // HUD
  'hud.objective': 'Objective: {text}',
  'hud.stamp': 'v{version} · built {time}',
  'hud.state.patrol': 'patrol',
  'hud.state.investigate': 'investigate',
  'hud.state.chase': 'chase',

  // Objective lines
  'objective.printer': 'Reach the printer room',
  'objective.filed': 'Take the page to a terminal',
  'objective.done': 'Task filed - wait for the next email',

  // Email panel labels
  'email.label.from': 'From',
  'email.label.subject': 'Subject',
  'email.empty': '(no mail)',

  // The five task emails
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
};
