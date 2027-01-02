/**
 * The Q3 browser test: the game driven by a fake gamepad.
 *
 *   npm run build
 *   node scripts/qa/gamepad.mjs [--dir dist] [--out docs/qa/q3-gamepad.png]
 *
 * It is the same shape as scripts/qa/smoke.mjs: the production build served at
 * the /overtime/ base path, opened in headless Chromium, puppeteer-core looked
 * up on NODE_PATH and the browser taken from CHROME_PATH. The one difference is
 * the pad: before the page loads it installs a fake standard-mapping gamepad as
 * navigator.getGamepads(), then drives it a button and a stick at a time and
 * asserts on what the game did about it - the player's position, the view's
 * yaw, the crouch, the torch, the interact hold, the pause screen.
 *
 * Every number printed is a measurement the game reported, never a guess:
 * the hooks are the ones scripts/qa/playthrough.mjs reads (window.__overtime).
 *
 * Exit code 0 when every step passed and the console had no errors.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { serve } from './serve.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};

const DIST = arg('dir', 'dist');
const OUT = arg('out', 'docs/qa/q3-gamepad.png');
const CHROME = process.env.CHROME_PATH || '/usr/local/bin/chromium';
const VIEWPORT = { width: 1280, height: 720 };

let puppeteer;
try {
  puppeteer = (await import('puppeteer-core')).default;
} catch {
  console.error('puppeteer-core is not resolvable. Run with NODE_PATH=<global node_modules>, e.g.');
  console.error('  NODE_PATH=/usr/lib/node_modules node scripts/qa/gamepad.mjs');
  process.exit(2);
}

const steps = [];
const check = (label, ok, detail = '') => {
  steps.push({ label, ok: Boolean(ok), detail });
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${label}${detail ? `  — ${detail}` : ''}`);
};
const note = (label, detail = '') => {
  steps.push({ label, ok: null, detail });
  console.log(`  ..   ${label}${detail ? `  — ${detail}` : ''}`);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r2 = (n) => Math.round(Number(n) * 100) / 100;

const { server, url } = await serve({ dir: DIST, port: 0 });
console.log(`\nserving ${DIST} at ${url}\n`);

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--window-size=' + VIEWPORT.width + ',' + VIEWPORT.height,
    '--hide-scrollbars',
  ],
  defaultViewport: VIEWPORT,
});

const page = await browser.newPage();

// ---- the console is read, never assumed empty -------------------------------
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)));
page.on('requestfailed', (req) => failedRequests.push(`${req.url()} (${req.failure()?.errorText})`));
page.on('response', (res) => {
  if (res.status() >= 400) failedRequests.push(`${res.url()} -> HTTP ${res.status()}`);
});

// ---- the fake pad, installed before any of the game's code runs -------------
// A standard-mapping pad: 4 axes and 17 buttons, each button a {pressed, value}
// pair the way the real navigator.getGamepads() reports one. window.__fakePad
// is the handle the test drives it by.
await page.evaluateOnNewDocument(() => {
  const pad = {
    id: 'Fake Pad (STANDARD GAMEPAD Vendor: 045e Product: 02ea)',
    index: 0,
    connected: true,
    mapping: 'standard',
    timestamp: 0,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  };
  const api = {
    pad,
    /** The buttons the game reads, by the standard mapping. */
    BUTTONS: { A: 0, B: 1, X: 2, START: 9 },
    AXES: { MOVE_X: 0, MOVE_Y: 1, LOOK_X: 2, LOOK_Y: 3 },
    axis(index, value) { pad.axes[index] = value; return api; },
    press(index) { pad.buttons[index] = { pressed: true, value: 1 }; return api; },
    release(index) { pad.buttons[index] = { pressed: false, value: 0 }; return api; },
    releaseAll() {
      pad.axes = [0, 0, 0, 0];
      pad.buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
      return api;
    },
    plug(connected) { pad.connected = connected; return api; },
  };
  window.__fakePad = api;
  const getGamepads = () => (pad.connected ? [pad] : [null, null, null, null]);
  try {
    Object.defineProperty(navigator, 'getGamepads', { value: getGamepads, configurable: true, writable: true });
  } catch {
    navigator.getGamepads = getGamepads;
  }
});

