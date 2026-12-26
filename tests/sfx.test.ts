import test from 'node:test';
import assert from 'node:assert/strict';
import { Sfx } from '../src/audio/sfx.ts';

class FakeParam {
  value = 0;
  setTargetAtTime() {}
  setValueAtTime() {}
  exponentialRampToValueAtTime() {}
}
class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  Q = new FakeParam();
  type = '';
  buffer: unknown = null;
  loop = false;
  connect<T>(n: T): T {
    return n;
  }
  start() {}
  stop() {}
}
class FakeCtx {
  static last: FakeCtx | null = null;
  state: 'running' | 'suspended' = 'running'; // created inside a user gesture
  sampleRate = 8000;
  currentTime = 0;
  destination = new FakeNode();
  constructor() {
    FakeCtx.last = this;
  }
  createGain = () => new FakeNode();
  createBiquadFilter = () => new FakeNode();
  createBufferSource = () => new FakeNode();
  createOscillator = () => new FakeNode();
  createBuffer = (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) });
  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
}

function withWindow(fn: (fire: (e: string) => void) => void) {
  const g = globalThis as Record<string, unknown>;
  const prev = g.window;
  const listeners = new Map<string, Set<() => void>>();
  g.window = {
    AudioContext: FakeCtx,
    addEventListener: (e: string, f: () => void) => (listeners.get(e) ?? listeners.set(e, new Set()).get(e)!).add(f),
    removeEventListener: (e: string, f: () => void) => listeners.get(e)?.delete(f),
  };
  FakeCtx.last = null;
  try {
    fn((e) => [...(listeners.get(e) ?? [])].forEach((f) => f()));
  } finally {
    g.window = prev;
  }
}

test('a touch unlocks audio on release when pointerdown has no user activation', () => {
  withWindow((fire) => {
    const userActivation = { hasBeenActive: false };
    Object.assign(window, { navigator: { userActivation } });
    new Sfx();
    fire('pointerdown');
    fire('touchstart');
    assert.equal(FakeCtx.last?.state, undefined);
    userActivation.hasBeenActive = true;
    fire('pointerup');
    assert.equal(FakeCtx.last?.state, 'running');
  });
});

test('first gesture while muted leaves the audio context suspended', () => {
  withWindow((fire) => {
    const sfx = new Sfx();
    sfx.setMuted(true);
    fire('pointerdown');
    assert.equal(FakeCtx.last?.state, 'suspended');
  });
});

test('a sound requested while muted does not leave a running context', () => {
  withWindow(() => {
    const sfx = new Sfx();
    sfx.setMuted(true);
    sfx.play('catch');
    assert.equal(FakeCtx.last?.state, 'suspended');
  });
});

test('first gesture while unmuted runs the context and unmuting resumes a parked one', () => {
  withWindow((fire) => {
    const sfx = new Sfx();
    fire('keydown');
    assert.equal(FakeCtx.last?.state, 'running');
    sfx.muted = true;
    void FakeCtx.last?.suspend();
    sfx.setMuted(false);
    assert.equal(FakeCtx.last?.state, 'running');
  });
});
