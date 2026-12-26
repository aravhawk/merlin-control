import test from 'node:test';
import assert from 'node:assert/strict';
import { Rig, presetQuaternion } from '../src/kinematics/rig.ts';
import { GestureController } from '../src/tracking/gestures.ts';
import { HandPipeline } from '../src/tracking/handPipeline.ts';
import { makeHand } from './helpers.ts';

test('reset recenters a panned orbit even when already at the requested angle and distance', () => {
  const rig = new Rig();
  rig.setMode('orbit');
  rig.panBy(0.4, -0.2);
  for (let i = 0; i < 120; i++) rig.update(1 / 60);
  assert.ok(rig.target.length() > 1);
  rig.goTo({ view: presetQuaternion('front') });
  for (let i = 0; i < 120; i++) rig.update(1 / 60);
  assert.ok(rig.target.length() < 1e-5, `remaining offset: ${rig.target.length()}`);
});

test('resizing during a preset flight keeps the new framing distance', () => {
  const rig = new Rig();
  rig.goTo({ view: presetQuaternion('side') });
  rig.update(1 / 60);
  rig.setHome(28);
  for (let i = 0; i < 180; i++) rig.update(1 / 60);
  assert.ok(Math.abs(rig.dist - rig.homeDist) < 1e-5, `distance: ${rig.dist}`);
});

test('a nearby hand after a camera stall must qualify for a new grab', () => {
  const p = new HandPipeline();
  const hand = makeHand();
  for (let i = 0; i < 10; i++) p.update([hand], i / 30);
  const old = p.tracks[0];
  assert.ok(old.stable && old.open);
  assert.equal(p.update([hand], 0.4)[0], old);
  const [fresh] = p.update([hand], 0.7);
  assert.notEqual(fresh.id, old.id);
  assert.equal(fresh.frames, 1);
  assert.equal(fresh.open, false);
});

test('losing a moving hand releases without a flick, even with another fist in frame', () => {
  const rig = new Rig();
  const p = new HandPipeline();
  const gc = new GestureController(rig, () => ({ sensitivity: 1, invertZoom: false }));
  const fist = makeHand({ x: 0.9, open: 0 });
  for (let i = 0; i < 20; i++) {
    p.update([makeHand({ x: 0.2 + Math.max(0, i - 12) * 0.04 }), fist], i / 30);
    gc.update(p.tracks, i / 30);
  }
  assert.equal(gc.state, 'single');
  assert.ok(Math.abs(rig.pending.y) > 0.1);
  p.update([fist], 26 / 30);
  gc.update(p.tracks, 26 / 30);
  assert.equal(rig.held, false);
  assert.equal(rig.omega.length(), 0);
});

test('a new fist reported before a stationary palm cannot steal its grab or flick the rig', () => {
  const rig = new Rig();
  const p = new HandPipeline();
  const gc = new GestureController(rig, () => ({ sensitivity: 1, invertZoom: false }));
  const palm = makeHand({ x: 0.6 });
  const fist = makeHand({ x: 0.37, open: 0 });
  for (let i = 0; i < 18; i++) {
    p.update(i < 15 ? [palm] : [fist, palm], i / 30);
    gc.update(p.tracks, i / 30);
    rig.update(1 / 30);
  }
  assert.equal(rig.omega.length(), 0);
  assert.equal(gc.state, 'single');
  assert.equal(rig.view.angleTo(presetQuaternion('front')), 0);
});

test('losing one palm freezes two-hand controls until the remaining palm takes over', () => {
  const rig = new Rig();
  const p = new HandPipeline();
  const gc = new GestureController(rig, () => ({ sensitivity: 1, invertZoom: false }));
  const pair = [makeHand({ x: 0.3 }), makeHand({ x: 0.7 })];
  for (let i = 0; i < 22; i++) {
    const step = i - 14;
    p.update(step <= 0 ? pair : [makeHand({ x: 0.3 + 0.03 * step, y: 0.5 + 0.02 * step })], i / 30);
    gc.update(p.tracks, i / 30);
    rig.update(1 / 30);
    if (i === 14) assert.equal(gc.state, 'dual');
  }
  assert.equal(gc.state, 'single');
  assert.equal(rig.distTarget, rig.homeDist);
  assert.deepEqual(rig.panTarget, { x: 0, y: 0 });
  assert.equal(rig.view.angleTo(presetQuaternion('front')), 0);
});

test('an incomplete detection cannot interrupt processing of the other hand', () => {
  const p = new HandPipeline();
  const partial = makeHand({ x: 0.2 });
  partial.landmarks.pop();
  const seen = p.update([partial, makeHand({ x: 0.8 })], 0);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].imgPts[0][0], 0.8);
  assert.equal(p.tracks.length, 1);
});

test('non-finite coordinates never enter persistent image or world filters', () => {
  const p = new HandPipeline();
  const hand = makeHand();
  const [track] = p.update([hand], 0);
  const badImage = makeHand();
  badImage.landmarks[5].x = NaN;
  const badWorld = makeHand();
  badWorld.world[8].z = Infinity;
  p.update([badImage], 0.03);
  p.update([badWorld], 0.06);
  assert.equal(track.frames, 1);
  const [recovered] = p.update([hand], 0.09);
  assert.equal(recovered, track);
  assert.ok(Number.isFinite(recovered.palm.x) && Number.isFinite(recovered.openness));
});
