/**
 * The M5 regression list, checked against the shipped code.
 *
 * Six items, each one a bug that shipped once. A check counts only if it
 * would fail while the bug is still there, so each one drives the real module
 * rather than reading a comment.
 *
 *   node scripts/qa/regressions.mjs
 *
 * Exit code 0 when every item passes, 1 when one fails.
 *
 * Q1 (docs/qa/q1-regressions.md): six checks in R3, R5 and R6 were red on the
 * untouched tree. None of them was a live bug in the shipped code: four
 * asserted the BUG-03 / BUG-04 bug was still present ("no floor tag", "the
 * sprint is heard across floors", "no clear()", "the field is still 12 m at
 * the respawn") — checks written the wrong way up, which passed while the bug
 * was in and fail now the fix has landed; one matched any use of `this.noise`
 * in loadFloor() and so tripped on the legitimate setFloor() call; one pinned
 * the pre-v1.1 lift rule (a press with the doors open was refused) that v1.1
 * deliberately replaced. All six are rewritten the right way up below, each
 * with the reason beside it. Nothing was deleted: every rule the six guarded
 * is still guarded.
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CONFIG } from '../../src/config.js';
import { FLOORS } from '../../src/world/World.js';
import { collides, moveWithCollision } from '../../src/world/Collision.js';
import { Loop, accumulate } from '../../src/core/Loop.js';
import { Clock } from '../../src/systems/Clock.js';
import { NoiseField } from '../../src/player/NoiseField.js';
import { Manager } from '../../src/entities/Manager.js';
import { Lift, LIFT_STATE } from '../../src/systems/Lift.js';
import { createRearrangeState, pathLength, validateSwap } from '../../src/world/Rearrange.js';
import { cellOfPoint, protectedCells, rearrangeStep } from '../../src/world/RearrangeGuard.js';

const SRC = new URL('../../src/', import.meta.url);
const readSrc = (rel) => readFileSync(new URL(rel, SRC), 'utf8');

/** The body of one method, by name, braces balanced. */
function methodBody(src, name) {
  // Anchor on the definition (two spaces in, at the start of a line), not on a
  // call site somewhere inside update().
  const def = new RegExp(`^  ${name}\\(`, 'm').exec(src);
  if (!def) return '';
  const start = def.index;
  const open = src.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  return src.slice(open);
}

const results = [];
let current = null;

function group(name) {
  current = { name, checks: [] };
  results.push(current);
}

function check(label, ok, detail = '') {
  current.checks.push({ label, ok: Boolean(ok), detail });
}

function note(label, detail) {
  current.checks.push({ label, ok: null, detail });
}

// ------------------------------------------------- R1 the diagonal wall corner

