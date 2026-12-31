/**
 * A small stand-in for the browser DOM, enough to drive the HUD layer
 * (Hud, PauseScreen, OptionsPanel) from node.
 *
 * The element ids and their initial classes are read out of the real
 * index.html, so the stub matches the markup the built game ships.
 */
import { readFileSync } from 'node:fs';

class El {
  constructor(id) {
    this.id = id;
    this._text = '';
    this.className = '';
    this.style = { setProperty: (name, value) => { this.style[name] = value; } };
    this.dataset = {};
    this.children = [];
    this.handlers = {};
    this.attrs = {};
    this.value = '';
    this.checked = false;
    this.min = '';
    this.max = '';
    this.step = '';
    const classes = new Set();
    this.classList = {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      list: () => [...classes],
    };
  }

  /** Like the real DOM: setting textContent drops whatever children were there. */
  get textContent() {
    return this._text;
  }

  set textContent(value) {
    this._text = String(value ?? '');
    this.children = [];
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }

  focus() {
    this.focused = true;
  }

  addEventListener(type, fn) {
    (this.handlers[type] ??= []).push(fn);
  }

  fire(type, event = {}) {
    const e = {
      type,
      defaultPrevented: false,
      stopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      stopImmediatePropagation() { this.stopped = true; },
      ...event,
    };
    for (const fn of this.handlers[type] ?? []) fn(e);
    return e;
  }
}

/** Build the stub from index.html. */
export function makeDom(htmlPath = new URL('../../index.html', import.meta.url)) {
  const html = readFileSync(htmlPath, 'utf8');

  const initialClasses = new Map();
  for (const m of html.matchAll(/<[^>]*id="([^"]+)"[^>]*>/g)) {
    const cls = /class="([^"]*)"/.exec(m[0]);
    initialClasses.set(m[1], cls ? cls[1].split(/\s+/).filter(Boolean) : []);
  }

  const els = new Map();
  const byId = (id) => {
    if (!els.has(id)) {
      const el = new El(id);
      for (const c of initialClasses.get(id) ?? []) el.classList.add(c);
      els.set(id, el);
    }
    return els.get(id);
  };

  const winHandlers = {};
  const document = {
    getElementById: byId,
    querySelector: (sel) => byId(`selector:${sel}`),
    createElement: (tag) => new El(tag),
    documentElement: new El('html'),
    body: new El('body'),
    addEventListener: () => {},
  };
  const window = {
    addEventListener: (type, fn) => { (winHandlers[type] ??= []).push(fn); },
    removeEventListener: () => {},
    location: { reload() {} },
  };
  const fireWindow = (type, event = {}) => {
    const e = {
      type,
      defaultPrevented: false,
      stopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      stopImmediatePropagation() { this.stopped = true; },
      ...event,
    };
    for (const fn of winHandlers[type] ?? []) fn(e);
    return e;
  };

  return { byId, document, window, fireWindow, El, html, ids: [...initialClasses.keys()] };
}

/** Install the stub as globalThis.document / .window. */
export function install(dom) {
  globalThis.document = dom.document;
  globalThis.window = dom.window;
  globalThis.location = dom.window.location;
}

export function uninstall() {
  delete globalThis.document;
  delete globalThis.window;
  delete globalThis.location;
}
