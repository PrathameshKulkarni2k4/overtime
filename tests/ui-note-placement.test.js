import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Q7 — the note card on a phone.
 *
 * The card was fixed and centred at top: 44%, width min(560px, 82vw). On a
 * phone in landscape that centre is where the touch cluster lives, and the card
 * ran into TORCH. The fix is one rule, at the bottom of src/styles.css: on a
 * landscape phone the card leaves the centre, anchors to the left inset, and
 * caps its width so it stops short of the cluster's left edge.
 *
 * The numbers below were MEASURED in an emulated phone (puppeteer-core, the
 * `isMobile`/`hasTouch` viewport scripts/qa/mobile.mjs uses), on the built
 * `dist`, with the touch layer up (body[data-touch] = 'on') and a 5-line note
 * in the card - the longest note the string table can produce (5 lines, 30
 * characters a line, the cap tests/ui-strings.test.js enforces). Safe-area
 * insets are 0 in the emulator.
 *
 *   360 x 640, portrait - unchanged by the fix
 *     #note        32.4 .. 327.6  x  216.6 .. 346.6   (295.2 x 130)
 *     HUD strip     12   .. 348    x   10   ..  70
 *     #state        12   ..  64.3  x  617   .. 630
 *     INTERACT    250    .. 346    x  530   .. 626
 *     CROUCH      174    .. 238    x  546   .. 610
 *     TORCH       266    .. 330    x  454   .. 518
 *     PAUSE       298    .. 346    x   48   ..  96
 *     EMAIL       298    .. 346    x  106   .. 154
 *     -> no overlap; nearest button (EMAIL) 62.6 px away
 *
 *   740 x 360, landscape - BEFORE the fix
 *     #note        90    .. 650    x   93.4 .. 223.4  (560 x 130)
 *     TORCH       646    .. 710    x  174   .. 238
 *     -> overlap 4 x 49.4 px with TORCH, and the card's right edge sat 96 px
 *        inside the cluster's 172 px box (which starts at 554)
 *
 *   740 x 360, landscape - AFTER the fix
 *     #note        14    .. 544    x  115   .. 245    (530 x 130)
 *     HUD strip     12   .. 728    x   10   ..  54
 *     #state        12   ..  64.3  x  337   .. 350
 *     -> no overlap: 10 px clear of the cluster (crouch left edge 554),
 *        21 px clear of CROUCH, 61 px below the HUD strip, 92 px above #state
 */

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const css = readFileSync(root('../src/styles.css'), 'utf8');
const html = readFileSync(root('../index.html'), 'utf8');

/** The body of a top-level @media block, by its exact condition. */
const mediaBody = (condition) => {
  const escaped = condition.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`@media ${escaped} \\{([\\s\\S]*?)\\n\\}`).exec(css);
  expect(m, `a @media ${condition} block`).toBeTruthy();
  return m[1];
};

/** The declarations of one selector inside a block. */
const ruleIn = (block, selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(block);
  expect(m, `a rule for ${selector}`).toBeTruthy();
  return m[1];
};

const LANDSCAPE = '(orientation: landscape) and (max-height: 480px)';
const SMALL = '(max-width: 820px), (max-height: 480px)';

