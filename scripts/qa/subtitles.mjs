/**
 * The Q4 browser test: the subtitle line, driven through a real night.
 *
 *   npm run build
 *   node scripts/qa/subtitles.mjs [--dir dist] [--out docs/qa/q4-subtitles.png]
 *
 * Same shape as scripts/qa/smoke.mjs and scripts/qa/gamepad.mjs: the production
 * build served at the /overtime/ base path, headless Chromium, puppeteer-core
 * from NODE_PATH and the browser from CHROME_PATH. What it asserts on is the
 * HUD subtitle line itself — the text of #subtitle in index.html — after the
 * game's own events: the lift pressed, a task hold completed, a task filed at
 * the terminal, a desk phone ringing on its timer, the player walking under a
 * lit lamp, the Manager walking, the player caught.
 *
 * Two things this script does that the other two do not:
 *
 *  - The night is stepped by hand at a fixed 60 Hz tick through the game's own
 *    update(dt) — the same call src/core/Loop.js makes — with the render loop
 *    stopped. A software-rendered frame here is about 5 fps and a task hold is
 *    4 s of game time; stepping keeps the run a few seconds long. Every event
 *    is still the game's own: a key held down with the real keyboard, the clock
 *    advanced, the task system asked to work.
 *  - The subtitle line is measured at the moment the cue fires. hud.subtitle is
 *    wrapped to record the text #subtitle holds straight after each call
 *    (window.__lines), because the Manager walks his floor all night and his
 *    next footstep — a loud cue — can overwrite the line a frame later. The
 *    recorded text is read off the element, not recomputed.
 *
 * Exit code 0 when every check passed and the console had no errors.
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { serve } from './serve.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};

const DIST = arg('dir', 'dist');
const OUT = arg('out', 'docs/qa/q4-subtitles.png');
const CHROME = process.env.CHROME_PATH || '/usr/local/bin/chromium';
const VIEWPORT = { width: 1280, height: 720 };

let puppeteer;
try {
  puppeteer = (await import('puppeteer-core')).default;
} catch {
  console.error('puppeteer-core is not resolvable. Run with NODE_PATH=<global node_modules>, e.g.');
  console.error('  NODE_PATH=/scratch/node_modules node scripts/qa/subtitles.mjs');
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
  headless: 'new',
  args: [
    '--no-sandbox',
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
  ],
});

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

try {
  const page = await browser.newPage();
  await page.setViewport(VIEWPORT);
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('requestfailed', (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText ?? ''}`));

  await page.goto(`${url}?quality=low`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__overtime && window.__overtime.tasks, { timeout: 60000 });
  await page.waitForSelector('#overlay', { timeout: 30000 });
  check('the page loads at the /overtime/ base path', url.endsWith('/overtime/'), url);
  check('#subtitle is on the page', await page.evaluate(() => Boolean(document.getElementById('subtitle'))));

  // Start the night. The first-run how-to-play card goes up over the title on a
  // fresh profile and swallows the keyboard, so it is dismissed first (the same
  // step scripts/qa/gamepad.mjs takes).
  await page.evaluate(() => {
    const g = window.__overtime;
    window.__lines = [];
    const show = g.hud.subtitle.bind(g.hud);
    g.hud.subtitle = (text, options) => {
      const shown = show(text, options);
      const el = document.getElementById('subtitle');
      window.__lines.push({
        text: String(text),
        quiet: Boolean(options && options.quiet),
        shown: Boolean(shown),
        dom: el.textContent.trim(),          // what the line holds right now
        hidden: el.classList.contains('hidden'),
        floor: g.floorNumber,
        task: g.tasks ? g.tasks.taskId : null,
      });
      return shown;
    };
    if (g.hud.guide && g.hud.guide.visible) g.hud.guide.dismiss();
    g.startNight();
    g.manager.startGrace(1e6);   // this test is about captions, not being caught
    g.loop.stop();               // step the night by hand, one 60 Hz tick at a time
    window.__step = (seconds) => {
      const n = Math.round(seconds * 60);
      for (let i = 0; i < n; i++) g.update(1 / 60);
    };
  });
  await sleep(400);

  /** What is on the subtitle line in the page right now. */
  const line = () => page.evaluate(() => {
    const el = document.getElementById('subtitle');
    const g = window.__overtime;
    return {
      text: el.textContent.trim(),
      hidden: el.classList.contains('hidden'),
      floor: g.floorNumber,
      task: g.tasks.taskId,
      state: g.tasks.state,
    };
  });

  /** The lines hud.subtitle was handed since index `from`, each with the DOM text it produced. */
  const since = (from) => page.evaluate((n) => window.__lines.slice(n), from);

  /** The first line since `from` whose recorded #subtitle text matches `pattern`. */
  const firstMatch = (lines, pattern) => lines.find((l) => l.shown && pattern.test(l.dom)) ?? null;

  /** How many lines the HUD has been handed so far. */
  const mark = () => page.evaluate(() => window.__lines.length);

  check('the night is under way (the title overlay is down)',
    await page.evaluate(() => document.getElementById('overlay').classList.contains('hidden')));

  // ---- 1. the cues the night starts with ------------------------------------
  const startLines = await since(0);
  const startCue = startLines.find((l) => /^(the building hums|fluorescent hum)$/.test(l.dom)) ?? null;
  check('starting the night captions the building (ambient bed / hum)',
    Boolean(startCue), JSON.stringify(startLines.map((l) => l.dom)));
  check('the line is on screen, not hidden',
    Boolean(startCue) && startCue.hidden === false, JSON.stringify(startCue && startCue.dom));

  // The line comes down on its own after SUBTITLE_SECONDS.
  await sleep(2300);
  const cleared = await line();
  check('the line comes down on its own after 2 s', cleared.hidden === true,
    `hidden ${cleared.hidden}, text ${JSON.stringify(cleared.text)}`);

  // ---- 2. the player's own footsteps: a quiet cue on a free line -----------
  let m = await mark();
  await page.keyboard.down('w');
  await page.evaluate(() => window.__step(2.5));
  await page.keyboard.up('w');
  const walkLines = await since(m);
  const walkCue = firstMatch(walkLines, /footsteps, (slow|quiet|running)$/);
  check('the player\'s own footsteps caption a free line',
    Boolean(walkCue) && walkCue.quiet === true,
    `${JSON.stringify(walkCue && walkCue.dom)}, quiet ${walkCue && walkCue.quiet}`);

  // ---- 3. the lift ding ----------------------------------------------------
  m = await mark();
  await page.evaluate(() => {
    const g = window.__overtime;
    g.loadFloor(1);
    g.player.placeAt(g.world.liftButton.x, g.world.liftButton.z);
    window.__step(0.3);
    g.pressLift();
    window.__step(12);
  });
  const liftLines = await since(m);
  const liftCue = firstMatch(liftLines, /^\[(left|right|centre)\] the lift dings$/);
  check('the lift arriving captions its own ding, with a direction',
    Boolean(liftCue), JSON.stringify(liftCue && liftCue.dom));

  // ---- 4. a desk phone on its scripted ring -------------------------------
  m = await mark();
  await page.evaluate(() => {
    const g = window.__overtime;
    g.clock.advance(46);   // past the first PHONE_RING_MINUTES of the night
    window.__step(0.5);
    // The ring is checked here, once. It is held off for the rest of the run so
    // a ring that lands in the same 60 Hz tick as a task cue cannot take the
    // line away from the cue under test.
    g.phoneRingIndex = Number.MAX_SAFE_INTEGER;
  });
  const phoneLines = await since(m);
  const phoneCue = firstMatch(phoneLines, /a phone rings$/);
  check('a desk phone rings on its timer and is captioned',
    Boolean(phoneCue), JSON.stringify(phoneCue && phoneCue.dom));

  // ---- 5. the five task holds, each on its floor ---------------------------
  const order = ['printer', 'file', 'stamp', 'server', 'signature'];
  const EXPECT = {
    printer: /a printer starts$/,
    file: /keyboard clatter$/,
    stamp: /a stamp comes down$/,
    server: /a server beeps$/,
    signature: /a stamp comes down$/,
  };

  /** Step until the hold completes, and stop on the frame it does. */
  const stepUntilComplete = (maxSeconds) => page.evaluate((s) => {
    const g = window.__overtime;
    const n = Math.round(s * 60);
    for (let i = 0; i < n; i++) {
      g.update(1 / 60);
      if (g.tasks.state === 'complete') break;
    }
    return g.tasks.state;
  }, maxSeconds);

  async function workTask(floor) {
    await page.evaluate((n) => {
      const g = window.__overtime;
      g.loadFloor(n);
      window.__step(0.3);
      const t = g.tasks.task;
      g.player.placeAt(t.origin.x, t.origin.z);
      window.__step(0.6);
    }, floor);
    const before = await mark();
    await page.keyboard.down('e');
    const state = await stepUntilComplete(16);
    await page.keyboard.up('e');
    // The hold's own cue can land after the task state flips: the printer is a
    // committed job (warmup 0.5 s, hold 4 s, dropSeconds 4.6 s) and its
    // `a printer starts` is the interact system's onComplete at the drop time,
    // 0.6 s after the hold is done. Step past it before reading the lines.
    await page.evaluate(() => window.__step(1));
    return { state, lines: await since(before) };
  }

  /** Hold E on the terminal on floor 1 until the task is filed. */
  async function fileTask() {
    await page.evaluate(() => {
      const g = window.__overtime;
      g.loadFloor(1);
      const term = g.interact.items.find((it) => it.id === 'terminal');
      g.player.placeAt(term.x, term.z);
      window.__step(0.6);
    });
    const before = await mark();
    await page.keyboard.down('e');
    const state = await page.evaluate(() => {
      const g = window.__overtime;
      for (let i = 0; i < 10 * 60; i++) {
        g.update(1 / 60);
        if (g.tasks.state === 'filed') break;
      }
      return g.tasks.state;
    });
    await page.keyboard.up('e');
    return { state, lines: await since(before) };
  }

  for (let i = 0; i < order.length; i++) {
    const floor = i + 1;
    const worked = await workTask(floor);
    const cue = firstMatch(worked.lines, EXPECT[order[i]]);
    check(`floor ${floor}: the ${order[i]} hold is captioned`,
      worked.state === 'complete' && Boolean(cue),
      `${worked.state}, ${JSON.stringify(cue && cue.dom)}${cue ? '' : ' lines=' + JSON.stringify(worked.lines.map((l) => l.text))}`);

    // The quiet rule (audit A-12): with a loud cue on the line, the player's own
    // footsteps must not be accepted onto it.
    if (order[i] === 'printer') {
      const before = await mark();
      await page.keyboard.down('w');
      await page.evaluate(() => window.__step(2));
      await page.keyboard.up('w');
      const during = await since(before);
      const steps = during.filter((l) => /footsteps, (slow|quiet|running)$/.test(l.text));
      const accepted = steps.filter((l) => l.shown);
      check('a quiet footstep cue is refused while a loud cue is on the line',
        steps.length > 0 && accepted.length === 0,
        `${steps.length} footstep cue(s) fired, ${accepted.length} accepted; line still ${JSON.stringify(during.length ? during[during.length - 1].dom : null)}`);
    }

    // The Q4 cue, and the screenshot: the signature is the last field of the night.
    if (order[i] === 'signature') {
      mkdirSync(dirname(OUT), { recursive: true });
      const shot = await page.evaluate(() => {
        const g = window.__overtime;
        // The step that let the printer's cue land also let the Manager walk,
        // and his next footstep is a loud cue that takes the line; put the
        // signature's own cue back with the game's own call for the screenshot.
        g.playTaskCue();
        g.render(1 / 60);   // render only: no further update, so no further cue
        g.render(1 / 60);
        const el = document.getElementById('subtitle');
        return { text: el.textContent.trim(), hidden: el.classList.contains('hidden') };
      });
      await page.screenshot({ path: OUT });
      check('the screenshot is taken with a subtitle line on screen',
        shot.hidden === false && /a stamp comes down$/.test(shot.text), JSON.stringify(shot.text));
      note('screenshot', OUT);
    }

    const filed = await fileTask();
    const emailCue = firstMatch(filed.lines, /a new email$/);
    check(`task ${i + 1} files at the terminal and captions the email`,
      filed.state === 'filed' && Boolean(emailCue),
      `${filed.state}, ${JSON.stringify(emailCue && emailCue.dom)}`);
  }

  const filedCount = await page.evaluate(() => window.__overtime.filedTasks.length);
  check('all five tasks are filed', filedCount === 5, `${filedCount} filed`);

  // ---- 6. the lamp buzz under a lit lamp ----------------------------------
  m = await mark();
  const lamp = await page.evaluate(() => {
    const g = window.__overtime;
    g.loadFloor(2);
    for (const l of g.lighting.lamps) {
      if (!l || !l.light || l.light.visible === false) continue;
      g.player.placeAt(l.light.position.x, l.light.position.z);
      window.__step(0.2);
      if (g.lampBuzzHandle) break;
    }
    return Boolean(g.lampBuzzHandle);
  });
  const lampCue = firstMatch(await since(m), /a lamp buzzes$/);
  check('standing under a lit lamp captions its buzz',
    lamp && Boolean(lampCue), JSON.stringify(lampCue && lampCue.dom));

  // ---- 7. the Manager's footsteps -----------------------------------------
  m = await mark();
  await page.evaluate(() => {
    const g = window.__overtime;
    // He walks on his own floor only: go to where he is, not to a fixed floor.
    g.loadFloor(g.manager.floor);
    window.__step(0.3);
    g.manager.position.x = g.player.position.x + 1.5;
    g.manager.position.z = g.player.position.z;
    window.__step(4);
  });
  const heavyCue = firstMatch(await since(m), /^\[(left|right|centre)\] footsteps, heavy$/);
  check('the Manager\'s footsteps are captioned, with a direction',
    Boolean(heavyCue), JSON.stringify(heavyCue && heavyCue.dom));

  // ---- 8. the caught sting -------------------------------------------------
  m = await mark();
  await page.evaluate(() => {
    const g = window.__overtime;
    g.manager.startGrace(0);
    g.manager.position.x = g.player.position.x + 0.6;
    g.manager.position.z = g.player.position.z;
    window.__step(5);
    if (!g.caughtTimer) g.caught();   // the Manager's catch is the same call
  });
  const caughtCue = firstMatch(await since(m), /^caught$/);
  check('being caught captions the sting', Boolean(caughtCue), JSON.stringify(caughtCue && caughtCue.dom));

  // ---- 9. the count: 13 of 13 ---------------------------------------------
  const report = await page.evaluate(() => ({
    lines: window.__lines.map((l) => ({ text: l.text, dom: l.dom, shown: l.shown, quiet: l.quiet })),
    recipes: window.__overtime.sound.recipes,
  }));
  const shown = report.lines.filter((l) => l.shown);
  const missing = Object.keys(report.recipes).filter((key) => {
    const r = report.recipes[key];
    const variants = r.variants ? Object.values(r.variants) : [];
    return !shown.some((l) => {
      const bare = l.dom.replace(/^\[[^\]]*\]\s*/, '');
      return bare === r.subtitle || variants.includes(bare);
    });
  });
  const total = Object.keys(report.recipes).length;
  check('every one of the 13 recipes was captioned in one night',
    total === 13 && missing.length === 0,
    `${total - missing.length} of ${total}${missing.length ? ` — missing ${missing.join(', ')}` : ''}`);
  note('the captions that reached #subtitle',
    [...new Set(shown.map((l) => l.dom))].sort().join(' | '));
  note('cues refused by the quiet rule',
    JSON.stringify([...new Set(report.lines.filter((l) => !l.shown).map((l) => l.text))]));

  // ---- 10. the console ----------------------------------------------------
  check('the browser console has no errors', consoleErrors.length === 0,
    consoleErrors.length ? consoleErrors.join(' | ') : '0 errors');
  check('no uncaught page error', pageErrors.length === 0, pageErrors.join(' | ') || '0');
  check('no failed request (every asset resolved under /overtime/)', failedRequests.length === 0,
    failedRequests.join(' | ') || '0');
} finally {
  await browser.close();
  server.close();
}

const failed = steps.filter((s) => s.ok === false);
const passed = steps.filter((s) => s.ok === true);
console.log(`\n${passed.length} passed, ${failed.length} failed, ${steps.filter((s) => s.ok === null).length} noted`);
console.log(`screenshot: ${OUT}`);
console.log(`console errors: ${consoleErrors.length}`);
process.exit(failed.length ? 1 : 0);
