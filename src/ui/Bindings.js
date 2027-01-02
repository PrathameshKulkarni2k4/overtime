/**
 * The key bindings, in one place (Q2).
 *
 * BINDING_SPEC is the one table that maps an action id to the key code that
 * runs it: move forward/back/left/right, sprint, crouch, interact, torch, email
 * and pause - the ten the brief names. Nothing else in the build keeps its own
 * copy of a key:
 *
 *   - src/core/Input.js reads the bound codes for the movement axis, sprint,
 *     crouch and the email log, and the bound pause key is what
 *     src/ui/PauseScreen.js listens for;
 *   - the three keys that live in src/config.js today (CONFIG.interact.key,
 *     CONFIG.hiding.key, CONFIG.torch.key) are read from CONFIG as this table's
 *     defaults and written back into CONFIG on every change (applyBindings),
 *     which is what makes a rebind take effect on the next frame without a
 *     line of Game.js being touched - Game reads CONFIG.<x>.key live;
 *   - the touch layer (src/ui/TouchControls.js) is untouched: it keeps latching
 *     the codes it always did, and Input.down() still answers for them.
 *
 * Persistence: one JSON object under BINDINGS_STORAGE_KEY in localStorage, read
 * at boot. Where there is no localStorage (node tests, a private window that
 * refuses storage) the store still works and simply does not persist. A saved
 * map that is missing, is not JSON, or holds a value that is not a key code
 * falls back to the defaults, action by action.
 */
import { CONFIG } from '../config.js';
import { STRINGS } from './strings.js';

/** The localStorage key the binding map is saved under. */
export const BINDINGS_STORAGE_KEY = 'overtime.bindings.v1';

/**
 * One entry per bindable action, in the order the controls panel lists them.
 *
 *  default    the key code the action starts on. The three actions the game
 *             already kept a key for in src/config.js take it from there, so
 *             the number lives in one place only.
 *  labelKey   the string table key for the action's name
 *  legacy     the code another module still names literally for this action
 *             (Game.js reads Input.down('Tab') for the email log, and the touch
 *             layer latches KeyE, KeyF, KeyC and Tab). Input.down() answers for
 *             this code as well as for the bound one, so a rebind never breaks
 *             the touch layer or the email panel.
 */
export const BINDING_SPEC = {
  forward: { labelKey: 'bind.action.forward', default: 'KeyW' },
  back: { labelKey: 'bind.action.back', default: 'KeyS' },
  left: { labelKey: 'bind.action.left', default: 'KeyA' },
  right: { labelKey: 'bind.action.right', default: 'KeyD' },
  sprint: { labelKey: 'bind.action.sprint', default: 'ShiftLeft' },
  crouch: { labelKey: 'bind.action.crouch', default: 'KeyC', legacy: 'KeyC' },
  interact: {
    labelKey: 'bind.action.interact',
    default: CONFIG.interact.key,
    legacy: 'KeyE',
  },
  torch: { labelKey: 'bind.action.torch', default: CONFIG.torch.key, legacy: 'KeyF' },
  email: { labelKey: 'bind.action.email', default: 'Tab', legacy: 'Tab' },
  pause: { labelKey: 'bind.action.pause', default: 'Escape' },
};

/** The action ids, in the order the controls panel lists them. */
export const BINDING_ACTIONS = Object.keys(BINDING_SPEC);

/**
 * The codes the browser reports that a player reads as one key: the left and
 * right of a modifier. They count for the action while it sits on its default
 * code, which is exactly what the keyboard did before there were bindings.
 */
export const ALSO_CODES = {
  sprint: ['ShiftRight'],
  crouch: ['ControlLeft'],
};

/** The words for the codes a player does not read as a letter or a digit. */
export const KEY_WORDS = {
  ShiftLeft: 'key.shift',
  ShiftRight: 'key.shift',
  ControlLeft: 'key.ctrl',
  ControlRight: 'key.ctrl',
  AltLeft: 'key.alt',
  AltRight: 'key.alt',
  MetaLeft: 'key.meta',
  MetaRight: 'key.meta',
  Escape: 'key.esc',
  Space: 'key.space',
  Tab: 'key.tab',
  Enter: 'key.enter',
  Backspace: 'key.backspace',
  Delete: 'key.delete',
  CapsLock: 'key.capslock',
  ArrowUp: 'key.arrowup',
  ArrowDown: 'key.arrowdown',
  ArrowLeft: 'key.arrowleft',
  ArrowRight: 'key.arrowright',
};