// ---- 1. load ----------------------------------------------------------------
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__overtime && window.__overtime.input, { timeout: 60000 });
await page.waitForSelector('#overlay', { timeout: 30000 });
check('the page loads at the /overtime/ base path', url.endsWith('/overtime/'), url);

// Start the night and keep the Manager out of the way: this test is about the
// pad, not about being caught. The title click does the same thing.
//
// The first-run how-to-play card is dismissed first: it goes up over the title
// on a fresh profile and swallows every key that is not its own, which is what
// would stop the keyboard step at the end of this run from walking.
await page.evaluate(() => {
  const g = window.__overtime;
  if (g.hud.guide && g.hud.guide.visible) g.hud.guide.dismiss();
  g.startNight();
  g.manager.startGrace(1e6);
});
await sleep(600);
check('the night is under way (the title overlay is down)',
  await page.evaluate(() => document.getElementById('overlay').classList.contains('hidden')));

// A couple of frames for the first poll to see the pad.
await sleep(400);
const padSeen = await page.evaluate(() => ({
  connected: window.__overtime.input.pad.connected,
  id: window.__overtime.input.pad.id,
  deadZone: window.__overtime.input.pad.deadZone,
}));
check('the game sees the pad through navigator.getGamepads', padSeen.connected === true,
  JSON.stringify(padSeen));

const read = () => page.evaluate(() => {
  const g = window.__overtime;
  return {
    x: g.player.position.x,
    z: g.player.position.z,
    yaw: g.player.yaw,
    pitch: g.player.pitch,
    crouching: g.player.crouching,
    torchOn: g.torch.on,
    moveAxis: g.input.moveAxis,
    working: g.interact.working,
    timer: g.interact.timer,
    target: g.interact.target ? g.interact.target.id : null,
    paused: g.hud.paused,
    pauseHidden: document.getElementById('pause').classList.contains('hidden'),
    controlRows: document.querySelectorAll('#pause-controls li').length,
    clock: document.getElementById('clock').textContent.trim(),
  };
});

// ---- 2. the left stick moves ------------------------------------------------
const before = await read();
await page.evaluate(() => {
  const p = window.__fakePad;
  p.axis(p.AXES.MOVE_Y, -1);           // stick pushed up = forward
});
await sleep(400);
const moving = await read();
check('the left stick pushed forward is read as forward movement',
  moving.moveAxis.forward > 0.9, `moveAxis.forward = ${r2(moving.moveAxis.forward)}`);
await sleep(2500);
const moved = await read();
const distance = Math.hypot(moved.x - before.x, moved.z - before.z);
check('the player moves on the left stick', distance > 0.2,
  `${r2(distance)} m walked, from (${r2(before.x)}, ${r2(before.z)}) to (${r2(moved.x)}, ${r2(moved.z)})`);

await page.evaluate(() => window.__fakePad.releaseAll());
await sleep(500);
const stopped = await read();
await sleep(600);
const stillStopped = await read();
check('releasing the stick stops the player',
  stopped.moveAxis.forward === 0
    && Math.hypot(stillStopped.x - stopped.x, stillStopped.z - stopped.z) < 0.02,
  `moveAxis.forward = ${r2(stopped.moveAxis.forward)}, drifted ${r2(Math.hypot(stillStopped.x - stopped.x, stillStopped.z - stopped.z))} m`);

// ---- 3. the right stick looks ----------------------------------------------
const yawBefore = (await read()).yaw;
await page.evaluate(() => {
  const p = window.__fakePad;
  p.axis(p.AXES.LOOK_X, 1);            // right stick pushed right
});
await sleep(1500);
const yawDuring = (await read()).yaw;
await page.evaluate(() => window.__fakePad.releaseAll());
await sleep(400);
const yawAfter = (await read()).yaw;
await sleep(600);
const yawLater = (await read()).yaw;
check('the right stick turns the view', Math.abs(yawDuring - yawBefore) > 0.05,
  `yaw ${r2(yawBefore)} -> ${r2(yawDuring)} (${r2(Math.abs(yawDuring - yawBefore))} rad)`);
