/**
 * M5 logic walk: everything a script can check about the night without a
 * browser. It imports the game's own modules and drives them the way Game.js
 * does, so a number that is wrong here is wrong in the build.
 *
 *   node scripts/qa/logic.mjs
 *
 * Exit code 0 when every check passes, 1 when one fails.
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CONFIG } from '../../src/config.js';
import { FLOORS } from '../../src/world/World.js';
import { pathLength } from '../../src/world/Rearrange.js';
import { Lift, LIFT_STATE, canOpenFloor } from '../../src/systems/Lift.js';
import { createTaskSystem, TASK_ORDER } from '../../src/systems/TaskSystem.js';
import { Clock } from '../../src/systems/Clock.js';
import { makeDom, install, uninstall } from './dom-stub.mjs';

const results = [];
let current = null;

function group(name) {
  current = { name, checks: [] };
  results.push(current);
}

/** Record one check. `ok` is what would fail while the bug is still there. */
function check(label, ok, detail = '') {
  current.checks.push({ label, ok: Boolean(ok), detail });
}

function note(label, detail) {
  current.checks.push({ label, ok: null, detail });
}

// ---------------------------------------------------------------- the floors

group('1. The five floors (floor registry)');
{
  const numbers = [1, 2, 3, 4, 5];
  check('FLOORS holds floors 1..5', numbers.every((n) => FLOORS[n]), Object.keys(FLOORS).join(','));

  for (const n of numbers) {
    const e = FLOORS[n];
    const rows = e.map.length;
    const width = e.map[0].length;
    check(
      `floor ${n} (${e.name}) is a 16 x 24 map`,
      rows === 16 && e.map.every((r) => r.length === 24),
      `${rows} rows, ${width} wide`,
    );

    const open = (c) => (e.map[c.cz]?.[c.cx] ?? '#') !== '#';
    const cells = [
      ['lift', e.lift],
      ['spawn', e.spawn],
      ['task', e.task],
      ...(e.hides ?? []).map((c, i) => [`hide ${i}`, c]),
      ...(e.lamps ?? []).map((c, i) => [`lamp ${i}`, c]),
    ].filter(([, c]) => c);
    check(
      `floor ${n}: lift, spawn, task, hides and lamps all stand on floor cells`,
      cells.every(([, c]) => open(c)),
      cells.filter(([, c]) => !open(c)).map(([k]) => k).join(', ') || 'all open',
    );

    check(
      `floor ${n}: every patrol waypoint is a floor cell`,
      e.patrol.every(open),
      `${e.patrol.length} waypoints`,
    );

    // The route the player must be able to walk: the lift to the task object.
    if (e.task) {
      const steps = pathLength(e.map, e.lift, e.task);
      check(
        `floor ${n}: a walkable route exists from the lift to the task object`,
        Number.isFinite(steps),
        Number.isFinite(steps) ? `${steps} cell steps` : 'NO ROUTE',
      );
    }
    // The Manager's loop: every waypoint reachable from the first one.
    const loopOk = e.patrol.every((w) => Number.isFinite(pathLength(e.map, e.patrol[0], w)));
    check(`floor ${n}: the Manager's patrol loop is connected`, loopOk);
  }

  // The lift button cell on each floor is the lift cell (the game places the
  // button at world.center(entry.lift) - see World.js).
  check(
    'floor 1 has no task object of its own (its task is the printer prop)',
    FLOORS[1].task === null,
    `task = ${JSON.stringify(FLOORS[1].task)}`,
  );
  check('floor 1 never rearranges', CONFIG.rearrange.firstFloor === 2);
}

// ------------------------------------------------------------- the lift numbers

