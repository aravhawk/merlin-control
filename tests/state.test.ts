import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, DEFAULTS } from '../src/state.ts';

function withStorage(saved: unknown, fn: () => void): void {
  const g = globalThis as Record<string, unknown>;
  const prev = g.localStorage;
  g.localStorage = { getItem: () => JSON.stringify(saved), setItem: () => {} };
  try { fn(); } finally { g.localStorage = prev; }
}

test('saved numeric settings outside the slider range fall back to defaults', () => {
  withStorage({ volume: 50, sensitivity: -3 }, () => {
    const s = createStore();
    assert.equal(s.get('volume'), DEFAULTS.volume);
    assert.equal(s.get('sensitivity'), DEFAULTS.sensitivity);
  });
});

test('valid saved settings are kept; bad enums are dropped', () => {
  withStorage({ volume: 0.25, sensitivity: 1.5, mode: 'solid', quality: 'ultra' }, () => {
    const s = createStore();
    assert.equal(s.get('volume'), 0.25);
    assert.equal(s.get('sensitivity'), 1.5);
    assert.equal(s.get('mode'), 'solid');
    assert.equal(s.get('quality'), DEFAULTS.quality);
  });
});