check('the view stops when the stick is released', Math.abs(yawLater - yawAfter) < 0.01,
  `yaw ${r2(yawAfter)} -> ${r2(yawLater)}`);

// ---- 4. B crouches ----------------------------------------------------------
await page.evaluate(() => window.__fakePad.press(window.__fakePad.BUTTONS.B));
await sleep(500);
const crouched = await read();
await page.evaluate(() => window.__fakePad.release(window.__fakePad.BUTTONS.B));
await sleep(500);
const stood = await read();
check('B crouches while it is held', crouched.crouching === true && stood.crouching === false,
  `crouching ${crouched.crouching} held, ${stood.crouching} released`);

// ---- 5. X torches ----------------------------------------------------------
const torchBefore = (await read()).torchOn;
await page.evaluate(() => window.__fakePad.press(window.__fakePad.BUTTONS.X));
await sleep(500);
const torched = await read();
await page.evaluate(() => window.__fakePad.release(window.__fakePad.BUTTONS.X));
await sleep(400);
check('X switches the torch', torched.torchOn !== torchBefore,
  `torch ${torchBefore} -> ${torched.torchOn}`);
await page.evaluate(() => window.__fakePad.press(window.__fakePad.BUTTONS.X));
await sleep(500);
await page.evaluate(() => window.__fakePad.release(window.__fakePad.BUTTONS.X));
await sleep(400);
const torchBack = (await read()).torchOn;
check('X again switches it back', torchBack === torchBefore, `torch back to ${torchBack}`);

// ---- 6. A interacts --------------------------------------------------------
// Stand the player on the task object, the way scripts/qa/playthrough.mjs does,
// then hold A: the interact ring has to start filling.
const atTask = await page.evaluate(() => {
  const g = window.__overtime;
  const t = g.tasks.task;
  g.player.placeAt(t.origin.x, t.origin.z);
  return { id: t.id, x: t.origin.x, z: t.origin.z };
});
await sleep(600);
const idle = await read();
check('standing on the task object with nothing held starts no work',
  idle.working === false && idle.target !== null,
  `target ${JSON.stringify(idle.target)} for task ${JSON.stringify(atTask.id)}, working ${idle.working}`);

await page.evaluate(() => window.__fakePad.press(window.__fakePad.BUTTONS.A));
await sleep(1200);
const working = await read();
await page.evaluate(() => window.__fakePad.release(window.__fakePad.BUTTONS.A));
await sleep(600);
const released = await read();
check('A holds the interact: the work ring fills while it is held',
  working.working === true && working.timer > 0,
  `working ${working.working}, timer ${r2(working.timer)} s on ${JSON.stringify(working.target)}`);
check('releasing A drops the interact', released.working === false && released.timer === 0,
  `working ${released.working}, timer ${r2(released.timer)}`);

// ---- 7. Start pauses -------------------------------------------------------
const clockBefore = (await read()).clock;
await page.evaluate(() => window.__fakePad.press(window.__fakePad.BUTTONS.START));
await sleep(700);
const paused = await read();
check('Start opens the pause screen', paused.pauseHidden === false && paused.paused === true,
  `pause hidden ${paused.pauseHidden}, hud.paused ${paused.paused}`);
check('the pause card lists the gamepad controls while a pad is plugged in',
  paused.controlRows === 14, `${paused.controlRows} control rows (8 keyboard + 6 gamepad)`);

// The pad must not drive the game while the dialog is up: the clock stays put
// and the stick moves nothing.
const posWhilePaused = await read();
await page.evaluate(() => {
  const p = window.__fakePad;
  p.axis(p.AXES.MOVE_Y, -1);
  p.axis(p.AXES.LOOK_X, 1);
});
await sleep(1500);
const stillPaused = await read();
check('the clock does not run while the pause screen is up', stillPaused.clock === clockBefore,
  `${clockBefore} -> ${stillPaused.clock}`);