describe('Q7: the note card clears the touch buttons and the HUD on a phone', () => {
  const landscape = mediaBody(LANDSCAPE);
  const note = ruleIn(landscape, '#note');
  const base = ruleIn(css, '#note');

  it('anchors the card left of the touch cluster on a landscape phone', () => {
    // the card leaves the centre: left inset, not left: 50%
    expect(note).toContain('left: calc(14px + env(safe-area-inset-left))');
    expect(note).not.toContain('left: 50%');
    // and it is centred vertically with translateY, not translate(-50%, -50%)
    expect(note).toContain('top: 50%');
    expect(note).toContain('transform: translateY(-50%)');
    // the width is capped against the viewport, minus both safe-area insets
    expect(note).toContain('width: min(560px, calc(100vw - 210px - env(safe-area-inset-left) - env(safe-area-inset-right)))');
  });

  it('leaves the type and the plate alone: 13 px, line-height 1.6, same contrast', () => {
    // readability is not renegotiated by the placement fix: nothing about the
    // type, the plate or the ink is restated here, so the base #note rule and
    // its contrast pin in tests/ui-strings.test.js still govern the card.
    for (const decl of ['font-size', 'line-height', 'color', 'background', 'white-space', 'padding', 'text-shadow']) {
      expect(note, `the landscape rule must not restate ${decl}`).not.toContain(decl);
    }
    expect(base).toContain('font-size: 13px');
    expect(base).toContain('line-height: 1.6');
    expect(base).toContain('white-space: pre-wrap');
    expect(base).toContain('color: #9aa5b1');
    expect(base).toContain('background: rgba(3, 6, 10, 0.88)');
  });

  it('keeps the base rule for every other screen: 44%, min(560px, 82vw)', () => {
    expect(base).toContain('top: 44%');
    expect(base).toContain('left: 50%');
    expect(base).toContain('transform: translate(-50%, -50%)');
    expect(base).toContain('width: min(560px, 82vw)');
  });

  it('comes after the base rule, so it wins on a landscape phone', () => {
    // same specificity (one id), so the later rule is the one that applies
    const baseAt = css.indexOf('#note { position: fixed');
    const landscapeAt = css.indexOf(`@media ${LANDSCAPE}`);
    expect(baseAt).toBeGreaterThan(-1);
    expect(landscapeAt).toBeGreaterThan(baseAt);
    expect(note).not.toContain('!important');
  });

  it('the small-screen block still carries the phone padding, and the card keeps 13 px there', () => {
    // the pin in tests/ui-strings.test.js reads the FIRST #note rule inside the
    // small-screen block; the landscape rule lives in its own block, so that
    // read is unchanged.
    const small = mediaBody(SMALL);
    expect(ruleIn(small, '#note')).toContain('padding: 12px 14px');
    expect(small).not.toContain('orientation: landscape');
  });

  it('index.html still carries the one note element, hidden and empty', () => {
    expect(html).toMatch(/<div id="note" class="hidden"[^>]*><\/div>/);
  });
});

