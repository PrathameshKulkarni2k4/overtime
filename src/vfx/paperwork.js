import * as THREE from 'three';

/**
 * Q17 — the building's own paperwork: the two canvas textures the night is
 * administered with, and the one quad the monitors carry them on.
 *
 *   monitorAtlasTexture(texts)  one canvas, one panel per string, drawn side by
 *                               side. Every monitor on the floor is one instance
 *                               of ONE InstancedMesh sampling one panel of this
 *                               atlas (World.buildMonitorScreens), so a floor of
 *                               six screens with four different messages is one
 *                               draw call, not six - the same rule the kit's
 *                               props follow.
 *   noticeboardTexture(lines)   the noticeboard's paper: a heading, the rules,
 *                               a footer, all of them strings from the one
 *                               string table (src/ui/strings.js).
 *
 * Both are drawn with a 2d canvas, the way the lift's floor indicator already is
 * (floorIndicatorTexture in src/world/Kit.js): nothing is an image asset and
 * nothing is text typed into the code. Both return null where there is no DOM
 * - the tests build the world in node - and the caller falls back to no mesh.
 *
 * The two `draw...` functions take the context as an argument, so a test can
 * hand them a recording context and read the words back out of the drawing
 * calls without a canvas at all.
 */

/** One panel of the monitor atlas, in pixels: 16:9, the shape of a screen. */
export const SCREEN_PANEL = Object.freeze({ width: 192, height: 108 });

/** The quad the screen text is drawn on, in metres: the monitor's own face. */
export const SCREEN_QUAD = Object.freeze({ width: 0.46, height: 0.26 });

/** The noticeboard's paper, in pixels: a sheet a little taller than it is wide. */
export const BOARD_PAPER = Object.freeze({ width: 512, height: 640 });

/** The screen's colours: a dark tube, a dim grey-white message, a faint chrome bar. */
const SCREEN = Object.freeze({
  background: '#0a0d10',
  chrome: '#141a20',
  ink: '#c9d2d8',
  dim: '#5d6a73',
});

/** The noticeboard's colours: a framed sheet of rules on an office board. */
const BOARD = Object.freeze({
  frame: '#23262a',
  paper: '#e6e2d6',
  ink: '#1b1e22',
  rule: '#4a4f55',
  header: '#8f2f2f',
});

/**
 * A canvas and its 2d context, or null where there is no DOM (node).
 * @param {number} width
 * @param {number} height
 * @returns {{canvas: object, ctx: object}|null}
 */
function makeCanvas(width, height) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  let canvas;
  try {
    canvas = document.createElement('canvas');
  } catch {
    return null;
  }
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

/**
 * Break a line of text so no word hangs off the edge of the paper.
 * @param {object} ctx a 2d context (or a stand-in with measureText)
 * @param {string} text
 * @param {number} maxWidth pixels
 * @returns {string[]} one or more lines, in order
 */