group('R1  the diagonal wall corner');
{
  // Two wall cells touching corner to corner, open on the other diagonal.
  const CORNER = [
    '########',
    '#..#...#',
    '#..#...#',
    '#...##.#',
    '#..#...#',
    '#..#...#',
    '########',
  ];
  // (3,2) and (4,3) are walls; (4,2) and (3,3) are open: the player may not
  // cut the corner between them.
  const cell = CONFIG.cell;
  const r = CONFIG.player.radius;
  check('the corner fixture is what it claims: walls at (3,2) and (4,3), open at (4,2) and (3,3)',
    CORNER[2][3] === '#' && CORNER[3][4] === '#' && CORNER[2][4] === '.' && CORNER[3][3] === '.',
    `${CORNER[2]} / ${CORNER[3]}`);
  const pos = { x: 4 * cell + 1.0, z: 2 * cell + 1.0 }; // the middle of the open cell (4,2)
  check('the player starts clear of both walls',
    !collides(CORNER, cell, pos.x, pos.z, r), `(${pos.x}, ${pos.z})`);

  // Push diagonally, straight at the corner, for four seconds of frames.
  let crossed = false;
  for (let i = 0; i < 240; i++) {
    moveWithCollision(CORNER, cell, pos, -0.05, 0.05, r);
    const c = cellOfPoint(pos, cell);
    if (c.cx <= 3 && c.cz >= 3) crossed = true; // inside the open cell beyond the corner
  }
  check('the player cannot squeeze through the diagonal gap', !crossed,
    `ended at (${pos.x.toFixed(2)}, ${pos.z.toFixed(2)})`);
  check('the player stays out of both wall cells',
    !collides(CORNER, cell, pos.x, pos.z, r), `(${pos.x.toFixed(2)}, ${pos.z.toFixed(2)})`);

  // The same push on a real floor, from the middle of the corridor, must not
  // put the player inside a wall.
  const map = FLOORS[1].map;
  const p = { x: 11.0, z: 18.6 };
  let inside = false;
  for (let i = 0; i < 600; i++) {
    moveWithCollision(map, cell, p, 0.037, 0.021, r);
    if (collides(map, cell, p.x, p.z, r)) inside = true;
  }
  check('a 10 s diagonal walk on floor 1 never ends inside a wall', !inside,
    `ended at (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
}

// -------------------------------------------- R2 the clock while the tab is hidden

group('R2  the clock while the tab is hidden');
{
  // The clamp is the whole defence: rAF stops in a hidden tab and the next
  // frame arrives with a delta of minutes.
  const one = accumulate(0, 300, 1 / 60, 0.1);
  check('a 300 s gap is clamped to 0.1 s of simulation', one.steps === 6 && one.acc < 1 / 60,
    `${one.steps} fixed steps (0.1 s) for a 300 s delta, acc ${one.acc.toFixed(4)}`);

  // Drive the real Loop through a hidden-tab gap.
  const frames = [];
  globalThis.requestAnimationFrame = (fn) => { frames.push(fn); return frames.length; };
  const clock = new Clock();
  const before = clock.minutes;
  let renders = 0;
  let fakeNow = 1000;
  const loop = new Loop({
    update: (dt) => clock.tick(dt),
    render: () => { renders += 1; },
  });
  const realNow = performance.now;
  performance.now = () => fakeNow;
  loop.start();
  // A normal frame, then a 300 s gap (the tab was hidden), then a normal frame.
  fakeNow = 1016; loop.frame(fakeNow);
  fakeNow = 301016; loop.frame(fakeNow);
  fakeNow = 301032; loop.frame(fakeNow);
  performance.now = realNow;
  delete globalThis.requestAnimationFrame;

  const advanced = clock.minutes - before;
  // Unclamped, the 300 s gap would advance the clock 300 * 0.4 = 120 game minutes.
  check('a 300 s hidden-tab gap does not jump the clock (under 0.1 game minutes over 3 frames)',
    advanced < 0.1,
    `advanced ${advanced.toFixed(4)} game minutes over 3 frames (${renders} renders); unclamped it would be ${(300 * CONFIG.clock.minutesPerSecond).toFixed(0)}`);
  note('the clock label after the gap', `${clock.label} (frozen, not jumped)`);
}

// ------------------------------------------------------ R3 noise across floors

group('R3  noise across floors');
{
  // BUG-04 is fixed: the field is one circle per floor. The check that stood
  // here read `!/floor/i.test(noiseSrc)` — it asserted the bug was still there,
  // so it passed while the leak existed and fails now the fix has landed.
  // Rewritten the right way up: the field carries a floor per circle.
  const noiseSrc = readSrc('player/NoiseField.js');
  check('NoiseField keeps one field per floor (a floor tag and clear())',
    /floor/i.test(noiseSrc) && /\bclear\s*\(/.test(noiseSrc),
    'methods: ' + (noiseSrc.match(/^\s{2}\w+\(/gm) ?? []).map((m) => m.trim()).join(' '));

  // loadFloor() switches the field's active floor to the new floor; what the
  // other floors hold must survive the switch. (The check that stood here read
  // `!/this\.noise/` over the whole body — too broad once loadFloor() began to
  // call this.noise.setFloor(floorNumber), which clears nothing.)
  const gameSrc = readSrc('core/Game.js');
  const loadFloor = gameSrc.slice(gameSrc.indexOf('loadFloor('), gameSrc.indexOf('patrolRoute('));
  check('loadFloor() moves the noise floor to the new floor and does not clear the field',
    /this\.noise\.setFloor\(floorNumber\)/.test(loadFloor) &&
      !/this\.noise\.(clear|reset)\s*\(/.test(loadFloor) &&
      !/this\.noise\.fields/.test(loadFloor),
    `${loadFloor.split('\n').length} lines searched; noise calls: ` +
      ((loadFloor.match(/this\.noise\.\w+/g) ?? []).join(' ') || 'none'));

  // The observable case: the lift is at cell (11,7) on floors 1, 3, 4 and 5,
  // so those floors share the same world coordinates for their lift button.
  const liftCells = [1, 2, 3, 4, 5].map((n) => FLOORS[n].lift);
  const shared = liftCells.map((c, i) => ({ floor: i + 1, c }))
    .filter((a, i, arr) => arr.some((b, j) => j !== i && b.c.cx === a.c.cx && b.c.cz === a.c.cz));
  check('floors 1, 3, 4 and 5 put their lift on the same world cell',
    shared.length >= 4, shared.map((s) => `floor ${s.floor} (${s.c.cx},${s.c.cz})`).join(' '));

  // Raise a noise on floor 1's lift, then stand a Manager on floor 3's lift.
  // The field is told which floor is active the way Game.loadFloor() does it
  // (setFloor) and the Manager is built with the floor he stands on the way
  // Game builds him (Manager's 4th argument): without those two the calls mean
  // the default floor and the same floor hears its own noise, which is what
  // made this check fail against the fixed code.
  const noise = new NoiseField(CONFIG.noise.decayPerSecond);
  const f1Lift = { x: (FLOORS[1].lift.cx + 0.5) * CONFIG.cell, z: (FLOORS[1].lift.cz + 0.5) * CONFIG.cell };
  // Guarded so a NoiseField without setFloor() reports a FAIL instead of
  // killing the run: the check above already names the missing method.
  if (typeof noise.setFloor === 'function') noise.setFloor(1); // what Game.loadFloor(1) does
  noise.emit(CONFIG.noise.sprint, f1Lift.x, f1Lift.z); // a sprint: 12 m
  const f3Lift = new THREE.Vector3((FLOORS[3].lift.cx + 0.5) * CONFIG.cell, 0, (FLOORS[3].lift.cz + 0.5) * CONFIG.cell);
  const manager = new Manager(new THREE.Scene(), [f3Lift.clone()], FLOORS[3].map, 3);
  const heard = noise.heardAt(manager.position.x, manager.position.z, manager.floor);
  check('a sprint on floor 1 is NOT heard by the Manager on floor 3',
    heard === false,
    heard
      ? `heard: level ${noise.level} m at (${noise.origin.x}, ${noise.origin.z}), manager at (${manager.position.x}, ${manager.position.z}) — same world cell, different floor`
      : 'not heard');

  // …and he is not simply deaf: the Manager's own frame loop, driven 30 frames
  // through the floor-1 sprint, must leave him on patrol.
  const away = { position: new THREE.Vector3(f3Lift.x + 100, 0, f3Lift.z + 100) };
  for (let i = 0; i < 30; i++) manager.update(1 / 60, away, noise);
  check('the Manager on floor 3 stays on patrol through the floor-1 sprint',
    manager.state === 'patrol', `state ${manager.state}`);

  // The same sprint made on floor 3 itself is heard there — the ear works.
  noise.emit(CONFIG.noise.sprint, f3Lift.x, f3Lift.z, 3);
  const heardOnHisFloor = noise.heardAt(manager.position.x, manager.position.z, manager.floor);
  check('the same sprint made on floor 3 IS heard there', heardOnHisFloor === true,
    heardOnHisFloor ? 'heard' : 'not heard: the Manager is deaf on his own floor');
}

// ------------------------------------------- R4 the rearrangement route validation

group('R4  the rearrangement route validation');
{
  // A swap that would wall the only corridor to the objective is refused.
  // One corridor cell wide: the only link between the two halves of the room
  // is row 2, and the swap walls it off. The player distance is waived here so
  // the route check is what is being tested.
  const HALL = [
    '#########',
    '#...##..#',
    '#.......#',
    '#########',
  ];
  const player = { cx: 1, cz: 1 };
  const objective = { cx: 7, cz: 1 };
  const noDistance = { ...CONFIG.rearrange, minPlayerDistance: 0 };
  check('the route to the objective is open before the swap',
    Number.isFinite(pathLength(HALL, player, objective)),
    `${pathLength(HALL, player, objective)} cell steps`);
  const blocked = validateSwap(HALL, player, objective, { cx: 4, cz: 1 }, { cx: 4, cz: 2 }, noDistance);
  check('a swap that walls the only route to the objective is refused',
    blocked.ok === false && blocked.reason === 'swap blocks the route',
    `${blocked.ok} / ${blocked.reason}`);

  // A swap too close to the player is refused even when the route survives.
  const LONG = [
    '##############',
    '#....#.......#',
    '#....#.......#',
    '##############',
  ];
  const far = { cx: 12, cz: 1 };
  const near = validateSwap(LONG, { cx: 1, cz: 1 }, far, { cx: 5, cz: 1 }, { cx: 4, cz: 1 }, CONFIG.rearrange);
  check('a swap closer than minPlayerDistance to the player is refused',
    near.ok === false && near.reason === 'too close to the player',
    `${near.ok} / ${near.reason}`);

  // The maxPathRatio ceiling: closing the short way round leaves the long way
  // round, 11 steps against 7. At the shipped 1.6 that is allowed; a tighter
  // ratio refuses it.
  const DETOUR = [
    '##########',
    '#........#',
    '#.######.#',
    '#........#',
    '##########',
  ];
  const detour = validateSwap(DETOUR, { cx: 1, cz: 1 }, { cx: 8, cz: 1 }, { cx: 5, cz: 2 }, { cx: 5, cz: 1 },
    CONFIG.rearrange);
  check('a swap that only lengthens the route is allowed at the shipped 1.6x',
    detour.ok === true && detour.oldLength === 7 && detour.newLength === 11,
    `${detour.ok} / ${detour.reason} / ${detour.oldLength} -> ${detour.newLength}`);
  const tight = validateSwap(DETOUR, { cx: 1, cz: 1 }, { cx: 8, cz: 1 }, { cx: 5, cz: 2 }, { cx: 5, cz: 1 },
    { ...CONFIG.rearrange, maxPathRatio: 1.2 });
  check('the same swap is refused when the ratio ceiling is 1.2x',
    tight.ok === false && tight.reason === 'route too long', `${tight.ok} / ${tight.reason}`);

  // The guard: a wall never lands on a protected cell, and the player's route
  // to the objective stays open, over the whole night on every floor.
  for (const n of [1, 2, 3, 4, 5]) {
    const entry = FLOORS[n];
    let grid = entry.map.slice();
    const state = createRearrangeState(CONFIG.rearrange);
    const playerCell = entry.lift;
    const objectiveCell = entry.task ?? entry.lift;
    const sources = {
      lift: entry.lift,
      hides: entry.hides,
      taskObject: entry.task,
      player: playerCell,
      manager: entry.patrol[0],
      patrol: entry.patrol,
    };
    const protectedKeys = protectedCells(sources, CONFIG.rearrange.protect);
    const open = (g, c) => (g[c.cz]?.[c.cx] ?? '#') !== '#';
    let swaps = 0;
    let brokeProtected = false;
    let brokeRoute = false;
    let brokePatrol = false;
    for (let now = 0; now < 600; now += CONFIG.rearrange.scanIntervalSeconds) {
      const step = rearrangeStep(grid, n, playerCell, objectiveCell, now, state, sources, CONFIG);
      if (!step.swapped) continue;
      swaps += 1;
      grid = step.grid;
      for (const key of protectedKeys) {
        const [cx, cz] = key.split(',').map(Number);
        if (!open(grid, { cx, cz })) brokeProtected = true;
      }
      if (!Number.isFinite(pathLength(grid, playerCell, objectiveCell))) brokeRoute = true;
      // The Manager walks his loop: a waypoint the walls have cut off strands him.
      if (entry.patrol.some((w) => !Number.isFinite(pathLength(grid, entry.patrol[0], w)))) brokePatrol = true;
    }
    if (n === 1) {
      check('floor 1 never rearranges (the safe hub)', swaps === 0, `${swaps} swaps in 600 s`);
      continue;
    }
    check(`floor ${n}: ${swaps} swaps in 600 s, never on a protected cell`, swaps > 0 && !brokeProtected,
      `${swaps} swaps, protected broken: ${brokeProtected}`);
    check(`floor ${n}: the route from the lift to the task object stays open`, !brokeRoute);
    check(`floor ${n}: the Manager's patrol loop stays walkable`, !brokePatrol,
      brokePatrol ? 'a swap cut a waypoint off from the loop' : '');
  }
}