/**
 * A fresh copy of every default, in action order.
 * @returns {Record<string, string>}
 */
export function defaultBindings() {
  const out = {};
  for (const action of BINDING_ACTIONS) out[action] = BINDING_SPEC[action].default;
  return out;
}

/**
 * True when a value can be a binding: a KeyboardEvent.code string and nothing
 * else. A press the browser could not name ('Unidentified', 'Dead') is refused
 * rather than stored, so a saved map can never hold a key that never fires.
 * @param {unknown} raw
 * @returns {boolean}
 */
export function isBindableCode(raw) {
  if (typeof raw !== 'string') return false;
  const code = raw.trim();
  if (!code || code.length > 24) return false;
  if (code === 'Unidentified' || code === 'Dead' || code === 'Process') return false;
  return /^[A-Za-z0-9_]+$/.test(code);
}

/**
 * How a key code reads out on screen: W, 1, Shift, Esc, Up arrow.
 * An unknown code is shown as it is, so a binding is never a blank.
 * @param {string} code
 * @returns {string}
 */
export function keyLabel(code) {
  if (typeof code !== 'string' || !code) return '';
  const word = KEY_WORDS[code];
  if (word) return STRINGS[word] ?? code;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return code.slice(6);
  return code;
}

/** localStorage where there is one, and null where there is not. */
function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' && localStorage ? localStorage : null;
  } catch {
    return null; // a window that refuses storage must not break the pause card
  }
}

/**
 * Write the bindings the rest of the game reads back into CONFIG.
 *
 * Game.js asks CONFIG.interact.key, CONFIG.hiding.key and CONFIG.torch.key on
 * every frame, so this one write is all it takes for a rebind to reach the
 * game - Game.js is not ours to edit and needs no line changed. Hiding has
 * always been the interact key (both were 'KeyE'), so the interact binding is
 * written to both: a player who moves interact to G would not expect E to keep
 * putting them under a desk.
 *
 * @param {{get: Function}} map a bindings store
 * @returns {typeof CONFIG}
 */
export function applyBindings(map) {
  const interact = map.get('interact');
  const torch = map.get('torch');
  if (CONFIG.interact && isBindableCode(interact)) CONFIG.interact.key = interact;
  if (CONFIG.hiding && isBindableCode(interact)) CONFIG.hiding.key = interact;
  if (CONFIG.torch && isBindableCode(torch)) CONFIG.torch.key = torch;
  return CONFIG;
}

/**
 * Build a bindings store.
 *
 * @param {{storage?: object|null, apply?: Function|null}} [options]
 *        storage: where the map persists; defaults to localStorage when the
 *        page has one, and to no persistence at all when it does not.
 *        apply: the write-through run at boot and after every change; the
 *        game's own applyBindings() unless a test passes something else.
 */
