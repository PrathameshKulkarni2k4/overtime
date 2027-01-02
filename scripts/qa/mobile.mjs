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

  // The redesigned cluster (v1.0.1): INTERACT is a hold, like E. The four
  // checks above cover the other four buttons; this one covers the big one.
  const interact = await page.evaluate(async () => {
    const g = window.__overtime;
    const el = document.getElementById('touch-interact');
    const ev = (type) => el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 4, pointerType: 'touch',
    }));
    const before = g.input.down('KeyE');
    ev('pointerdown');
    await new Promise((r) => setTimeout(r, 250));
    const held = g.input.down('KeyE');
    const painted = el.classList.contains('is-down') && el.getAttribute('aria-pressed') === 'true';
    ev('pointerup');
    await new Promise((r) => setTimeout(r, 250));
    return { before, held, painted, after: g.input.down('KeyE') };
  });
  ok(
    'the interact button holds E and lets go',
    interact.before === false && interact.held === true && interact.painted === true && interact.after === false,
    JSON.stringify(interact),
  );

  // The cluster's geometry: five round targets in an arc, all reachable on the
  // screen and none of them covering another, or a thumb lands on the wrong one.
  const cluster = await page.evaluate(() => {
    const ids = ['touch-interact', 'touch-crouch', 'touch-torch', 'touch-email', 'touch-pause'];
    const rects = ids.map((id) => {
      const r = document.getElementById(id).getBoundingClientRect();
      return { id, l: r.left, t: r.top, r: r.right, b: r.bottom };
    });
    const offscreen = rects
      .filter((x) => x.l < 0 || x.t < 0 || x.r > window.innerWidth || x.b > window.innerHeight)
      .map((x) => x.id);
    const overlaps = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (ox > 0 && oy > 0) overlaps.push(`${a.id}/${b.id} overlap ${Math.round(ox)}x${Math.round(oy)} px`);
      }
    }
    return { offscreen, overlaps, sizes: rects.map((x) => `${x.id} ${Math.round(x.r - x.l)}x${Math.round(x.b - x.t)}`) };
  });
  ok('all five buttons sit inside the viewport', cluster.offscreen.length === 0, cluster.offscreen.join(', '));
  ok('no two touch buttons overlap', cluster.overlaps.length === 0, cluster.overlaps.join('; ') || cluster.sizes.join(', '));

  // Q7: the note card on a phone. The card is fixed and centred at top: 44%,
  // and in landscape that centre is where the touch cluster sits, so on a
  // landscape phone it anchors left and caps its width instead (the last
  // @media block in src/styles.css). Measured on the real layout at the two
  // sizes the item names: this page's own portrait viewport, and 740 x 360,
  // which is set here and put back afterwards.
  const noteFits = () =>
    page.evaluate(() => {
      const r = (el) => {
        const b = el.getBoundingClientRect();
        return { l: b.left, t: b.top, r: b.right, b: b.bottom };
      };
      const note = document.getElementById('note');
      const n = r(note);
      const overlap = (a, b) => {
        const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        return ox > 0 && oy > 0 ? `${Math.round(ox)}x${Math.round(oy)} px` : '';
      };
      const hits = [];
      for (const id of ['touch-interact', 'touch-crouch', 'touch-torch', 'touch-pause', 'touch-email']) {
        const over = overlap(n, r(document.getElementById(id)));
        if (over) hits.push(`${id} ${over}`);
      }
      // the HUD strip: the top plates together (hud-top, objective, lift hint,
      // noise bar). #state sits bottom-left on its own and is checked too.
      const parts = ['#hud .hud-top', '#objective', '#objective-hint', '#noise']
        .map((s) => document.querySelector(s))
        .filter((e) => e && e.getBoundingClientRect().height > 0)
        .map((e) => e.getBoundingClientRect());
      if (parts.length) {
        const strip = {
          l: Math.min(...parts.map((b) => b.left)),
          t: Math.min(...parts.map((b) => b.top)),
          r: Math.max(...parts.map((b) => b.right)),
          b: Math.max(...parts.map((b) => b.bottom)),
        };
        const over = overlap(n, strip);
        if (over) hits.push(`HUD strip ${over}`);
      }
      const state = r(document.getElementById('state'));
      if (state.b - state.t > 0) {
        const over = overlap(n, state);
        if (over) hits.push(`#state ${over}`);
      }
      const inView = n.l >= 0 && n.t >= 0 && n.r <= window.innerWidth && n.b <= window.innerHeight;
      const text = getComputedStyle(note);
      return {
        hits,
        inView,
        size: `${window.innerWidth}x${window.innerHeight}`,
        box: `${Math.round(n.l)},${Math.round(n.t)} ${Math.round(n.r - n.l)}x${Math.round(n.b - n.t)}`,
        type: `${text.fontSize} / ${text.lineHeight} / ${text.whiteSpace}`,
      };
    });

  // The longest note the string table can produce: 5 lines.
  await page.evaluate(() => window.__overtime.hud.showNote('note.record'));
  await sleep(200);
  const notePortrait = await noteFits();
  ok(
    'the note card clears the buttons and the HUD in portrait',
    notePortrait.hits.length === 0 && notePortrait.inView,
    `${notePortrait.size}: note ${notePortrait.box} (${notePortrait.type}) ${notePortrait.hits.join('; ')}`,
  );

  const viewport = page.viewport();
  await page.setViewport({ ...viewport, width: 740, height: 360 });
  await sleep(400);
  const noteLandscape = await noteFits();
  ok(
    'the note card clears the buttons and the HUD at 740 x 360',
    noteLandscape.hits.length === 0 && noteLandscape.inView,
    `${noteLandscape.size}: note ${noteLandscape.box} (${noteLandscape.type}) ${noteLandscape.hits.join('; ')}`,
  );
  await page.setViewport(viewport);
  await page.evaluate(() => window.__overtime.hud.hideNote());
  await sleep(300);

  ok('no console errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  await page.screenshot({ path: path.join(ROOT, 'docs/qa/mobile-emulated.png') });
} finally {
  if (browser) await browser.close();
  srv.kill();
}

console.log(failed === 0 ? '\nMOBILE OK' : `\nMOBILE FAILED (${failed})`);
process.exit(failed === 0 ? 0 : 1);
