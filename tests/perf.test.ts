import test from 'node:test';
import assert from 'node:assert/strict';
import { PerfGovernor, type QualityLevel } from '../src/perf.ts';

test('auto quality requires consecutive fast windows before upgrading', () => {
  const changes: QualityLevel[] = [];
  const governor = new PerfGovernor((level) => changes.push(level));
  let now = performance.now();
  function frames(count: number, ms: number) {
    for (let i = 0; i < count; i++) governor.tick(ms, (now += ms));
  }

  frames(180, 33); // drop to medium
  frames(1260, 17); // clear the 20 s recovery delay
  for (const ms of [10, 30, 10, 30, 10]) frames(90, ms);
  assert.deepEqual(changes, ['medium']);

  frames(180, 10);
  assert.deepEqual(changes, ['medium', 'high']);
});
