import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, DEFAULTS } from '../src/state.ts';

const KEY = 'merlin1d.settings.v2';

function withStorage(saved: unknown, fn: () => void) {
  const g = globalThis as Record<string, unknown>;
  const prev = g.localStorage;
  const mem = new Map<string, string>([[KEY, typeof saved === 'string' ? saved : JSON.stringify(saved)]]);
  g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  try {
    fn();
  } finally {
    g.localStorage = prev;
  }
}

test('valid saved settings are restored', () => {
  withStorage({ mode: 'solid', sensitivity: 1.5, volume: 0.2, invertZoom: true }, () => {
    const s = createStore();
    assert.equal(s.get('mode'), 'solid');
    assert.equal(s.get('sensitivity'), 1.5);
    assert.equal(s.get('volume'), 0.2);
    assert.equal(s.get('invertZoom'), true);
  });
});

test('out-of-range or wrongly typed saved settings fall back to defaults', () => {
  withStorage({ mode: 'neon', sensitivity: 50, volume: -3, bloom: 'yes', quality: 'ultra' }, () => {
    const s = createStore();
    assert.equal(s.get('mode'), DEFAULTS.mode);
    assert.equal(s.get('sensitivity'), DEFAULTS.sensitivity);
    assert.equal(s.get('volume'), DEFAULTS.volume);
    assert.equal(s.get('bloom'), DEFAULTS.bloom);
    assert.equal(s.get('quality'), DEFAULTS.quality);
  });
});

test('corrupt or non-object storage does not break boot', () => {
  for (const raw of ['{not json', 'null', '42', '[]']) {
    withStorage(raw, () => assert.deepEqual(createStore().data, DEFAULTS));
  }
});

test('non-persisted keys are never restored from storage', () => {
  withStorage({ explode: 1, anaglyph: true, uiHidden: true }, () => {
    const s = createStore();
    assert.equal(s.get('explode'), DEFAULTS.explode);
    assert.equal(s.get('anaglyph'), DEFAULTS.anaglyph);
    assert.equal(s.get('uiHidden'), DEFAULTS.uiHidden);
  });
});

test('set notifies listeners only on change and toggle flips booleans', () => {
  withStorage({}, () => {
    const s = createStore();
    const seen: number[] = [];
    s.on('explode', (v) => seen.push(v), true);
    s.set('explode', 0);
    s.set('explode', 0.5);
    assert.deepEqual(seen, [0, 0.5]);
    assert.equal(s.toggle('anaglyph'), true);
    assert.equal(s.get('anaglyph'), true);
  });
});

test('pagehide saves pending settings once before the debounce expires', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const g = globalThis as Record<string, unknown>;
  const prev = g.window;
  const win = new EventTarget();
  g.window = Object.assign(win, { setTimeout });
  try {
    withStorage({}, () => {
      const writes = t.mock.method(localStorage, 'setItem');
      const store = createStore();
      store.set('mode', 'both');
      store.set('sensitivity', 1.5);
      assert.equal(writes.mock.callCount(), 0);
      win.dispatchEvent(new Event('pagehide'));
      assert.equal(writes.mock.callCount(), 1);
      assert.equal(createStore().get('mode'), 'both');
      assert.equal(createStore().get('sensitivity'), 1.5);
      t.mock.timers.tick(300);
      win.dispatchEvent(new Event('pagehide'));
      assert.equal(writes.mock.callCount(), 1);
      store.set('mode', 'wire');
      t.mock.timers.tick(250);
      assert.equal(writes.mock.callCount(), 2);
    });
  } finally {
    g.window = prev;
  }
});
