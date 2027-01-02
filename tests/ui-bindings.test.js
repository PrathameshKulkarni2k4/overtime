/**
 * Q2: the binding table and the store behind it.
 *
 * One table maps an action id to a key code; the defaults for the three actions
 * that already had a key in src/config.js are read from CONFIG, so nothing is
 * duplicated; the map is saved under its own localStorage key, read at boot,
 * reset by one call, and a key another action holds is swapped, not refused.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { CONFIG } from '../src/config.js';
import { STRINGS } from '../src/ui/strings.js';
import {
  BINDINGS_STORAGE_KEY,
  BINDING_SPEC,
  BINDING_ACTIONS,
  ALSO_CODES,
  KEY_WORDS,
  createBindings,
  defaultBindings,
  applyBindings,
  isBindableCode,
  keyLabel,
} from '../src/ui/Bindings.js';

/** What CONFIG held before any test in this file touched it. */
const CONFIG_KEYS = {
  interact: CONFIG.interact.key,
  hiding: CONFIG.hiding.key,
  torch: CONFIG.torch.key,
};

afterEach(() => {
  CONFIG.interact.key = CONFIG_KEYS.interact;
  CONFIG.hiding.key = CONFIG_KEYS.hiding;
  CONFIG.torch.key = CONFIG_KEYS.torch;
});

/** A localStorage stand-in that remembers what was written. */
function makeStorage(seed = {}) {
  const data = { ...seed };
  return {
    data,
    getItem: (key) => (Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
  };
}

/* ------------------------------------------------------------------- table */

describe('the binding table: one place, ten actions', () => {
  it('maps the ten actions the brief names, in the panel\'s order', () => {
    expect(BINDING_ACTIONS).toEqual([
      'forward',
      'back',
      'left',
      'right',
      'sprint',
      'crouch',
      'interact',
      'torch',
      'email',
      'pause',
    ]);
  });

  it('takes the three CONFIG keys as its defaults, so the code lives in one place', () => {
    expect(BINDING_SPEC.interact.default).toBe(CONFIG_KEYS.interact);
    expect(BINDING_SPEC.torch.default).toBe(CONFIG_KEYS.torch);
    expect(BINDING_SPEC.crouch.default).toBe('KeyC');
    expect(BINDING_SPEC.interact.default).toBe('KeyE');
    expect(BINDING_SPEC.torch.default).toBe('KeyF');
    expect(BINDING_SPEC.email.default).toBe('Tab');
    expect(BINDING_SPEC.pause.default).toBe('Escape');
  });

  it('puts the ten defaults on ten different keys', () => {
    const defaults = Object.values(defaultBindings());
    expect(defaults).toHaveLength(10);
    expect(new Set(defaults).size).toBe(10);
  });

  it('gives every action a name in the string table', () => {
    for (const action of BINDING_ACTIONS) {
      const labelKey = BINDING_SPEC[action].labelKey;
      expect(labelKey, action).toMatch(/^bind\.action\./);
      expect(STRINGS[labelKey], labelKey).toBeTruthy();
    }
  });

  it('names every special key from the string table', () => {
    for (const [code, key] of Object.entries(KEY_WORDS)) {
      expect(STRINGS[key], `${code} -> ${key}`).toBeTruthy();
    }
    expect(STRINGS[KEY_WORDS.ShiftLeft]).toBe(STRINGS[KEY_WORDS.ShiftRight]);
    expect(STRINGS[KEY_WORDS.Escape]).toBe('Esc');
  });

  it('defaultBindings() is a fresh copy every time', () => {
    const a = defaultBindings();
    a.forward = 'KeyI';
    expect(defaultBindings().forward).toBe('KeyW');
    expect(Object.keys(a)).toEqual(BINDING_ACTIONS);
  });

  it('only ShiftRight and ControlLeft are the extra codes of one key', () => {
    expect(ALSO_CODES).toEqual({ sprint: ['ShiftRight'], crouch: ['ControlLeft'] });
  });
});

/* ------------------------------------------------------------------- codes */

describe('a key code is checked before it is ever stored', () => {
  it('accepts the codes a keyboard really sends', () => {
    for (const code of ['KeyW', 'Digit1', 'ShiftLeft', 'Escape', 'Tab', 'Space', 'Semicolon', 'IntlBackslash', 'ArrowUp', 'Numpad5', 'F5']) {
      expect(isBindableCode(code), code).toBe(true);
    }
  });

  it('refuses a press the browser could not name, and anything that is not a code', () => {
    for (const bad of ['', '   ', 'Unidentified', 'Dead', 'Process', 'a b', 'Key W', null, undefined, 42, {}, 'x'.repeat(40)]) {
      expect(isBindableCode(bad), String(bad)).toBe(false);
    }
  });

  it('reads a code out as a player would say it', () => {
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('Digit3')).toBe('3');
    expect(keyLabel('ShiftLeft')).toBe('Shift');
    expect(keyLabel('ShiftRight')).toBe('Shift');
    expect(keyLabel('ControlLeft')).toBe('Ctrl');
    expect(keyLabel('Escape')).toBe('Esc');
    expect(keyLabel('Space')).toBe('Space');
    expect(keyLabel('Tab')).toBe('Tab');
    expect(keyLabel('ArrowUp')).toBe('Up arrow');
    expect(keyLabel('Numpad5')).toBe('5');
    expect(keyLabel('F5')).toBe('F5');
    expect(keyLabel('IntlBackslash')).toBe('IntlBackslash');
    expect(keyLabel('')).toBe('');
  });
});