// ---------------------------------------------------- R5 the lift pressed twice

group('R5  the lift pressed twice');
{
  const lift = new Lift(CONFIG, { random: () => 0.99 });
  lift.state = LIFT_STATE.DOORS_OPEN;
  lift.floor = 1;
  lift.setPosition(23, 15);

  const presses = [];
  for (let i = 0; i < 5; i++) presses.push(lift.press(1, 1));
  check('only the first of five presses in a row is accepted',
    presses[0].accepted === true && presses.slice(1).every((p) => p.accepted === false),
    presses.map((p) => `${p.accepted ? 'accepted' : p.reason}`).join(', '));
  check('the ignored presses make no noise',
    presses.slice(1).every((p) => p.noise === null));

  let arrivals = 0;
  let dings = 0;
  for (let i = 0; i < 1200; i++) {
    const step = lift.update(1 / 60);
    if (step.event === 'arrived') arrivals += 1;
    if (step.noise && step.noise.radius > 0) dings += 1;
  }
  check('the car arrives once and dings once', arrivals === 1 && dings === 1,
    `${arrivals} arrivals, ${dings} dings in 20 s`);
  check('the car is on floor 2, not bounced back', lift.floor === 2, `floor ${lift.floor}`);

  // Pressed again once the doors are open on the new floor: the next ride.
  // v1.1 changed this rule. The check that stood here expected a keycard
  // refusal — that was the "holding E does nothing" bug (the lift only ever
  // went up, so a keycard-1 press on floor 2 was refused and the player was
  // stuck). The press now wraps to the next floor the keycard opens: floor 1.
  const next = lift.press(2, 1);
  check('a press after arrival is accepted and rides to the next floor the keycard opens',
    next.accepted === true && next.destination === 1,
    `accepted ${next.accepted}, destination ${next.destination}, reason ${next.reason}`);

  // …and a press on a floor the keycard does not open is still refused by the
  // keycard, not by the state: that half of the old check is kept.
  const locked = new Lift(CONFIG, { random: () => 0.99 });
  locked.state = LIFT_STATE.DOORS_OPEN;
  locked.floor = 5;
  locked.setPosition(23, 15);
  const refused = locked.press(5, 1); // floor 5 needs keycard 4
  check('a press on a floor the keycard does not open is refused by the keycard, not by the state',
    refused.accepted === false && refused.refused === true && refused.reason === 'keycard',
    `accepted ${refused.accepted}, refused ${refused.refused}, reason ${refused.reason}`);
}

