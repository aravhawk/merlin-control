// Prepares the runtime assets MediaPipe needs so the app works fully offline:
//   - copies the WASM runtime from node_modules into public/wasm
//   - downloads the HandLandmarker model into public/models (if missing or corrupt)
// If the download fails the app falls back to Google's CDN at runtime.
import { hash, randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wasmSrc = resolve(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const wasmDst = resolve(root, 'public/wasm');
const modelDst = resolve(root, 'public/models/hand_landmarker.task');
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const MODEL_SHA256 = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1';

if (existsSync(wasmSrc)) {
  mkdirSync(wasmDst, { recursive: true });
  cpSync(wasmSrc, wasmDst, { recursive: true });
  console.log('[assets] MediaPipe WASM runtime ready');
} else {
  console.warn('[assets] @mediapipe/tasks-vision not installed yet — skipping WASM copy');
}

const cached = existsSync(modelDst);
if (cached && hash('sha256', readFileSync(modelDst)) === MODEL_SHA256) {
  console.log('[assets] hand_landmarker.task present');
} else {
  // Keep invalid bytes out of Vite's public directory even if the retry fails.
  if (cached) rmSync(modelDst, { force: true });
  const temp = `${modelDst}.${randomUUID()}.tmp`;
  try {
    mkdirSync(dirname(modelDst), { recursive: true });
    const res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const model = Buffer.from(await res.arrayBuffer());
    if (hash('sha256', model) !== MODEL_SHA256) throw new Error('hand model checksum mismatch');
    writeFileSync(temp, model);
    renameSync(temp, modelDst);
    console.log('[assets] Downloaded hand_landmarker.task');
  } catch (err) {
    console.warn(`[assets] Could not download hand model (${err instanceof Error ? err.message : err}). The app will fall back to the CDN at runtime.`);
  } finally {
    rmSync(temp, { force: true });
  }
}