export function createBindings({ storage, apply = applyBindings } = {}) {
  const store = storage !== undefined ? storage : defaultStorage();
  const values = defaultBindings();
  const listeners = new Set();

  const writeThrough = () => {
    if (typeof apply !== 'function') return;
    try {
      apply(api);
    } catch {
      // A write-through that fails must not take the pause card with it.
    }
  };

  const persist = () => {
    if (!store || typeof store.setItem !== 'function') return false;
    try {
      store.setItem(BINDINGS_STORAGE_KEY, JSON.stringify(values));
      return true;
    } catch {
      return false; // a full or blocked storage must never break the panel
    }
  };

  const notify = (action, code, detail) => {
    for (const listener of [...listeners]) {
      try {
        listener(action, code, detail);
      } catch {
        // One broken listener must not stop the others.
      }
    }
  };

  // Read what was saved last time, action by action. Anything unusable - not
  // JSON, not an object, not a key code, or a code a previous action already
  // took - falls back to that action's default.
  if (store && typeof store.getItem === 'function') {
    try {
      const raw = store.getItem(BINDINGS_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && typeof saved === 'object') {
          const taken = new Set();
          for (const action of BINDING_ACTIONS) {
            const candidate =
              Object.prototype.hasOwnProperty.call(saved, action) &&
              isBindableCode(saved[action])
                ? String(saved[action]).trim()
                : null;
            if (candidate && !taken.has(candidate)) {
              values[action] = candidate;
              taken.add(candidate);
            } else {
              taken.add(values[action]);
            }
          }
        }
      }
    } catch {
      // Corrupt saved bindings: keep the defaults and carry on.
    }
  }

  const api = {
    /** @param {string} action @returns {string} the key code bound to it */
    get(action) {
      return values[action];
    },

    /** A copy of the whole map. */
    all() {
      return { ...values };
    },

    /** True while the action still sits on the code it shipped with. */
    isDefault(action) {
      const spec = BINDING_SPEC[action];
      return Boolean(spec) && values[action] === spec.default;
    },

    /** The action's key as it reads on screen: W, Shift, Esc. */
    label(action) {
      return keyLabel(values[action]);
    },

    /** The action a key code is bound to, or null when nothing holds it. */
    actionFor(code) {
      for (const action of BINDING_ACTIONS) if (values[action] === code) return action;
      return null;
    },

    /** The codes that count as this key: the bound one and the one the touch
     *  layer latches for the same action, when the action has one. */
    codesFor(action) {
      const code = values[action];
      if (!code) return [];
      const legacy = BINDING_SPEC[action].legacy;
      return legacy && legacy !== code ? [code, legacy] : [code];
    },

    /**
     * The keyboard codes that mean "this input is down" for the code asked
     * about. A code the player has bound answers for itself; a legacy code
     * another module still names literally (Input.down('Tab') in Game.js)
     * answers for the code its action is bound to now, so rebinding the email
     * log moves the panel with it and leaves the old key dead.
     * @param {string} code
     * @returns {string[]}
     */
    aliasesFor(code) {
      if (api.actionFor(code)) return [code];
      const out = [];
      for (const action of BINDING_ACTIONS) {
        if (BINDING_SPEC[action].legacy === code && !out.includes(values[action])) {
          out.push(values[action]);
        }
      }
      return out.length > 0 ? out : [code];
    },

    /**
     * The codes the touch layer may be holding for the same input. The touch
     * layer is not bindable and still latches the codes it always did, so a
     * rebind must not orphan the button that latches the old one.
     * @param {string} code
     * @returns {string[]}
     */
    touchAliasesFor(code) {
      const out = new Set([code]);
      const owner = api.actionFor(code);
      if (owner) {
        const legacy = BINDING_SPEC[owner].legacy;
        if (legacy) out.add(legacy);
        return [...out];
      }
      for (const action of BINDING_ACTIONS) {
        if (BINDING_SPEC[action].legacy === code) out.add(values[action]);
      }
      return [...out];
    },

    /**
     * Bind one action to one key code.
     *
     * Conflict rule: SWAP. A key already bound to another action is taken, and
     * that action is given the key this one just gave up, so two actions never
     * end up on one key because of a rebind and no press is ever silently
     * dropped. (If the old key was already shared - only possible after an
     * earlier swap - the other action inherits that shared key; the reset
     * button puts it right.)
     *
     * @param {string} action
     * @param {unknown} raw a KeyboardEvent.code
     * @returns {{ok: boolean, action: string, code?: string, old?: string,
     *            swapped?: string|null, unchanged?: boolean, reason?: string}}
     */
    set(action, raw) {
      if (!Object.prototype.hasOwnProperty.call(BINDING_SPEC, action)) {
        return { ok: false, action: String(action), reason: 'unknown-action' };
      }
      const code = typeof raw === 'string' ? raw.trim() : '';
      if (!isBindableCode(code)) return { ok: false, action, reason: 'unusable' };

      const old = values[action];
      if (old === code) return { ok: true, action, code, old, swapped: null, unchanged: true };

      const other = BINDING_ACTIONS.find((a) => a !== action && values[a] === code) ?? null;
      values[action] = code;
      if (other) values[other] = old;

      persist();
      writeThrough();
      notify(action, code, { old, swapped: other });
      if (other) notify(other, old, { old: code, swapped: action });
      return { ok: true, action, code, old, swapped: other };
    },

    /** Put every action back on its default and save that. */
    reset() {
      for (const action of BINDING_ACTIONS) {
        const value = BINDING_SPEC[action].default;
        if (values[action] !== value) {
          values[action] = value;
          notify(action, value, { old: undefined, swapped: null });
        }
      }
      persist();
      writeThrough();
      return api.all();
    },

    /**
     * Be told when a binding changes: listener(action, code, {old, swapped}).
     * @returns {Function} unsubscribe
     */
    subscribe(listener) {
      if (typeof listener !== 'function') return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** The number of listeners, so a test can prove unsubscribe works. */
    get listenerCount() {
      return listeners.size;
    },

    /** Save the map as it stands (the store does this itself; here for tests). */
    save() {
      return persist();
    },
  };

  writeThrough();
  return api;
}

/** The one bindings store the game uses, read at boot. */
export const bindings = createBindings();

export default bindings;
