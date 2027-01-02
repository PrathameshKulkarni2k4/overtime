/**
 * The M5 browser smoke test: the production build, served at the /overtime/
 * base path, opened in headless Chromium.
 *
 *   npm run build
 *   node scripts/qa/smoke.mjs [--dir dist] [--out docs/qa/m5-smoke.png]
 *
 * It needs a Chromium and puppeteer-core. Neither is a dependency of the game
 * (the charter allows no new dependency), so both are looked up on the machine
 * instead: CHROME_PATH for the browser, and puppeteer-core from NODE_PATH.
 *
 *   NODE_PATH=/usr/lib/node_modules node scripts/qa/smoke.mjs
 *
 * What it does, in order: loads the page, records every console message and
 * page error, closes the first-run how-to-play card, starts the night from the
 * title with Enter (the keyboard start the title listens for, audit A-09),
 * waits, reads the HUD (clock, keycard, objective, build stamp, state), holds
 * Tab for the email panel, presses Esc for the pause screen, changes one
 * option, resumes, measures the frame rate, and takes a screenshot.
 *
 * Exit code 0 when every step passed and the console had no errors.
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { serve } from './serve.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};

const DIST = arg('dir', 'dist');
const OUT = arg('out', 'docs/qa/m5-smoke.png');
const CHROME = process.env.CHROME_PATH || '/usr/local/bin/chromium';
const VIEWPORT = { width: 1280, height: 720 };

let puppeteer;
try {
  puppeteer = (await import('puppeteer-core')).default;
} catch {
  console.error('puppeteer-core is not resolvable. Run with NODE_PATH=<global node_modules>, e.g.');
  console.error('  NODE_PATH=/usr/lib/node_modules node scripts/qa/smoke.mjs');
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
const consoleWarnings = [];
const consoleAll = [];
const pageErrors = [];
const failedRequests = [];

page.on('console', (msg) => {
  const entry = { type: msg.type(), text: msg.text() };
  consoleAll.push(entry);
  if (entry.type === 'error') consoleErrors.push(entry.text);
  else if (entry.type === 'warning') consoleWarnings.push(entry.text);
});
page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)));
page.on('requestfailed', (req) => failedRequests.push(`${req.url()} (${req.failure()?.errorText})`));
page.on('response', (res) => {
  if (res.status() >= 400) failedRequests.push(`${res.url()} -> HTTP ${res.status()}`);
});

// ---- 1. load ----------------------------------------------------------------
const t0 = Date.now();
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#overlay', { timeout: 30000 });
const loadMs = Date.now() - t0;
check('the page loads at the /overtime/ base path', url.endsWith('/overtime/'), url);

const gl = await page.evaluate(() => {
  const c = document.createElement('canvas');
  const g = c.getContext('webgl2') || c.getContext('webgl');
  if (!g) return { ok: false };
  const dbg = g.getExtension('WEBGL_debug_renderer_info');
  return {
    ok: true,
    renderer: dbg ? g.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER),
    version: g.getParameter(g.VERSION),
  };
});
note('WebGL renderer in this browser', gl.ok ? `${gl.renderer} (${gl.version})` : 'NO WEBGL');

const titleText = await page.$eval('#overlay h1', (el) => el.textContent.trim());
check('the title overlay is up and reads OVERTIME', titleText === 'OVERTIME', JSON.stringify(titleText));

// ---- 2. close the how-to-play card, then start the night from the title -----
// On a fresh browser the first-run how-to-play card (Q2/Q9, src/ui/GuideCard.js)
// is up over the title and swallows the click and the keys that would start the
// night behind it. A player reads it and closes it - Esc, or its close button -
// and the title takes the keyboard focus back; the title is a button that starts
// the night on Enter or Space (audit A-09, Game.startNight). Enter is the path
// used here: a click on the overlay's centre lands on whatever layer sits above
// it, and the keyboard start is the one the title screen is built for.
const guideUp = await page.$eval('#guide', (el) => !el.classList.contains('hidden'));
check('the first-run how-to-play card is up over the title', guideUp === true);
await page.keyboard.press('Escape');
await sleep(300);
const guideDown = await page.$eval('#guide', (el) => el.classList.contains('hidden'));
check('Esc closes the how-to-play card', guideDown === true);
const focusAfterGuide = await page.evaluate(() => document.activeElement?.id ?? null);
check('closing the card hands the keyboard focus back to the title',
  focusAfterGuide === 'overlay', JSON.stringify(focusAfterGuide));

await page.keyboard.press('Enter');
await sleep(400);
const overlayDown = await page.$eval('#overlay', (el) => el.classList.contains('hidden'));
check('Enter on the title takes the overlay down', overlayDown);
const clockAtStart = await page.$eval('#clock', (el) => el.textContent.trim());

const canvasBox = await page.$eval('#game', (el) => {
  const r = el.getBoundingClientRect();
  return { w: Math.round(r.width), h: Math.round(r.height) };
});
check('the canvas fills the viewport', canvasBox.w === VIEWPORT.width && canvasBox.h === VIEWPORT.height,
  `${canvasBox.w} x ${canvasBox.h}`);

// ---- 3. wait, then read the HUD --------------------------------------------
await sleep(3000);
const hud = await page.evaluate(() => {
  const text = (id) => {
    const el = document.getElementById(id);
    return el ? el.textContent.trim() : null;
  };
  const noiseBar = document.getElementById('noise-bar');
  const subtitleEl = document.getElementById('subtitle');
  return {
    clock: text('clock'),
    keycard: text('keycard'),
    objective: text('objective'),
    stamp: text('stamp'),
    state: text('state'),
    noiseWidth: noiseBar ? noiseBar.style.width : null,
    subtitle: subtitleEl ? subtitleEl.textContent.trim() : null,
    subtitleHidden: subtitleEl ? subtitleEl.classList.contains('hidden') : null,
  };
});

// The night starts at 8:14 pm (CONFIG.clock.startMinutes) and Game.update()
// holds the clock until the title goes down (QA BUG-05), so the clock reads
// 8:14 pm when the night begins and not before.
check('the HUD clock reads 8:14 pm when the night starts (the title is down)',
  clockAtStart === '8:14 pm',
  `${JSON.stringify(clockAtStart)} ${loadMs + 400} ms after navigation`);
// The clock runs while the night runs - one game minute every 2.5 s of play
// (CONFIG.clock.minutesPerSecond 0.4). A frame's delta is clamped to 0.1 s
// (src/core/Loop.js) and this headless browser renders well under 1 fps
// (SwiftShader), so a game minute takes tens of wall seconds here: the check
// waits for the readout to move rather than assuming three wall seconds is
// three seconds of play.
let clockMoved = hud.clock;
let clockWait = 0;
while (clockMoved === clockAtStart && clockWait < 75000) {
  await sleep(1000);
  clockWait += 1000;
  clockMoved = await page.$eval('#clock', (el) => el.textContent.trim());
}
check('the HUD clock is running (the readout moves on while the night runs)',
  clockMoved !== clockAtStart && /^8:[0-5]\d pm$/.test(clockMoved ?? ''),
  `${clockAtStart} -> ${clockMoved} after ${(clockWait / 1000).toFixed(0)} s of wall clock`);
check('the HUD keycard reads KEYCARD 1', hud.keycard === 'KEYCARD 1', JSON.stringify(hud.keycard));
check('the HUD objective line is filled', /^Objective: .+/.test(hud.objective ?? ''), JSON.stringify(hud.objective));
// The stamp is 'v{version} · built {time}' (strings.js 'hud.stamp'): the version
// is package.json's, defined into the build as __APP_VERSION__ by vite.config.js,
// and the time is the moment of the build. The version is read from package.json
// here so the check names the shipped version instead of going stale at the next
// release, and still pins the exact stamp shape.
const pkgVersion = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const stampRe = new RegExp(
  `^v${pkgVersion.replace(/\./g, '\\.')} · built \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} UTC$`);
check(`the HUD build stamp names v${pkgVersion} and a build time`,
  stampRe.test(hud.stamp ?? ''), JSON.stringify(hud.stamp));
check('the HUD Manager state reads patrol', hud.state === 'patrol', JSON.stringify(hud.state));
note('the noise bar width', JSON.stringify(hud.noiseWidth));
if (hud.subtitleHidden === false && hud.subtitle) {
  note('a sound-cue subtitle is on screen', JSON.stringify(hud.subtitle));
} else {
  note('no subtitle on screen at the 3 s mark', `hidden=${hud.subtitleHidden}`);
}

// ---- 4. Tab opens the email panel ------------------------------------------
await page.keyboard.down('Tab');
await sleep(400);
const email = await page.evaluate(() => {
  const panel = document.getElementById('email-panel');
  const text = (id) => document.getElementById(id)?.textContent.trim() ?? null;
  return {
    hidden: panel.classList.contains('hidden'),
    from: text('email-from'),
    subject: text('email-subject'),
    body: text('email-body'),
  };
});
await page.keyboard.up('Tab');
await sleep(300);
const emailClosed = await page.$eval('#email-panel', (el) => el.classList.contains('hidden'));

check('holding Tab opens the email panel', email.hidden === false);
check('the email panel shows the first email (sender, subject, body)',
  Boolean(email.from) && Boolean(email.subject) && Boolean(email.body),
  JSON.stringify({ from: email.from, subject: email.subject, body: (email.body ?? '').slice(0, 60) }));
check('releasing Tab closes the email panel again', emailClosed === true);

// ---- 5. Esc opens the pause screen -----------------------------------------
await page.keyboard.press('Escape');
await sleep(400);
const pause = await page.evaluate(() => {
  const el = document.getElementById('pause');
  const text = (id) => document.getElementById(id)?.textContent.trim() ?? null;
  const options = [...document.querySelectorAll('#options .option')].map((row) => ({
    key: row.dataset.setting,
    label: row.querySelector('.option-label')?.textContent.trim() ?? '',
    value: row.querySelector('.option-value')?.textContent.trim() ?? '',
  }));
  return {
    hidden: el.classList.contains('hidden'),
    heading: text('pause-heading'),
    controls: document.querySelectorAll('#pause-controls li').length,
    resume: text('pause-resume'),
    options,
  };
});
check('Esc opens the pause screen', pause.hidden === false);
// Eight keyboard rows (strings.js CONTROL_KEYS): a pad plugged in adds its own
// six under them, and headless Chromium has none, so the map is the eight.
check('the pause screen has its heading and the control map',
  pause.heading === 'Paused' && pause.controls === 8,
  `${JSON.stringify(pause.heading)}, ${pause.controls} control rows`);
// Eleven option rows: SETTINGS_SPEC in src/ui/Settings.js (pinned by
// tests/ui-options.test.js), one .option per setting in index.html.
check('the pause screen lists all eleven options, each with a label and a readout',
  pause.options.length === 11 && pause.options.every((o) => o.label && o.value),
  `${pause.options.length} rows: ${pause.options.map((o) => `${o.key}=${o.value}`).join(' ')}`);

const clockWhilePaused = await page.$eval('#clock', (el) => el.textContent.trim());
await sleep(1500);
const clockStillPaused = await page.$eval('#clock', (el) => el.textContent.trim());
check('the clock does not run while the pause screen is up', clockWhilePaused === clockStillPaused,
  `${clockWhilePaused} -> ${clockStillPaused}`);

// ---- 6. change one option --------------------------------------------------
const optionChange = await page.evaluate(() => {
  const input = document.getElementById('opt-hudScale');
  const before = document.getElementById('value-hudScale').textContent.trim();
  input.value = '120';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  const after = document.getElementById('value-hudScale').textContent.trim();
  const cssVar = document.documentElement.style.getPropertyValue('--hud-scale');
  const stored = (() => {
    try { return localStorage.getItem('overtime.settings.v1'); } catch { return null; }
  })();
  return { before, after, cssVar, stored };
});
check('changing one option moves its readout and the store',
  optionChange.after !== optionChange.before && optionChange.cssVar === '1.2',
  `HUD scale ${optionChange.before} -> ${optionChange.after}, --hud-scale = ${optionChange.cssVar}`);
note('the settings saved to localStorage', String(optionChange.stored));

// ---- 7. resume -------------------------------------------------------------
// A pointer lock swallows mouse events: they go to the locked element, not to
// the button under the cursor. In a real browser Esc releases the lock; a
// headless Chromium keeps it, so it is released here by hand and reported.
const lockAfterEsc = await page.evaluate(() => (document.pointerLockElement
  ? document.pointerLockElement.id || 'locked' : null));
if (lockAfterEsc) {
  note('the pointer lock was still held after Esc', `lock on #${lockAfterEsc}; released by the harness so the click can land (a real browser releases it on Esc)`);
  await page.evaluate(() => document.exitPointerLock && document.exitPointerLock());
  await sleep(300);
} else {
  note('the pointer lock was released by Esc', 'the resume click is a plain mouse click');
}
await page.click('#pause-resume');
await sleep(500);
const pauseClosed = await page.$eval('#pause', (el) => el.classList.contains('hidden'));
check('the resume button closes the pause screen', pauseClosed === true);

const clockAfterResume = await page.$eval('#clock', (el) => el.textContent.trim());
await sleep(2000);
const clockLater = await page.$eval('#clock', (el) => el.textContent.trim());
note('the clock after resuming', `${clockAfterResume} -> ${clockLater}`);

// ---- 8. frame rate ---------------------------------------------------------
const fps = await page.evaluate(() => new Promise((resolve) => {
  let frames = 0;
  const start = performance.now();
  const tick = () => {
    frames += 1;
    const elapsed = performance.now() - start;
    if (elapsed < 3000) requestAnimationFrame(tick);
    else resolve({ frames, elapsed, fps: (frames / elapsed) * 1000 });
  };
  requestAnimationFrame(tick);
}));
check('the frame loop is running', fps.frames > 1,
  `${fps.fps.toFixed(1)} fps, ${fps.frames} frames in ${fps.elapsed.toFixed(0)} ms`);
note('frame rate, in fps', `${fps.fps.toFixed(1)} fps in this browser — SwiftShader software rasterisation, so the 60 fps at 1080p budget cannot be judged from it`);

// ---- 9. screenshot ---------------------------------------------------------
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

// ---- 10. the console -------------------------------------------------------
check('the browser console has no errors', consoleErrors.length === 0,
  consoleErrors.length ? consoleErrors.join(' | ') : '0 errors');
check('no uncaught page error', pageErrors.length === 0, pageErrors.join(' | ') || '0');
check('no failed request (every asset resolved under /overtime/)', failedRequests.length === 0,
  failedRequests.join(' | ') || '0');
note('console messages in total', `${consoleAll.length} (${consoleWarnings.length} warnings)`);
if (consoleWarnings.length) note('warnings', consoleWarnings.slice(0, 5).join(' | '));
note('time from navigation to the title overlay', `${loadMs} ms`);

await browser.close();
server.close();

const failed = steps.filter((s) => s.ok === false);
const passed = steps.filter((s) => s.ok === true);
console.log(`\n${passed.length} passed, ${failed.length} failed, ${steps.filter((s) => s.ok === null).length} noted`);
console.log(`console errors: ${consoleErrors.length}`);
process.exit(failed.length ? 1 : 0);