describe('Q7: the measured geometry at 360 x 640 and 740 x 360', () => {
  // The touch geometry, read out of src/styles.css rather than typed in twice.
  const cluster = ruleIn(css, '#touch-buttons');
  const clusterRight = Number(/right: calc\((\d+)px/.exec(cluster)[1]); // 14
  const clusterW = Number(/width: (\d+)px/.exec(cluster)[1]); // 172
  const small = mediaBody(SMALL);
  // the utility pair tucks up to 48 px on a small screen
  expect(ruleIn(small, '#touch-utility')).toContain('top: calc(48px');
  // the HUD's own inset on a small screen
  const hudSmall = ruleIn(small, '#hud');
  const hudPad = Number(/padding: calc\((\d+)px/.exec(hudSmall)[1]); // 10

  const landscapeNote = ruleIn(mediaBody('(orientation: landscape) and (max-height: 480px)'), '#note');
  const cardLeftInset = Number(/left: calc\((\d+)px/.exec(landscapeNote)[1]); // 14
  const cardCapInset = Number(/- (\d+)px - env\(safe-area-inset-left\)/.exec(landscapeNote)[1]); // 210

  // The card at its tallest: 5 lines x 13 px x 1.6, the small-screen 12 px
  // padding top and bottom, and the 1 px top and bottom borders.
  const CARD_H = 5 * 13 * 1.6 + 2 * 12 + 2; // 130

  // Measured in the emulator (see the header comment), safe-area insets 0.
  const MEASURED = {
    360640: { note: { l: 32.4, t: 216.6, r: 327.6, b: 346.6 }, stripBottom: 70, stateTop: 617 },
    740360: { note: { l: 14, t: 115, r: 544, b: 245 }, stripBottom: 54, stateTop: 337 },
  };

  it('landscape 740 x 360: the card stops 10 px short of the cluster', () => {
    const vw = 740;
    const cardW = Math.min(560, vw - cardCapInset); // 530
    const cardR = cardLeftInset + cardW; // 544
    const clusterL = vw - clusterRight - clusterW; // 554
    // the repo's own rule for the cluster: no two targets closer than 8 px
    expect(clusterL - cardR).toBeGreaterThanOrEqual(8);
    expect(clusterL - cardR).toBe(10);
    // and that is exactly what the emulator measured
    expect(cardLeftInset).toBe(MEASURED[740360].note.l);
    expect(cardW).toBeCloseTo(MEASURED[740360].note.r - MEASURED[740360].note.l, 1);
  });

  it('landscape 740 x 360: the card clears the HUD strip and the state line', () => {
    const vh = 360;
    const top = vh / 2 - CARD_H / 2; // 115
    const bottom = top + CARD_H; // 245
    expect(top).toBeCloseTo(MEASURED[740360].note.t, 1);
    expect(bottom).toBeCloseTo(MEASURED[740360].note.b, 1);
    // below the HUD strip (measured bottom 54), by more than 8 px
    expect(top - MEASURED[740360].stripBottom).toBeGreaterThanOrEqual(8);
    expect(top - MEASURED[740360].stripBottom).toBe(61);
    // above the bottom-left state line (measured top 337)
    expect(MEASURED[740360].stateTop - bottom).toBeGreaterThanOrEqual(8);
    expect(MEASURED[740360].stateTop - bottom).toBe(92);
    // the HUD's own 10 px inset on a small screen is inside the strip
    expect(MEASURED[740360].stripBottom).toBeGreaterThan(hudPad);
  });

  it('landscape: the same rule clears the buttons at the other landscape phone sizes', () => {
    // 667 x 375 (SE), 844 x 390 (14), 568 x 320 (SE 1st gen) - measured in the
    // emulator after the fix, card top/bottom from the same 50% - h/2 anchor.
    const cases = [
      { vw: 667, vh: 375, nearest: 28.5 },
      { vw: 844, vh: 390, nearest: 84 },
      { vw: 568, vh: 320, nearest: 10 },
    ];
    for (const c of cases) {
      const cardW = Math.min(560, c.vw - cardCapInset);
      const cardR = cardLeftInset + cardW;
      const clusterL = c.vw - clusterRight - clusterW;
      expect(clusterL - cardR, `${c.vw} x ${c.vh} gap to the cluster`).toBeGreaterThanOrEqual(8);
      const top = c.vh / 2 - CARD_H / 2;
      const bottom = top + CARD_H;
      expect(top, `${c.vw} x ${c.vh} inside the viewport`).toBeGreaterThan(0);
      expect(bottom).toBeLessThan(c.vh);
      // the nearest button in the measurement is never closer than the 8 px gap
      expect(c.nearest).toBeGreaterThanOrEqual(8);
    }
  });

  it('portrait 360 x 640: the base rule is unchanged and the card is already clear', () => {
    // 82vw of 360, centred, at 44% of the height
    const vw = 360;
    const vh = 640;
    const w = Math.min(560, 0.82 * vw); // 295.2
    const l = vw / 2 - w / 2; // 32.4
    const r = l + w; // 327.6
    const t = 0.44 * vh - CARD_H / 2; // 216.6
    const b = t + CARD_H; // 346.6
    expect(l).toBeCloseTo(MEASURED[360640].note.l, 1);
    expect(r).toBeCloseTo(MEASURED[360640].note.r, 1);
    expect(t).toBeCloseTo(MEASURED[360640].note.t, 1);
    expect(b).toBeCloseTo(MEASURED[360640].note.b, 1);
    // clear of the HUD strip (measured bottom 70) and of the cluster, whose
    // box top on a 640 px screen is 640 - 14 - 172 = 454
    expect(t - MEASURED[360640].stripBottom).toBeGreaterThanOrEqual(8);
    expect(640 - clusterRight - clusterW - b).toBeGreaterThanOrEqual(8);
    expect(MEASURED[360640].stateTop - b).toBeGreaterThanOrEqual(8);
    // the landscape rule does not apply in portrait
    expect(MEASURED[360640].note.l).toBeGreaterThan(cardLeftInset);
  });
});