group('2. The lift state machine');
{
  const { secondsPerFloor, doorSeconds, arriveNoiseRadius, clickNoiseRadius } = CONFIG.lift;
  check('the car takes 4 s per floor', secondsPerFloor === 4, `${secondsPerFloor} s`);
  check('the doors take 0.9 s to open', doorSeconds === 0.9, `${doorSeconds} s`);
  check('the arrival ding is a 10 m noise', arriveNoiseRadius === 10, `${arriveNoiseRadius} m`);
  check('the failing button clicks at 2 m', clickNoiseRadius === 2, `${clickNoiseRadius} m`);

  const lift = new Lift(CONFIG, { random: () => 0.99 });
  check('the car starts idle on floor 1', lift.state === LIFT_STATE.IDLE && lift.floor === 1);

  // Doors open on your floor -> the press rides to the next floor.
  lift.state = LIFT_STATE.DOORS_OPEN;
  lift.floor = 1;
  lift.setPosition(23, 15);
  const ride = lift.press(1, 1);
  check(
    'a press with the doors open on your floor rides to the next floor',
    ride.accepted === true && ride.destination === 2 && lift.state === LIFT_STATE.CALLED,
    JSON.stringify({ accepted: ride.accepted, destination: ride.destination, state: lift.state }),
  );
  check('1 -> 2 is 4 s of travel', lift.remaining === 4, `${lift.remaining} s`);

  // Pressed twice: the second press while travelling is ignored, silently.
  const second = lift.press(1, 1);
  check(
    'a second press while travelling is ignored and makes no noise',
    second.accepted === false && second.reason === 'travelling' && second.noise === null,
    JSON.stringify(second),
  );

  // Travel: 4 s of steps -> arrived, one ding, on floor 2.
  let arrived = 0;
  let dingNoise = null;
  let arrivedAt = 0;
  for (let i = 0; i < 300; i++) {
    const step = lift.update(1 / 60);
    if (step.event === 'arrived') { arrived += 1; dingNoise = step.noise; arrivedAt = i / 60; }
  }
  check('the car arrives exactly once, 4 s after the press', arrived === 1 && Math.abs(arrivedAt - 4) < 0.05,
    `${arrived} arrival at ${arrivedAt.toFixed(2)} s`);
  check('the car is on floor 2 after the ride', lift.floor === 2);
  check('the arrival rings one 10 m ding', dingNoise && dingNoise.radius === 10, JSON.stringify(dingNoise));

  // Doors: 0.9 s after the ding.
  const lDoor = new Lift(CONFIG, { random: () => 0.99 });
  lDoor.state = LIFT_STATE.CALLED;
  lDoor.floor = 1;
  lDoor.targetFloor = 2;
  lDoor.remaining = 4;
  let doorOpenAt = null;
  for (let i = 0; i < 600 && doorOpenAt === null; i++) {
    const step = lDoor.update(1 / 60);
    if (step.event === 'doors open') doorOpenAt = i / 60 - 4;
  }
  check('the doors open 0.9 s after the ding', doorOpenAt !== null && Math.abs(doorOpenAt - 0.9) < 0.05,
    doorOpenAt === null ? 'never opened' : `${doorOpenAt.toFixed(2)} s after the ding`);

  // The keycard gate: level 1 opens floors 1 and 2 only.
  check(
    'keycard level 1 opens floors 1 and 2 and refuses 3, 4, 5',
    canOpenFloor(1, 1) && canOpenFloor(1, 2) && !canOpenFloor(1, 3) && !canOpenFloor(1, 4) && !canOpenFloor(1, 5),
    JSON.stringify(CONFIG.keycard.requiredLevel),
  );

  // A refused press: no movement, a red light and a 2 m tone.
  const l2 = new Lift(CONFIG, { random: () => 0.99 });
  l2.state = LIFT_STATE.DOORS_OPEN;
  l2.floor = 2;
  const refused = l2.press(2, 1); // wants floor 3, needs keycard 2
  check(
    'a press the keycard cannot open is refused: no movement, a 2 m tone, a red light',
    refused.accepted === false && refused.refused === true && l2.state === LIFT_STATE.DOORS_OPEN
      && refused.noise.radius === 2 && refused.light.color === CONFIG.keycard.refusedColor,
    JSON.stringify({ reason: refused.reason, noise: refused.noise?.radius, state: l2.state }),
  );

  // Floor 4's button: the first press at a stop clicks, the second always works.
  // Keycard 4 opens floor 5, which is where the ride from 4 goes.
  const l4 = new Lift(CONFIG, { random: () => 0 }); // always "fails"
  l4.state = LIFT_STATE.DOORS_OPEN;
  l4.floor = 4;
  const firstTry = l4.press(4, 4);
  check(
    'floor 4: the first press clicks instead of calling the car',
    firstTry.accepted === false && firstTry.reason === 'click' && l4.state === LIFT_STATE.DOORS_OPEN
      && firstTry.noise.radius === 2,
    JSON.stringify(firstTry),
  );
  const secondTry = l4.press(4, 4);
  check(
    'floor 4: the second press always calls the car',
    secondTry.accepted === true && l4.state === LIFT_STATE.CALLED,
    JSON.stringify(secondTry),
  );
  check('floor 4 -> 5 is 4 s of travel', l4.remaining === 4, `${l4.remaining} s`);

  // Floors other than 4 never fail (keycard 3 opens floor 4, where the ride goes).
  const l3 = new Lift(CONFIG, { random: () => 0 });
  l3.state = LIFT_STATE.DOORS_OPEN;
  l3.floor = 3;
  check('floor 3 has no failing button', l3.press(3, 3).accepted === true);

  // The top of the building wraps to the ground floor.
  const l5 = new Lift(CONFIG, { random: () => 0.99 });
  l5.state = LIFT_STATE.DOORS_OPEN;
  l5.floor = 5;
  const wrap = l5.press(5, 4);
  check('floor 5 rides to floor 1 (4 floors, 16 s)', wrap.accepted && wrap.destination === 1 && l5.remaining === 16,
    JSON.stringify({ destination: wrap.destination, remaining: l5.remaining }));

  // A long ride: floor 1 -> 5 is 16 s of car.
  const l1 = new Lift(CONFIG, { random: () => 0.99 });
  l1.state = LIFT_STATE.DOORS_OPEN;
  l1.floor = 1;
  l1.targetFloor = 5;
  l1.remaining = 16;
  l1.state = LIFT_STATE.CALLED;
  let t = 0;
  while (l1.state === LIFT_STATE.CALLED && t < 30) { l1.update(1 / 60); t += 1 / 60; }
  check('four floors of travel take 16 s', Math.abs(t - 16) < 0.1, `${t.toFixed(2)} s`);
}

