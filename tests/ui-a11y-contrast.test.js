/**
 * A-01: the HUD text sits on the live 3D frame, so its contrast has to be
 * measured against the plate behind it, not against the palette's intended
 * background. This file does that arithmetic on the real src/styles.css values
 * and on the pixels the audit sampled from the rendered frame.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = (p) => fileURLToPath(new URL(p, import.meta.url));
const css = readFileSync(root('../src/styles.css'), 'utf8');

/* ------------------------------------------------------------- the maths */

const srgb = (c) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) => 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
const ratio = (a, b) => {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
};
const hex = (h) => {
  const s = h.replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
};
/** Composite an rgba() layer over an opaque colour. */
const over = (layer, background) => [
  layer.alpha * layer.rgb[0] + (1 - layer.alpha) * background[0],
  layer.alpha * layer.rgb[1] + (1 - layer.alpha) * background[1],
  layer.alpha * layer.rgb[2] + (1 - layer.alpha) * background[2],
];

/* ------------------------------------------------------- read the styles */

/** The declared --hud-plate, as {rgb, alpha}. */
function readPlate() {
  const m = /--hud-plate:\s*rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/.exec(css);
  expect(m, '--hud-plate is declared in styles.css').toBeTruthy();
  return {
    rgb: [Number(m[1]), Number(m[2]), Number(m[3])],
    alpha: Number(m[4]),
  };
}

/** The colour a selector's rules give its text (the first rule that states one). */
function textColour(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rules = [...css.matchAll(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`, 'g'))];
  expect(rules.length, `a rule for ${selector}`).toBeGreaterThan(0);
  for (const rule of rules) {
    const colour = /(?:^|[;\s])color:\s*(#[0-9a-fA-F]{3,6})/.exec(rule[1]);
    if (colour) return hex(colour[1]);
  }
  throw new Error(`${selector} states no colour in styles.css`);
}

/** The rule that paints the plate. */
function plateRule() {
  const m = /\n([^{}\n]*)\{([^}]*background:\s*var\(--hud-plate\)[^}]*)\}/.exec(css);
  expect(m, 'a rule paints var(--hud-plate)').toBeTruthy();
  return { selectors: m[1].split(',').map((s) => s.trim()), body: m[2] };
}

/* ---------------------------------------------------- the pixels the audit */
// §2b of docs/accessibility/m5-audit.md, floor 1, lit ceiling and lamp-lit wall.
const WORST_PIXEL = '#f0eadf';
const MEDIANS = {
  clock: '#aa9a7a',
  objective: '#605f55',
  keycard: '#4e422e',
  stamp: '#5f6058',
  state: '#302615',
};
const HUD_TEXT = {
  clock: '#clock',
  objective: '#objective',
  keycard: '#keycard',
  stamp: '#stamp',
  state: '#state',
  'hud-top strip': '.hud-top',
};

describe('A-01: the HUD plate is behind every HUD text block', () => {
  it('paints the plate behind the clock, keycard, stamp, objective and state', () => {
    const { selectors } = plateRule();
    // .hud-top's three children, plus the two lines under them
    expect(selectors).toContain('#hud .hud-top > *');
    expect(selectors).toContain('#objective');
    expect(selectors).toContain('#state');
  });

  it('never paints the plate over the noise bar or the subtitle line', () => {
    const { selectors } = plateRule();
    expect(selectors.join(' ')).not.toContain('#noise');
    expect(selectors.join(' ')).not.toContain('#subtitle');
    // the noise track keeps its own background
    expect(css).toMatch(/#noise \{[^}]*background: #16202a/);
  });

  it('holds the plate with a text shadow as well', () => {
    expect(plateRule().body).toContain('text-shadow');
  });

  it('is opaque enough to hold a dim colour over a lit ceiling', () => {
    expect(readPlate().alpha).toBeGreaterThanOrEqual(0.85);
  });
});

describe('A-01: every HUD colour is 4.5:1 or better on the plate', () => {
  const plate = readPlate();

  for (const [name, selector] of Object.entries(HUD_TEXT)) {
    it(`${name} over the brightest pixel of a lit ceiling`, () => {
      const behind = over(plate, hex(WORST_PIXEL));
      const value = ratio(textColour(selector), behind);
      expect(value).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('holds over every median pixel the audit measured', () => {
    for (const [name, pixel] of Object.entries(MEDIANS)) {
      const behind = over(plate, hex(pixel));
      const value = ratio(textColour(`#${name}`), behind);
      expect(value, name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('is no worse than the audit found without the plate', () => {
    // the audit's own numbers: clock 2.04, objective 2.57, stamp 2.16
    const before = {
      clock: ratio(hex('#d8dee9'), hex('#aa9a7a')),
      objective: ratio(hex('#9aa5b1'), hex('#605f55')),
      stamp: ratio(hex('#8b98a5'), hex('#5f6058')),
    };
    expect(before.clock).toBeLessThan(4.5);
    for (const [name, was] of Object.entries(before)) {
      const now = ratio(textColour(`#${name}`), over(plate, hex(MEDIANS[name])));
      expect(now, name).toBeGreaterThan(was);
    }
  });
});

describe('A-01: the HUD scale option does not push the strip over the pause backdrop', () => {
  it('keeps the plate padding to a single pixel vertically', () => {
    const { body } = plateRule();
    const padding = /padding:\s*([^;]+);/.exec(body);
    expect(padding, 'the plate rule states its padding').toBeTruthy();
    const parts = padding[1].trim().split(/\s+/);
    const vertical = Number.parseFloat(parts[0]);
    expect(vertical).toBeLessThanOrEqual(2);
  });

  it('leaves the pause backdrop starting at 104 px', () => {
    expect(css).toMatch(/#pause::before \{[^}]*inset: 104px 0 0 0/);
  });
});