// ------------------------------ R6 the caught respawn clearing the noise field

group('R6  the caught respawn clearing the noise field');
{
  const noiseSrc = readSrc('player/NoiseField.js');
  // BUG-03 is fixed: clear() exists. The check that stood here read
  // `!/clear|reset/.test(noiseSrc)` — it asserted the bug was still there, so
  // it passed while the field could not be silenced and fails now it can.
  // Rewritten the right way up.
  check('NoiseField offers a clear()',
    /\bclear\s*\(/.test(noiseSrc),
    'methods: ' + (noiseSrc.match(/^\s{2}\w+\(/gm) ?? []).map((m) => m.trim()).join(' '));

  const gameSrc = readSrc('core/Game.js');
  const recover = methodBody(gameSrc, 'recoverFromCaught');
  check('Game.recoverFromCaught() calls this.noise.clear()', /this\.noise\.clear\(\)/.test(recover),
    recover.split('\n').map((l) => l.trim()).filter(Boolean).join(' '));

  // What the respawn does to a live noise field, driven the way
  // recoverFromCaught() does it: a sprint the moment the Manager catches you,
  // then the clear() on the respawn frame. (The check that stood here never
  // called clear() at all — it only looked at the level and demanded 0, which
  // held only while nothing could silence the field. It now applies the call
  // the method makes and reads the result.)
  const noise = new NoiseField(CONFIG.noise.decayPerSecond, 1);
  noise.emit(CONFIG.noise.sprint, 40, 26); // a sprint the moment the Manager catches you
  const levelAtCatch = noise.level;
  // Game.update() returns before noise.decay() while the caught screen is up
  // (Game.js), so the level is frozen for the 2 s of the screen: the number
  // read at the respawn is still the one from the catch.
  const levelAtRespawn = noise.level;
  // Guarded: a NoiseField without clear() reports a FAIL here rather than
  // throwing and taking the rest of the list down with it.
  const hasClear = typeof noise.clear === 'function';
  if (hasClear) noise.clear(); // Game.recoverFromCaught()
  const levelAfterClear = noise.level;
  check('the noise field is cleared by the time the player wakes at the lift',
    hasClear && levelAtCatch === CONFIG.noise.sprint && levelAtRespawn === levelAtCatch &&
      levelAfterClear === 0 && noise.heardAt(40, 26) === false,
    `level ${levelAtCatch} m at catch, ${levelAtRespawn} m at respawn before the clear, ` +
      `${levelAfterClear} m after it (clear() ${hasClear ? 'called' : 'is missing'}), ` +
      `origin (${noise.origin.x}, ${noise.origin.z})`);

  // How long it takes to decay on its own, for the record.
  const decaySeconds = levelAtCatch / CONFIG.noise.decayPerSecond;
  note('the field decays to zero on its own in', `${decaySeconds.toFixed(2)} s (manager grace after a catch is ${CONFIG.manager.caughtGrace} s)`);
  note('is any of the caught screen\'s 2 s spent decaying?',
    'no: Game.update() returns at the caught-timer branch before noise.decay()');
}

// --------------------------------------------------------------------- report

let failed = 0;
let passed = 0;
let noted = 0;
for (const g of results) {
  console.log(`\n${g.name}`);
  for (const c of g.checks) {
    if (c.ok === null) { noted += 1; console.log(`  ..   ${c.label}${c.detail ? `  — ${c.detail}` : ''}`); }
    else if (c.ok) { passed += 1; console.log(`  ok   ${c.label}${c.detail ? `  — ${c.detail}` : ''}`); }
    else { failed += 1; console.log(`  FAIL ${c.label}${c.detail ? `  — ${c.detail}` : ''}`); }
  }
}
console.log(`\n${passed} passed, ${failed} failed, ${noted} noted`);
process.exit(failed > 0 ? 1 : 0);
