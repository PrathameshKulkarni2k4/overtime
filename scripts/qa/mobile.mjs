/**
 * A phone check in an emulated iPhone (v1.0.1 item 5).
 *
 * It is NOT a real phone: no touch digitiser, no iOS Safari, no notch inset, no
 * phone GPU. What it does prove is that the touch layer still works on the
 * merged build: the touch UI shows on a coarse pointer, a tap starts the night,
 * the stick moves the player, the look drag turns the view, and the buttons do
 * what they say.
 *
 * Run: node scripts/qa/mobile.mjs   (from the repo root, after npm run build)
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, cpSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');

const ROOT = process.cwd();
const SERVE = path.join(ROOT, '.mobile-serve');
const PORT = 4400 + Math.floor(Math.random() * 200);
mkdirSync(path.join(SERVE, 'overtime'), { recursive: true });
cpSync(path.join(ROOT, 'dist'), path.join(SERVE, 'overtime'), { recursive: true });

const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', SERVE], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (!pass) failed += 1;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

try {
  browser = await puppeteer.launch({
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  const page = await browser.newPage();
  await page.emulate({
    viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(`http://127.0.0.1:${PORT}/overtime/?quality=low`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__overtime && window.__overtime.tasks, { timeout: 60000 });
  await sleep(800);

  const ui = await page.evaluate(() => ({
    touch: !document.getElementById('touch').classList.contains('hidden'),
    bodyFlag: document.body.dataset.touch || '',
    isTouch: window.__overtime.input.isTouch === true,
    rotateHint: (document.getElementById('touch-rotate')?.textContent || '').trim(),
  }));
  ok('the touch layer is shown on a coarse pointer', ui.touch && ui.bodyFlag === 'on', `body[data-touch]=${ui.bodyFlag}`);
  ok('Input knows it is a touch device', ui.isTouch);
  ok('the portrait hint has text', ui.rotateHint.length > 0, ui.rotateHint.slice(0, 40));

  // Tap the title: the night starts.
  await page.touchscreen.tap(195, 420);
  await sleep(700);
  ok('a tap starts the night', await page.evaluate(() => window.__overtime.started === true));

  // The stick: pointerdown at (90, 620), drag 40 px up, release.
  const moved = await page.evaluate(async () => {
    const g = window.__overtime;
    const zone = document.getElementById('touch-move');
    const r = zone.getBoundingClientRect();
    const x = r.left + r.width * 0.35;
    const y = r.top + r.height * 0.6;
    const ev = (type, cx, cy, id) => zone.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: cx, clientY: cy,
    }));
    ev('pointerdown', x, y, 1);
    ev('pointermove', x, y - 45, 1);
    const before = g.player.position.z;
    await new Promise((res) => setTimeout(res, 1200));
    const after = g.player.position.z;
    const stickShown = !document.getElementById('touch-stick').classList.contains('hidden');
    ev('pointerup', x, y - 45, 1);
    return { moved: Math.abs(after - before) > 0.05, stickShown };
  });
  ok('the stick shows and moves the player', moved.moved && moved.stickShown, JSON.stringify(moved));

  // Look drag on the right half.
  const looked = await page.evaluate(async () => {
    const g = window.__overtime;
    const zone = document.getElementById('touch-look');
    const r = zone.getBoundingClientRect();
    const x = r.left + r.width * 0.5;
    const y = r.top + r.height * 0.5;
    const ev = (type, cx, cy) => zone.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 2, pointerType: 'touch', clientX: cx, clientY: cy,
    }));
    const before = g.player.yaw;
    ev('pointerdown', x, y);
    ev('pointermove', x + 60, y);
    ev('pointermove', x + 120, y);
    await new Promise((res) => setTimeout(res, 300));
    ev('pointerup', x + 120, y);
    return { turned: Math.abs(g.player.yaw - before) > 0.01, delta: g.player.yaw - before };
  });
  ok('the look drag turns the view', looked.turned, `yaw ${looked.delta.toFixed(3)}`);

  // The buttons.
  const buttons = await page.evaluate(async () => {
    const g = window.__overtime;
    const tap = (id) => document.getElementById(id).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 3, pointerType: 'touch' }));
    tap('touch-torch');
    await new Promise((r) => setTimeout(r, 300));
    const torch = g.torch.on === true;
    tap('touch-crouch');
    await new Promise((r) => setTimeout(r, 300));
    const crouch = g.player.crouching === true;
    tap('touch-email');
    await new Promise((r) => setTimeout(r, 400));
    const email = !document.getElementById('email-panel').classList.contains('hidden');
    tap('touch-pause');
    await new Promise((r) => setTimeout(r, 400));
    const paused = g.hud.paused === true;
    return { torch, crouch, email, paused };
  });
  ok('the torch button turns the torch on', buttons.torch);
  ok('the crouch button crouches', buttons.crouch);
  ok('the email button opens the email panel', buttons.email);
  ok('the pause button opens the pause card', buttons.paused);

  ok('no console errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  await page.screenshot({ path: path.join(ROOT, 'docs/qa/mobile-emulated.png') });
} finally {
  if (browser) await browser.close();
  srv.kill();
}

console.log(failed === 0 ? '\nMOBILE OK' : `\nMOBILE FAILED (${failed})`);
process.exit(failed === 0 ? 0 : 1);