/* ------------------------------------------------------------------- store */

describe('the store: defaults, changes, and the one key it saves under', () => {
  it('starts on the defaults and reads back with get()', () => {
    const b = createBindings({ storage: null, apply: null });
    expect(b.get('forward')).toBe('KeyW');
    expect(b.get('pause')).toBe('Escape');
    expect(b.all()).toEqual(defaultBindings());
    expect(b.isDefault('torch')).toBe(true);
  });

  it('binds one action, saves the map under its own key and loads it back', () => {
    const storage = makeStorage();
    const b = createBindings({ storage, apply: null });
    const result = b.set('torch', 'KeyG');
    expect(result).toMatchObject({ ok: true, action: 'torch', code: 'KeyG', old: 'KeyF', swapped: null });
    expect(b.get('torch')).toBe('KeyG');
    expect(b.isDefault('torch')).toBe(false);

    const saved = JSON.parse(storage.data[BINDINGS_STORAGE_KEY]);
    expect(saved.torch).toBe('KeyG');
    expect(saved.forward).toBe('KeyW');

    // a new store reads it back at boot
    const again = createBindings({ storage, apply: null });
    expect(again.get('torch')).toBe('KeyG');
  });

  it('refuses an unusable code and an action that is not in the table', () => {
    const storage = makeStorage();
    const b = createBindings({ storage, apply: null });
    expect(b.set('forward', 'Unidentified')).toMatchObject({ ok: false, reason: 'unusable' });
    expect(b.set('forward', '')).toMatchObject({ ok: false, reason: 'unusable' });
    expect(b.set('forward', null)).toMatchObject({ ok: false, reason: 'unusable' });
    expect(b.set('jump', 'KeyJ')).toMatchObject({ ok: false, reason: 'unknown-action' });
    expect(b.all()).toEqual(defaultBindings());
    expect(storage.data[BINDINGS_STORAGE_KEY]).toBeUndefined();
  });

  it('reports a binding that did not move as unchanged, and tells no listener', () => {
    const b = createBindings({ storage: null, apply: null });
    const seen = [];
    b.subscribe((action, code) => seen.push([action, code]));
    expect(b.set('forward', 'KeyW')).toMatchObject({ ok: true, unchanged: true });
    expect(seen).toEqual([]);
  });

  it('tells subscribers, and stops when they unsubscribe', () => {
    const b = createBindings({ storage: null, apply: null });
    const seen = [];
    const off = b.subscribe((action, code, detail) => seen.push({ action, code, detail }));
    expect(b.listenerCount).toBe(1);
    b.set('forward', 'KeyI');
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ action: 'forward', code: 'KeyI' });
    expect(seen[0].detail).toMatchObject({ old: 'KeyW', swapped: null });
    off();
    expect(b.listenerCount).toBe(0);
    b.set('forward', 'KeyJ');
    expect(seen).toHaveLength(1);
  });

  it('works with no storage at all', () => {
    const b = createBindings({ storage: null, apply: null });
    expect(b.set('torch', 'KeyG').ok).toBe(true);
    expect(b.get('torch')).toBe('KeyG');
    expect(b.save()).toBe(false);
  });
});

/* --------------------------------------------------------------- conflicts */