// ------------------------------------------------------------- the task chain

group('3. The task chain');
{
  const tasks = createTaskSystem(CONFIG);
  check('five tasks, in order', TASK_ORDER.join(' > ') === 'printer > file > stamp > server > signature',
    TASK_ORDER.join(' > '));
  check('the night starts on the printer', tasks.taskId === 'printer', tasks.taskId);

  // What Game.js hands the interact system on each floor:
  //   floor 1   -> props.interactables: 'printer' and 'terminal' (Props.js:14)
  //   floor 2..5 -> TASK_ORDER[floorNumber - 2]   (Game.js:342)
  const idForFloor = (n) => (n === 1 ? CONFIG.task.printer.id : TASK_ORDER[n - 2] ?? 'printer');
  const objectOnFloor = { 1: 'printer', 2: 'file', 3: 'stamp', 4: 'server', 5: 'signature' };

  // Drive the whole night the way the game would: stand at the task object,
  // hold E, then hold E on the terminal, then take the next email.
  const clock = new Clock();
  const filed = [];
  for (const floor of [1, 2, 3, 4, 5]) {
    const task = tasks.task;
    const supplied = idForFloor(floor);
    const at = task.origin; // the player must be inside announceRadius of it
    // 3a. Hold E on the floor's task object for the task's hold time.
    for (let i = 0; i < 60 * 40; i++) {
      tasks.update(1 / 60, { playerPos: at, holding: true, targetId: supplied });
    }
    const completed = tasks.state === 'complete';
    // 3b. Hold E on the terminal to file it.
    for (let i = 0; i < 60 * 5; i++) {
      tasks.update(1 / 60, { playerPos: at, holding: true, targetId: CONFIG.task.terminalId });
    }
    const didFile = tasks.state === 'filed';
    if (didFile) { filed.push(tasks.taskId); clock.advance(tasks.clockJump); }
    // 3c. Let go of the terminal: the next email arrives.
    tasks.update(1 / 60, { playerPos: at, holding: false, targetId: null });

    check(
      `floor ${floor}: the object the game offers (id '${supplied}') works task '${task.id}'`,
      completed,
      completed
        ? `task.object = '${task.object}'`
        : `task.object is '${task.object}', the interactable id is '${supplied}' -> the hold never counts`,
    );
    if (!completed) {
      note(
        `floor ${floor}: the chain stops here`,
        `task '${task.id}' needs targetId '${task.object}' but Game.js:342 supplies TASK_ORDER[${floor - 2}] = '${supplied}'`,
      );
      break;
    }
    check(`floor ${floor}: filing task '${task.id}' unlocks the next email`, didFile);
  }

  note('tasks filed by walking the chain as the game wires it', `${filed.length}/5 (${filed.join(', ') || 'none'})`);

  // The requirement, stated the way it has to hold in the game: the id the
  // floor's task object carries must be the object the task system is waiting
  // for on that floor. This fails while the off-by-one is in Game.js:342.
  const mismatches = [1, 2, 3, 4, 5].filter((n) => idForFloor(n) !== objectOnFloor[n]);
  check(
    'every floor offers the task object the task system is waiting for',
    mismatches.length === 0,
    mismatches.length === 0
      ? ''
      : mismatches.map((n) => `floor ${n}: given '${idForFloor(n)}', needs '${objectOnFloor[n]}'`).join('; '),
  );

  // The clock: 8:14 pm to 9:00 am at 0.4 game minutes a second.
  const start = CONFIG.clock.startMinutes;
  const end = CONFIG.clock.endMinutes;
  check('the clock runs 8:14 pm to 9:00 am', start === 1214 && end === 1980, `${start} -> ${end}`);
  const full = new Clock();
  check('the clock reads 8:14 pm at the start', full.label === '8:14 pm', full.label);
  let seconds = 0;
  while (!full.done && seconds < 100000) { full.tick(1); seconds += 1; }
  check('the night runs 766 game minutes (31 m 55 s of real time at 0.4 min/s)',
    Math.round(seconds) === 1915, `${seconds} s`);
  check('the clock reads 9:00 am when it is done', full.label === '9:00 am', full.label);
  check('the clock label reads 12:00 am at midnight',
    new Clock().tick(0) === undefined && labelAt(1440) === '12:00 am', labelAt(1440));

  // Filing all five tasks jumps the clock 40 minutes each: 5 * 40 = 200 min.
  check('a filed task adds 40 game minutes', CONFIG.clock.taskJump === 40, `${CONFIG.clock.taskJump}`);
  // 766 minutes of night: 200 of them can come from filing, the rest is time.
  check('the night cannot be finished by the five clock jumps alone (200 < 766)', 5 * 40 < 766,
    `${5 * 40} of ${766} min`);
  // Being caught costs 20 minutes.
  check('being caught costs 20 game minutes', CONFIG.clock.caughtPenalty === 20);
}

