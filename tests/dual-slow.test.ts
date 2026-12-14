import test from 'node:test';
import assert from 'node:assert/strict';
import { HandPipeline, type RawHand } from '../src/tracking/handPipeline.ts';
import { GestureController } from '../src/tracking/gestures.ts';
import { Rig } from '../src/kinematics/rig.ts';
import { makeHand } from './helpers.ts';

const FPS = 30;
const settings = () => ({ sensitivity: 1, invertZoom: false });

function drive(frames: RawHand[][], gc: GestureController, p: HandPipeline): void {
  let t = 0;
  for (const hands of frames) {
    t += 1 / FPS;
    p.update(hands, t);
    gc.update(p.tracks, t);
  }
}

test('two hands spreading slowly still zoom in (per-frame changes below the threshold accumulate)', () => {
  const rig = new Rig();
  const p = new HandPipeline();
  const gc = new GestureController(rig, settings);
  const two = (sep: number) => [makeHand({ open: 1, x: 0.5 - sep / 2 }), makeHand({ open: 1, x: 0.5 + sep / 2 })];
  const frames: RawHand[][] = [];
  for (let i = 0; i < 15; i++) frames.push(two(0.3));
  for (let i = 0; i < 90; i++) frames.push(two(0.3 + i * 0.0005)); // ~0.17%/frame, 15% overall
  drive(frames, gc, p);
  assert.equal(gc.state, 'dual');
  assert.ok(rig.distTarget < rig.homeDist * 0.9, `slow spread should zoom in (dist ${rig.distTarget} vs home ${rig.homeDist})`);
});

test('two hands rolling slowly still roll the model', () => {
  const rig = new Rig();
  const p = new HandPipeline();
  const gc = new GestureController(rig, settings);
  // hands on a line through the centre, rotated by `ang` (image y is down, so scale by the aspect)
  const two = (ang: number) => {
    const r = 0.15;
    const dx = Math.cos(ang) * r;
    const dy = (Math.sin(ang) * r) / 0.75;
    return [makeHand({ open: 1, x: 0.5 - dx, y: 0.5 + dy }), makeHand({ open: 1, x: 0.5 + dx, y: 0.5 - dy })];
  };
  const frames: RawHand[][] = [];
  for (let i = 0; i < 15; i++) frames.push(two(0));
  for (let i = 0; i < 90; i++) frames.push(two(i * 0.004)); // ~0.12 rad/s, 0.36 rad overall
  drive(frames, gc, p);
  for (let i = 0; i < 120; i++) rig.update(1 / 60);
  assert.equal(gc.state, 'dual');
  const rolled = 2 * Math.acos(Math.min(1, Math.abs(rig.view.w)));
  assert.ok(rolled > 0.2, `slow two-hand roll should rotate the model (angle ${rolled})`);
});

test('reopening the clutch does not replay two-hand motion made at zero weight', () => {
  const rig = new Rig();
  const p = new HandPipeline();
  const gc = new GestureController(rig, settings);
  const pair = [makeHand({ open: 1, x: 0.35 }), makeHand({ open: 1, x: 0.65 })];
  drive(Array.from({ length: 15 }, () => pair), gc, p);
  assert.equal(gc.state, 'dual');
  const before = rig.distTarget;
  const view = rig.view.clone();
  // The open flag stays latched during the pipeline's close dwell.
  const [a, b] = p.tracks;
  a.openness = 0.3;
  b.palm.x += 0.08;
  b.palm.y += 0.05;
  a.lastSeen = b.lastSeen = 16 / FPS;
  gc.update(p.tracks, a.lastSeen);
  a.openness = 1;
  a.lastSeen = b.lastSeen = 17 / FPS;
  gc.update(p.tracks, a.lastSeen);
  for (let i = 0; i < 120; i++) rig.update(1 / 60);
  assert.equal(rig.distTarget, before);
  assert.ok(rig.view.angleTo(view) < 1e-6);
});
