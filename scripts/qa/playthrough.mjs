/**
 * A scripted playthrough of one full night (v1.0.1 item 4).
 *
 * It drives the real Game instance in a headless browser: the same clock, the
 * same task system, the same interact holds — but the player is teleported
 * between the task object and the terminal instead of walking, and the clock is
 * jumped to 8:59 am at the end, because a real night is 32 minutes long.
 *
 * Run: node scripts/qa/playthrough.mjs   (from the repo root, after npm run build)
 * Needs: puppeteer-core on NODE_PATH (NODE_PATH=/scratch/node_modules here).
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, cpSync, existsSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');

const ROOT = process.cwd();
const SERVE = path.join(ROOT, '.playthrough-serve');
const PORT = 4173 + Math.floor(Math.random() * 200);

mkdirSync(path.join(SERVE, 'overtime'), { recursive: true });
cpSync(path.join(ROOT, 'dist'), path.join(SERVE, 'overtime'), { recursive: true });

const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', SERVE], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;
let failed = 0;

try {
  browser = await puppeteer.launch({
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--window-size=1280,720'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 640, height: 360 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(`http://127.0.0.1:${PORT}/overtime/?quality=low`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__overtime && window.__overtime.tasks, { timeout: 60000 });

  const ok = (name, pass, detail = '') => {
    if (!pass) failed += 1;
    console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  };

  await page.evaluate(() => { window.__overtime.startNight(); window.__overtime.manager.startGrace(1e6); });
  await sleep(500);
  ok('the night starts', await page.evaluate(() => window.__overtime.started === true));

  const order = ['printer', 'file', 'stamp', 'server', 'signature'];
  for (let i = 0; i < order.length; i++) {
    const floor = i + 1;
    const taskId = await page.evaluate((n) => {
      const g = window.__overtime;
      g.loadFloor(n);
      const t = g.tasks.task;
      g.player.placeAt(t.origin.x, t.origin.z);
      return t.id;
    }, floor);
    ok(`floor ${floor}: the task is ${order[i]}`, taskId === order[i], taskId);

    // Hold E on the object until the task completes.
    await sleep(600);
    await page.keyboard.down('e');
    const done = await page.waitForFunction(
      () => ['complete', 'filed'].includes(window.__overtime.tasks.state),
      { timeout: 60000, polling: 250 },
    ).then(() => true).catch(() => false);
    await page.keyboard.up('e');
    ok(`floor ${floor}: the hold completes the task`, done);

    // File it at the terminal on floor 1.
    await page.evaluate(() => {
      const g = window.__overtime;
      g.loadFloor(1);
      const term = g.interact.items.find((it) => it.id === 'terminal');
      g.player.placeAt(term.x, term.z);
    });
    await sleep(600);
    await page.keyboard.down('e');
    const filed = await page.waitForFunction(
      () => window.__overtime.tasks.state === 'filed',
      { timeout: 30000, polling: 250 },
    ).then(() => true).catch(() => false);
    await page.keyboard.up('e');
    ok(`task ${i + 1} files at the terminal`, filed);
  }

  const filedCount = await page.evaluate(() => window.__overtime.filedTasks.length);
  ok('all five tasks are filed', filedCount === 5, `${filedCount} filed`);

  // Jump to 8:59 am and let the clock close the night.
  await page.evaluate(() => {
    const g = window.__overtime;
    g.clock.advance(1980 - g.clock.minutes - 1);
  });
  await sleep(2000);
  await page.evaluate(() => window.__overtime.clock.advance(2));
  await sleep(1500);

  const ending = await page.evaluate(() => ({
    ended: window.__overtime.ended,
    kind: window.__overtime.endingKind ?? null,
    shown: !document.getElementById('ending').classList.contains('hidden'),
    text: document.getElementById('ending').innerText.replace(/\s+/g, ' ').slice(0, 160),
  }));
  ok('the night ends at 9:00 am', ending.ended === true);
  ok('Ending A is shown', ending.shown && /Ending A/i.test(ending.text), ending.text.slice(0, 80));
  ok('no console errors', errors.length === 0, errors.slice(0, 2).join(' | '));

  await page.screenshot({ path: path.join(ROOT, 'docs/qa/playthrough-ending.png') });
} finally {
  if (browser) await browser.close();
  srv.kill();
}

console.log(failed === 0 ? '\nPLAYTHROUGH OK' : `\nPLAYTHROUGH FAILED (${failed})`);
process.exit(failed === 0 ? 0 : 1);