describe('a key another action holds is SWAPPED, never refused', () => {
  it('gives the other action the key this one just gave up', () => {
    const storage = makeStorage();
    const b = createBindings({ storage, apply: null });
    const result = b.set('forward', 'KeyD'); // D is strafe right
    expect(result).toMatchObject({ ok: true, action: 'forward', code: 'KeyD', swapped: 'right', old: 'KeyW' });
    expect(b.get('forward')).toBe('KeyD');
    expect(b.get('right')).toBe('KeyW');
    // nothing was left on one key by the swap
    expect(b.actionFor('KeyD')).toBe('forward');
    expect(b.actionFor('KeyW')).toBe('right');
    expect(new Set(Object.values(b.all())).size).toBe(10);
  });

  it('saves the swap as well as the binding', () => {
    const storage = makeStorage();
    const b = createBindings({ storage, apply: null });
    b.set('forward', 'KeyD');
    const saved = JSON.parse(storage.data[BINDINGS_STORAGE_KEY]);
    expect(saved.forward).toBe('KeyD');
    expect(saved.right).toBe('KeyW');
    const again = createBindings({ storage, apply: null });
    expect(again.get('forward')).toBe('KeyD');
    expect(again.get('right')).toBe('KeyW');
  });

  it('tells a listener about both actions the swap moved', () => {
    const b = createBindings({ storage: null, apply: null });
    const seen = [];
    b.subscribe((action, code, detail) => seen.push({ action, code, swapped: detail.swapped }));
    b.set('forward', 'KeyD');
    expect(seen).toEqual([
      { action: 'forward', code: 'KeyD', swapped: 'right' },
      { action: 'right', code: 'KeyW', swapped: 'forward' },
    ]);
  });

  it('does not touch any other action', () => {
    const b = createBindings({ storage: null, apply: null });
    b.set('torch', 'KeyE'); // E is interact
    expect(b.get('torch')).toBe('KeyE');
    expect(b.get('interact')).toBe('KeyF');
    expect(b.get('email')).toBe('Tab');
    expect(b.get('pause')).toBe('Escape');
    expect(b.get('crouch')).toBe('KeyC');
  });
});

/* ------------------------------------------------------------------- reset */

describe('reset puts every action back and saves that', () => {
  it('returns the whole map to the defaults', () => {
    const storage = makeStorage();
    const b = createBindings({ storage, apply: null });
    b.set('forward', 'KeyI');
    b.set('torch', 'KeyG');
    b.set('pause', 'KeyP');
    const seen = [];
    b.subscribe((action, code) => seen.push(action));
    const after = b.reset();
    expect(after).toEqual(defaultBindings());
    expect(seen.sort()).toEqual(['forward', 'pause', 'torch']);
    expect(JSON.parse(storage.data[BINDINGS_STORAGE_KEY])).toEqual(defaultBindings());
    expect(createBindings({ storage, apply: null }).all()).toEqual(defaultBindings());
  });

  it('is quiet when the map is already on the defaults', () => {
    const b = createBindings({ storage: null, apply: null });
    const seen = [];
    b.subscribe((action) => seen.push(action));
    expect(b.reset()).toEqual(defaultBindings());
    expect(seen).toEqual([]);
  });
});

/* ----------------------------------------------------------------- storage */

describe('corrupt or missing storage falls back to the defaults', () => {
  const cases = {
    'not JSON at all': '{oops',
    'a JSON array': '[1,2,3]',
    'a JSON string': '"KeyG"',
    'a number': '7',
    'null': 'null',
    'a value that is not a code': JSON.stringify({ forward: 42, torch: 'Unidentified', pause: 'a b' }),
    'an empty object': '{}',
    'keys nobody knows': JSON.stringify({ jump: 'KeyJ', hop: 'KeyH' }),
  };

  for (const [name, raw] of Object.entries(cases)) {
    it(`reads the defaults from ${name}`, () => {
      const storage = makeStorage({ [BINDINGS_STORAGE_KEY]: raw });
      const b = createBindings({ storage, apply: null });
      expect(b.all()).toEqual(defaultBindings());
    });
  }

  it('keeps the good actions and drops only the bad ones', () => {
    const storage = makeStorage({
      [BINDINGS_STORAGE_KEY]: JSON.stringify({ forward: 'KeyI', torch: 'Unidentified', pause: 42 }),
    });
    const b = createBindings({ storage, apply: null });
    expect(b.get('forward')).toBe('KeyI');
    expect(b.get('torch')).toBe('KeyF');
    expect(b.get('pause')).toBe('Escape');
  });

  it('drops a saved map that puts two actions on one key', () => {
    const storage = makeStorage({
      [BINDINGS_STORAGE_KEY]: JSON.stringify({ forward: 'KeyI', back: 'KeyI' }),
    });
    const b = createBindings({ storage, apply: null });
    expect(b.get('forward')).toBe('KeyI');
    expect(b.get('back')).toBe('KeyS'); // the second one falls back to its own default
  });

  it('does nothing when storage throws', () => {
    const angry = {
      getItem() { throw new Error('blocked'); },
      setItem() { throw new Error('blocked'); },
    };
    const b = createBindings({ storage: angry, apply: null });
    expect(b.all()).toEqual(defaultBindings());
    expect(b.set('torch', 'KeyG').ok).toBe(true);
    expect(b.save()).toBe(false);
  });

  it('does nothing when there is no saved map', () => {
    const b = createBindings({ storage: makeStorage(), apply: null });
    expect(b.all()).toEqual(defaultBindings());
  });
});

/* ---------------------------------------------------------- the write-through */