function labelAt(minutes) {
  const c = new Clock();
  c.minutes = minutes;
  return c.label;
}

// --------------------------------------------------------------- the endings

group('4. The two ending screens');
{
  const dom = makeDom();
  install(dom);
  const { Hud } = await import('../../src/ui/Hud.js');
  const hud = new Hud();

  hud.showEnding('filed', {
    filedTasks: ['printer', 'file', 'stamp', 'server', 'signature'],
    timeMinutes: 766,
  });
  const endingEl = dom.byId('ending');
  check('ending A ("filed") shows the ending screen', !endingEl.classList.contains('hidden'));
  check('ending A sets data-ending="filed"', endingEl.dataset.ending === 'filed', String(endingEl.dataset.ending));
  check('ending A title is the filed title',
    dom.byId('ending-title').textContent === 'Ending A - the night is over',
    JSON.stringify(dom.byId('ending-title').textContent));
  check('ending A line is the filed line',
    dom.byId('ending-line').textContent === 'The report is filed. Nobody is in yet.',
    JSON.stringify(dom.byId('ending-line').textContent));
  const rowsA = dom.byId('ending-tasks').children;
  check('ending A lists five tasks', rowsA.length === 5, `${rowsA.length} rows`);
  check('ending A marks all five filed', rowsA.every((r) => r.className.includes('is-filed')),
    rowsA.map((r) => r.textContent).join(' | '));
  check('ending A shows the time taken as 12 h 46 m', dom.byId('ending-time').textContent === 'Time taken: 12 h 46 m',
    JSON.stringify(dom.byId('ending-time').textContent));
  check('ending A has the restart action', dom.byId('ending-restart').textContent === 'Start a new night',
    JSON.stringify(dom.byId('ending-restart').textContent));

  hud.showEnding('left', { filedTasks: ['printer'], timeMinutes: 55 });
  check('ending B ("left") sets data-ending="left"', endingEl.dataset.ending === 'left', String(endingEl.dataset.ending));
  check('ending B title is the left title',
    dom.byId('ending-title').textContent === 'Ending B - the night is over',
    JSON.stringify(dom.byId('ending-title').textContent));
  check('ending B line is the left line',
    dom.byId('ending-line').textContent === 'You can leave. It will still be due on Monday.',
    JSON.stringify(dom.byId('ending-line').textContent));
  const rowsB = dom.byId('ending-tasks').children;
  check('ending B marks one filed and four missed',
    rowsB.filter((r) => r.className.includes('is-filed')).length === 1
      && rowsB.filter((r) => r.className.includes('is-missed')).length === 4,
    rowsB.map((r) => `${r.textContent} [${r.className.includes('is-filed') ? 'filed' : 'missed'}]`).join(' | '));
  check('ending B shows the time taken as 55 m', dom.byId('ending-time').textContent === 'Time taken: 55 m',
    JSON.stringify(dom.byId('ending-time').textContent));

  hud.hideEnding();
  check('hideEnding takes the screen down', endingEl.classList.contains('hidden'));

  // Which ending the night picks is Game.endNight(): read the shipped source.
  const gameSrc = readFileSync(new URL('../../src/core/Game.js', import.meta.url), 'utf8');
  check(
    'Game.endNight picks "filed" only when all five tasks are filed',
    /filedTasks\.length\s*>=\s*TASK_ORDER\.length\s*\?\s*'filed'\s*:\s*'left'/.test(gameSrc),
    (gameSrc.match(/.*filedTasks\.length.*\?\s*'filed'.*/) ?? ['not found'])[0].trim(),
  );
  note('the ending the night can actually reach today',
    'with the task-chain bug only the printer can be filed, so endNight() can only pick "left"');

  // The objective line at the end of the night.
  const doneLine = (await import('../../src/ui/strings.js')).STRINGS['objective.done'];
  note('the objective line at 9:00 am (Game.objectiveText, Game.js:232)', JSON.stringify(doneLine));

  uninstall();
}

// --------------------------------------------------------------------- report

let failed = 0;
let passed = 0;
let noted = 0;
for (const g of results) {
  console.log(`\n${g.name}`);
  for (const c of g.checks) {
    if (c.ok === null) {
      noted += 1;
      console.log(`  ..  ${c.label}${c.detail ? `  — ${c.detail}` : ''}`);
    } else if (c.ok) {
      passed += 1;
      console.log(`  ok  ${c.label}${c.detail ? `  — ${c.detail}` : ''}`);
    } else {
      failed += 1;
      console.log(`  FAIL ${c.label}${c.detail ? `  — ${c.detail}` : ''}`);
    }
  }
}
console.log(`\n${passed} passed, ${failed} failed, ${noted} noted`);
process.exit(failed > 0 ? 1 : 0);