export function wrapText(ctx, text, maxWidth) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const measure = (value) => (ctx.measureText ? ctx.measureText(value).width : value.length * 8);
  const lines = [];
  let line = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const next = `${line} ${words[i]}`;
    if (measure(next) <= maxWidth) {
      line = next;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

/**
 * Draw one monitor's message onto its panel of the atlas.
 *
 * The screen is a dark tube with a chrome bar across the top and the message in
 * dim grey, left aligned under it - the look of a workstation that has been
 * signed out of and left. The text is whatever string the caller passes: this
 * function never invents a word of its own.
 *
 * @param {object} ctx a 2d context
 * @param {number} x left edge of the panel, in pixels
 * @param {number} y top edge of the panel, in pixels
 * @param {number} width panel width, in pixels
 * @param {number} height panel height, in pixels
 * @param {string} text the message (a value from src/ui/strings.js)
 * @returns {string[]} the lines as drawn, so a caller can check the wrap
 */
export function drawMonitorPanel(ctx, x, y, width, height, text) {
  if (!ctx) return [];
  const pad = Math.round(width * 0.09);
  ctx.fillStyle = SCREEN.background;
  ctx.fillRect(x, y, width, height);
  // The window chrome: one bar across the top, the way a signed-out session
  // still shows the application it was in.
  ctx.fillStyle = SCREEN.chrome;
  ctx.fillRect(x, y, width, Math.round(height * 0.16));
  ctx.fillStyle = SCREEN.dim;
  ctx.fillRect(x + pad, y + Math.round(height * 0.055), Math.round(width * 0.28), Math.round(height * 0.05));

  ctx.fillStyle = SCREEN.ink;
  ctx.font = `bold ${Math.round(height * 0.15)}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const lines = wrapText(ctx, text, width - pad * 2);
  const lineHeight = Math.round(height * 0.2);
  const top = y + Math.round(height * 0.3);
  lines.forEach((line, i) => ctx.fillText(line, x + pad, top + i * lineHeight));
  return lines;
}

/**
 * The screen atlas: one canvas, one panel per message, laid out left to right.
 * A monitor picks its panel with the `aPanel` instanced attribute (see
 * panelUOffset) and the material's own shader shifts the UVs by it.
 * @param {string[]} texts the messages, one per panel, in order
 * @returns {THREE.CanvasTexture|null} null where there is no DOM
 */
export function monitorAtlasTexture(texts) {
  const list = Array.isArray(texts) ? texts : [];
  if (!list.length) return null;
  const { canvas, ctx } = makeCanvas(
    SCREEN_PANEL.width * list.length,
    SCREEN_PANEL.height,
  ) ?? { canvas: null, ctx: null };
  if (!canvas) return null;
  list.forEach((text, i) => {
    drawMonitorPanel(ctx, i * SCREEN_PANEL.width, 0, SCREEN_PANEL.width, SCREEN_PANEL.height, text);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The u offset of one panel of the atlas, 0..1. The instance at index i of the
 * screen mesh samples the i-th panel, so the same six monitors can show four
 * different messages on one draw call.
 * @param {number} index panel index
 * @param {number} count panels in the atlas
 * @returns {number} the u offset of the panel's left edge
 */
export function panelUOffset(index, count) {
  if (!Number.isFinite(count) || count <= 0) return 0;
  const i = ((Math.trunc(index) % count) + count) % count;
  return i / count;
}

/**
 * The quad one monitor's message is drawn on, in metres, facing +Z: the
 * monitor's own screen face, a hair in front of it so it never z-fights the
 * bezel the kit builds. Centred on its own origin, with UVs 0..1 so the shader
 * can pick a panel.
 * @param {{width:number, height:number}} [size]
 * @returns {THREE.BufferGeometry}
 */
export function monitorScreenGeometry(size = SCREEN_QUAD) {
  const geometry = new THREE.PlaneGeometry(size.width, size.height);
  geometry.name = 'monitor-screen';
  return geometry;
}

/**
 * Draw the noticeboard's paper: a heading, the building's rules as a numbered
 * list, and a footer, all of them strings the caller took from the one string
 * table. Nothing here invents a word.
 * @param {object} ctx a 2d context
 * @param {number} width canvas width, in pixels
 * @param {number} height canvas height, in pixels
 * @param {{heading:string, rules:string[], footer:string}} lines
 * @returns {string[]} every line as drawn, in order (for a test to read back)
 */
export function drawNoticeboard(ctx, width, height, lines = {}) {
  if (!ctx) return [];
  const drawn = [];

  // The frame, then the paper pinned inside it. The frame is part of the
  // texture on purpose: noticeboardGeometry() pins the board's side faces to
  // this border, so one box and one draw call carries the whole board.
  ctx.fillStyle = BOARD.frame;
  ctx.fillRect(0, 0, width, height);
  const inset = Math.round(width * 0.045);
  ctx.fillStyle = BOARD.paper;
  ctx.fillRect(inset, inset, width - inset * 2, height - inset * 2);

  const pad = inset + Math.round(width * 0.06);
  const span = width - pad * 2;

  // The heading: centred, the board's one line in colour.
  let y = pad;
  ctx.fillStyle = BOARD.header;
  ctx.font = `bold ${Math.round(height * 0.05)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const heading = wrapText(ctx, lines.heading, span);
  for (const line of heading) {
    ctx.fillText(line, width / 2, y);
    drawn.push(line);
    y += Math.round(height * 0.055);
  }
  y += Math.round(height * 0.02);
  ctx.fillStyle = BOARD.rule;
  ctx.fillRect(pad, y, span, 2);
  y += Math.round(height * 0.03);

  // The rules: numbered, left aligned, wrapped to the paper.
  ctx.fillStyle = BOARD.ink;
  ctx.font = `${Math.round(height * 0.034)}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const lineHeight = Math.round(height * 0.038);
  (lines.rules ?? []).forEach((rule, i) => {
    const wrapped = wrapText(ctx, rule, span - lineHeight);
    wrapped.forEach((line, j) => {
      const text = j === 0 ? `${i + 1}. ${line}` : `   ${line}`;
      ctx.fillText(text, pad, y);
      drawn.push(text);
      y += lineHeight;
    });
    y += Math.round(lineHeight * 0.5);
  });

  // The footer: who posted it, and when it is reviewed.
  const footer = wrapText(ctx, lines.footer, span);
  ctx.fillStyle = BOARD.rule;
  ctx.font = `${Math.round(height * 0.027)}px sans-serif`;
  let fy = height - pad - footer.length * Math.round(height * 0.031);
  for (const line of footer) {
    ctx.fillText(line, pad, fy);
    drawn.push(line);
    fy += Math.round(height * 0.031);
  }
  return drawn;
}

/**
 * The noticeboard's paper as a texture. Returns null where there is no DOM.
 * @param {{heading:string, rules:string[], footer:string}} lines
 * @returns {THREE.CanvasTexture|null}
 */
export function noticeboardTexture(lines) {
  const { canvas, ctx } = makeCanvas(BOARD_PAPER.width, BOARD_PAPER.height) ?? { canvas: null, ctx: null };
  if (!canvas) return null;
  drawNoticeboard(ctx, canvas.width, canvas.height, lines);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