describe('the game reads the bindings through CONFIG, so Game.js needs no edit', () => {
  it('writes interact, hiding and torch back into CONFIG on every change', () => {
    const b = createBindings({ storage: null });
    b.set('interact', 'KeyG');
    b.set('torch', 'KeyH');
    expect(CONFIG.interact.key).toBe('KeyG');
    expect(CONFIG.hiding.key).toBe('KeyG'); // hiding has always been the interact key
    expect(CONFIG.torch.key).toBe('KeyH');
  });

  it('applies the saved map at boot, before anything asks CONFIG for a key', () => {
    const storage = makeStorage({
      [BINDINGS_STORAGE_KEY]: JSON.stringify({ interact: 'KeyG', torch: 'KeyH' }),
    });
    createBindings({ storage });
    expect(CONFIG.interact.key).toBe('KeyG');
    expect(CONFIG.hiding.key).toBe('KeyG');
    expect(CONFIG.torch.key).toBe('KeyH');
  });

  it('reset puts CONFIG back as well', () => {
    const b = createBindings({ storage: null });
    b.set('interact', 'KeyG');
    b.set('torch', 'KeyH');
    b.reset();
    expect(CONFIG.interact.key).toBe(CONFIG_KEYS.interact);
    expect(CONFIG.hiding.key).toBe(CONFIG_KEYS.hiding);
    expect(CONFIG.torch.key).toBe(CONFIG_KEYS.torch);
  });

  it('leaves the rest of CONFIG alone', () => {
    const before = { ...CONFIG.interact };
    const b = createBindings({ storage: null });
    b.set('interact', 'KeyG');
    expect(CONFIG.interact.range).toBe(before.range);
    expect(CONFIG.interact.workNoise).toBe(before.workNoise);
    expect(CONFIG.torch.swapKey).toBe('KeyR');
  });

  it('applyBindings is a plain function over any store', () => {
    const map = { get: (action) => (action === 'interact' ? 'KeyG' : 'KeyH') };
    expect(applyBindings(map)).toBe(CONFIG);
    expect(CONFIG.interact.key).toBe('KeyG');
    expect(CONFIG.torch.key).toBe('KeyH');
  });
});

/* ------------------------------------------------------------------ aliases */

describe('the codes that count for a key: the bound one and the touch layer\'s', () => {
  it('answers for the bound code alone while nothing is rebound', () => {
    const b = createBindings({ storage: null, apply: null });
    expect(b.aliasesFor('KeyW')).toEqual(['KeyW']);
    expect(b.aliasesFor('KeyE')).toEqual(['KeyE']);
    expect(b.aliasesFor('Tab')).toEqual(['Tab']);
    expect(b.codesFor('interact')).toEqual(['interact'].map(() => 'KeyE'));
  });

  it('keeps the touch layer\'s code for the action after a rebind', () => {
    const b = createBindings({ storage: null, apply: null });
    b.set('interact', 'KeyG');
    expect(b.codesFor('interact')).toEqual(['KeyG', 'KeyE']);
    // the keyboard answers for the bound code only...
    expect(b.aliasesFor('KeyG')).toEqual(['KeyG']);
    // ...and the touch layer may still be holding the code it always latched
    expect(b.touchAliasesFor('KeyG').sort()).toEqual(['KeyE', 'KeyG']);
  });

  it('resolves a literal another module still names to the key bound now', () => {
    const b = createBindings({ storage: null, apply: null });
    b.set('email', 'KeyT');
    // Game.js asks Input.down('Tab') for the email log: that means the log's
    // key, and Tab itself is dead on the keyboard
    expect(b.aliasesFor('Tab')).toEqual(['KeyT']);
    expect(b.aliasesFor('KeyT')).toEqual(['KeyT']);
    // the touch layer's Tab latch still counts for the same action
    expect(b.touchAliasesFor('Tab').sort()).toEqual(['KeyT', 'Tab']);
  });

  it('a legacy code a player has bound to another action answers for that action', () => {
    const b = createBindings({ storage: null, apply: null });
    b.set('torch', 'Tab'); // Tab is the email log's old code; email swaps to KeyF
    expect(b.get('torch')).toBe('Tab');
    expect(b.get('email')).toBe('KeyF');
    expect(b.aliasesFor('Tab')).toEqual(['Tab']);
  });

  it('says which action a code belongs to', () => {
    const b = createBindings({ storage: null, apply: null });
    expect(b.actionFor('KeyW')).toBe('forward');
    expect(b.actionFor('KeyF')).toBe('torch');
    expect(b.actionFor('KeyZ')).toBeNull();
  });
});

/* ------------------------------------------------------------ the singleton */

describe('the store the game ships with', () => {
  it('is created once and has no listeners of its own', async () => {
    const { bindings } = await import('../src/ui/Bindings.js');
    expect(bindings.listenerCount).toBe(0);
    expect(Object.keys(bindings.all())).toEqual(BINDING_ACTIONS);
  });
});