check('the pad drives nothing while a dialog is open',
  stillPaused.moveAxis.forward === 0
    && Math.abs(stillPaused.yaw - posWhilePaused.yaw) < 0.01
    && Math.hypot(stillPaused.x - posWhilePaused.x, stillPaused.z - posWhilePaused.z) < 0.02,
  `moveAxis.forward ${r2(stillPaused.moveAxis.forward)}, yaw ${r2(posWhilePaused.yaw)} -> ${r2(stillPaused.yaw)}, moved ${r2(Math.hypot(stillPaused.x - posWhilePaused.x, stillPaused.z - posWhilePaused.z))} m`);

// ---- 8. the screenshot: the pause card with the gamepad rows ----------------
const shot = await page.screenshot({ type: 'png' });
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, shot);
let mean = null;
try {
  const sharp = (await import('sharp')).default;
  const stats = await sharp(shot).stats();
  mean = stats.channels.slice(0, 3).reduce((a, c) => a + c.mean, 0) / 3;
} catch {
  note('sharp is not available, so the screenshot brightness was not measured');
}
note('the screenshot', `${OUT} (${(shot.length / 1024).toFixed(0)} kB)`);
if (mean !== null) {
  check('the scene is drawing something (the screenshot is not a black frame)', mean > 2,
    `mean luminance ${mean.toFixed(1)} / 255`);
}

// ---- 9. Start closes the pause screen again ---------------------------------
await page.evaluate(() => window.__fakePad.releaseAll());
await sleep(400);
await page.evaluate(() => window.__fakePad.press(window.__fakePad.BUTTONS.START));
await sleep(700);
const resumed = await read();
await page.evaluate(() => window.__fakePad.release(window.__fakePad.BUTTONS.START));
check('Start closes the pause screen again', resumed.pauseHidden === true && resumed.paused === false,
  `pause hidden ${resumed.pauseHidden}, hud.paused ${resumed.paused}`);

// ---- 10. no pad, no change -------------------------------------------------
const beforeUnplug = await read();
await page.evaluate(() => {
  const p = window.__fakePad;
  p.plug(false);                       // the pad is unplugged mid-night
  p.axis(p.AXES.MOVE_Y, -1);
  p.axis(p.AXES.LOOK_X, 1);
});
await sleep(1500);
const unplugged = await read();
check('an unplugged pad drives nothing, and the night carries on',
  unplugged.moveAxis.forward === 0
    && Math.abs(unplugged.yaw - beforeUnplug.yaw) < 0.01
    && Math.hypot(unplugged.x - beforeUnplug.x, unplugged.z - beforeUnplug.z) < 0.02,
  `moveAxis.forward ${r2(unplugged.moveAxis.forward)}, yaw ${r2(beforeUnplug.yaw)} -> ${r2(unplugged.yaw)}, moved ${r2(Math.hypot(unplugged.x - beforeUnplug.x, unplugged.z - beforeUnplug.z))} m`);
await page.evaluate(() => window.__fakePad.plug(true).releaseAll());

// The keyboard path is untouched: W still walks. Back to where the night
// started, so the wall the task object sits against is not in the way.
await page.evaluate((spawn) => {
  window.__overtime.player.placeAt(spawn.x, spawn.z);
}, { x: before.x, z: before.z });
await sleep(500);
const kbBefore = await read();
await page.keyboard.down('w');
await sleep(1500);
const kbDuring = await read();
await page.keyboard.up('w');
const kbDistance = Math.hypot(kbDuring.x - kbBefore.x, kbDuring.z - kbBefore.z);
check('the keyboard still walks with the pad plugged in', kbDistance > 0.2,
  `${r2(kbDistance)} m walked on W`);

// ---- 11. the console -------------------------------------------------------
check('the browser console has no errors', consoleErrors.length === 0,
  consoleErrors.length ? consoleErrors.join(' | ') : '0 errors');
check('no uncaught page error', pageErrors.length === 0, pageErrors.join(' | ') || '0');
check('no failed request (every asset resolved under /overtime/)', failedRequests.length === 0,
  failedRequests.join(' | ') || '0');

await browser.close();
server.close();

const failed = steps.filter((s) => s.ok === false);
const passed = steps.filter((s) => s.ok === true);
console.log(`\n${passed.length} passed, ${failed.length} failed, ${steps.filter((s) => s.ok === null).length} noted`);
console.log(`console errors: ${consoleErrors.length}`);
process.exit(failed.length ? 1 : 0);
