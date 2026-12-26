import assert from 'node:assert/strict';
import { after, test, type TestContext } from 'node:test';
import { HandLandmarker, type HandLandmarkerOptions } from '@mediapipe/tasks-vision';
import { createServer } from 'vite';

// Use the app's BASE_URL and pinned MediaPipe version without opening a listening socket.
const vite = await createServer({
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { HandTracker } = await vite.ssrLoadModule('/src/tracking/handTracker.ts') as typeof import('../src/tracking/handTracker.ts');

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function camera(t: TestContext) {
  const stop = t.mock.fn();
  const track = Object.assign(new EventTarget(), { stop });
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  return { stream, track, stop };
}

function setup(t: TestContext, getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>) {
  const video = { srcObject: null, play: async () => {} } as HTMLVideoElement;
  const onEnded = t.mock.fn();
  const tracker = new HandTracker(video, onEnded);
  const previous = ['window', 'navigator'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: { isSecureContext: true } },
    navigator: { configurable: true, value: { mediaDevices: { getUserMedia } } },
  });
  t.after(() => {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  t.mock.method(tracker, 'loadModel', async () => {});
  return { tracker, video, onEnded };
}

test('a 15 fps webcam can start hand tracking', async (t) => {
  const { stream } = camera(t);
  const { tracker } = setup(t, async ({ video }) => {
    const rate = (video as MediaTrackConstraints).frameRate;
    if (typeof rate === 'object' && (rate.min ?? 0) > 15) throw new DOMException('frameRate', 'OverconstrainedError');
    return stream;
  });
  await tracker.start();
  assert.equal(tracker.active, true);
  tracker.stop();
});

test('camera loss detaches the stream and notifies once, allowing immediate restart', async (t) => {
  const first = camera(t);
  const retry = camera(t);
  const streams = [first.stream, retry.stream];
  const { tracker, video, onEnded } = setup(t, async () => streams.shift()!);
  await tracker.start();
  first.track.dispatchEvent(new Event('ended'));
  assert.equal(tracker.active, false);
  assert.equal(video.srcObject, null);
  assert.equal(onEnded.mock.callCount(), 1);
  await tracker.start();
  assert.equal(video.srcObject, retry.stream);
  tracker.stop();
  assert.equal(onEnded.mock.callCount(), 1);
});

test('camera loss during playback startup cannot activate a dead stream', async (t) => {
  const { stream, track } = camera(t);
  const { tracker, video, onEnded } = setup(t, async () => stream);
  video.play = async () => { track.dispatchEvent(new Event('ended')); };
  await assert.rejects(tracker.start(), { name: 'AbortError' });
  assert.equal(tracker.active, false);
  assert.equal(video.srcObject, null);
  assert.equal(onEnded.mock.callCount(), 0);
});

test('a rejected play releases the camera and allows a fresh start', async (t) => {
  const first = camera(t);
  const retry = camera(t);
  const streams = [first.stream, retry.stream];
  const { tracker, video } = setup(t, async () => streams.shift()!);
  t.mock.method(video, 'play', async () => { throw new Error('play failed'); }, { times: 1 });
  await assert.rejects(tracker.start(), /play failed/);
  assert.equal(first.stop.mock.callCount(), 1);
  assert.equal(video.srcObject, null);
  assert.equal(tracker.active, false);
  await tracker.start();
  assert.equal(video.srcObject, retry.stream);
  assert.equal(tracker.active, true);
  tracker.stop();
  assert.equal(retry.stop.mock.callCount(), 1);
});

test('a denied restart cannot leave the stopped stream attached or active', async (t) => {
  const first = camera(t);
  let granted = true;
  const { tracker, video } = setup(t, async () => {
    if (!granted) throw new DOMException('Denied', 'NotAllowedError');
    return first.stream;
  });
  await tracker.start();
  granted = false;
  await assert.rejects(tracker.start(), { kind: 'denied' });
  assert.equal(first.stop.mock.callCount(), 1);
  assert.equal(tracker.active, false);
  assert.equal(video.srcObject, null);
});

test('stopping while the model loads prevents a late camera prompt', async (t) => {
  const request = t.mock.fn(async () => camera(t).stream);
  const { tracker } = setup(t, request);
  const start = tracker.start();
  tracker.stop();
  await assert.rejects(start, { name: 'AbortError' });
  assert.equal(request.mock.callCount(), 0);
});

test('stopping during permission releases a late stream without playing it', async (t) => {
  const late = camera(t);
  const permission = deferred<MediaStream>();
  const requested = deferred<void>();
  const { tracker, video } = setup(t, () => {
    requested.resolve();
    return permission.promise;
  });
  const play = t.mock.method(video, 'play');
  const start = tracker.start();
  await requested.promise;
  tracker.stop();
  permission.resolve(late.stream);
  await assert.rejects(start, { name: 'AbortError' });
  assert.equal(late.stop.mock.callCount(), 1);
  assert.equal(play.mock.callCount(), 0);
  assert.equal(video.srcObject, null);
  assert.equal(tracker.active, false);
});

test('an earlier permission grant cannot replace or orphan the newer stream', async (t) => {
  const late = camera(t);
  const current = camera(t);
  const permission = deferred<MediaStream>();
  const grants = [permission.promise, Promise.resolve(current.stream)];
  const requested = deferred<void>();
  const { tracker, video } = setup(t, () => {
    requested.resolve();
    return grants.shift()!;
  });
  const earlier = tracker.start();
  await requested.promise;
  await tracker.start();
  permission.resolve(late.stream);
  await assert.rejects(earlier, { name: 'AbortError' });
  assert.equal(late.stop.mock.callCount(), 1);
  assert.equal(current.stop.mock.callCount(), 0);
  assert.equal(video.srcObject, current.stream);
  assert.equal(tracker.active, true);
  tracker.stop();
  assert.equal(current.stop.mock.callCount(), 1);
});

test('play resolving after stop cannot mark a detached camera active', async (t) => {
  const first = camera(t);
  const { tracker, video } = setup(t, async () => first.stream);
  const playing = deferred<void>();
  const pending = deferred<void>();
  video.play = () => {
    playing.resolve();
    return pending.promise;
  };
  const start = tracker.start();
  await playing.promise;
  tracker.stop();
  pending.resolve();
  await assert.rejects(start, { name: 'AbortError' });
  assert.equal(tracker.active, false);
  assert.equal(first.stop.mock.callCount(), 1);
  assert.equal(video.srcObject, null);
});

test('successful HEAD probes cannot strand a broken local model on every retry', async (t) => {
  const tracker = new HandTracker({} as HTMLVideoElement);
  t.mock.method(globalThis, 'fetch', async () => new Response());
  t.mock.method(console, 'warn', () => {});
  const attempts: string[] = [];
  t.mock.method(HandLandmarker, 'createFromOptions', async (files: { wasmBinaryPath: string }, options: HandLandmarkerOptions) => {
    const { delegate, modelAssetPath } = options.baseOptions!;
    const local = !modelAssetPath!.startsWith('https:');
    attempts.push(`${local ? 'local' : 'cdn'} ${delegate}`);
    if (local) throw new Error('Invalid model data');
    assert.match(files.wasmBinaryPath, /^https:\/\/cdn\.jsdelivr\.net\//);
    assert.match(modelAssetPath!, /^https:\/\/storage\.googleapis\.com\//);
    return {};
  });
  await Promise.all([tracker.loadModel(), tracker.loadModel()]);
  assert.deepEqual(attempts, ['local GPU', 'local CPU', 'cdn GPU']);
  assert.equal(tracker.delegate, 'GPU');
});
