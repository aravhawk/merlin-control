import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

test('asset setup retries a corrupt cached model and never publishes a bad HTTP 200 replacement', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'merlin-assets-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const script = join(root, 'scripts/fetch-assets.ts');
  const model = join(root, 'public/models/hand_landmarker.task');
  mkdirSync(join(root, 'scripts'));
  mkdirSync(join(root, 'public/models'), { recursive: true });
  copyFileSync(new URL('../scripts/fetch-assets.ts', import.meta.url), script);
  writeFileSync(model, Buffer.alloc(2_000_000));
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('upstream error'));

  await import(pathToFileURL(script).href);

  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(existsSync(model), false);
});
