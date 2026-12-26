import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Scene, Vector3 } from 'three';
import { XRSupport } from '../src/xr/xr.ts';
import type { Stage } from '../src/scene/stage.ts';
import { Rig } from '../src/kinematics/rig.ts';

function setup(setSession = async (_session: XRSession) => {}) {
  const controllers = [new Group(), new Group()];
  const hands = controllers.map(() => Object.assign(new Group(), { visible: false, joints: {} as Record<string, Group> }));
  const renderer = { xr: {
    setReferenceSpaceType() {},
    getController: (i: number) => controllers[i],
    getHand: (i: number) => hands[i],
    setSession,
  } };
  const stage = { renderer, scene: new Scene() } as unknown as Stage;
  const rig = new Rig();
  const changes: boolean[] = [];
  const xr = new XRSupport({ stage, rig, onChange: (active) => changes.push(active) });
  const fire = (i: number, type: string) => controllers[i].dispatchEvent({ type } as never);
  const trackHand = (i: number) => {
    hands[i].visible = true;
    hands[i].joints = { wrist: new Group(), 'index-finger-tip': new Group() };
    return hands[i];
  };
  return { xr, rig, controllers, trackHand, changes, fire };
}

test('a controller replacing a tracked hand rotates even when the old joints remain', () => {
  const { xr, rig, controllers, trackHand, fire } = setup();
  const hand = trackHand(0);
  fire(0, 'disconnected');
  hand.visible = false;
  fire(0, 'selectstart');
  xr.update(0.02, 1);
  controllers[0].rotateY(0.4);
  xr.update(0.02, 1.02);
  assert.ok(rig.pending.angleTo(controllers[0].quaternion) < 1e-6);
});

test('an occluded wrist cannot switch a pinch to the target ray or flick on recovery', () => {
  const { xr, rig, controllers, trackHand, fire } = setup();
  const { wrist } = trackHand(0).joints;
  controllers[0].rotateY(1);
  fire(0, 'pinchstart');
  xr.update(0.02, 1);
  wrist.visible = false;
  xr.update(0.02, 1.02);
  assert.equal(rig.pending.w, 1);
  wrist.visible = true;
  wrist.rotateY(0.4);
  xr.update(0.02, 1.04);
  fire(0, 'pinchend');
  xr.update(0.02, 1.08);
  assert.equal(rig.pending.w, 1);
  assert.equal(rig.omega.length(), 0);
});

test('two grips rebase after either controller loses tracking', () => {
  const { xr, controllers, fire } = setup();
  controllers[1].position.x = 0.4;
  fire(0, 'selectstart');
  fire(1, 'selectstart');
  xr.update(0.02, 1);
  const start = xr.position.clone();
  controllers[1].visible = false;
  controllers[0].position.x = 0.2;
  xr.update(0.02, 1.02);
  controllers[1].visible = true;
  controllers[1].position.x = 0.8;
  xr.update(0.02, 1.04);
  assert.equal(xr.scale, 0.16);
  assert.deepEqual(xr.position, start);
  controllers[1].position.x = 1;
  xr.update(0.02, 1.06);
  assert.ok(xr.scale > 0.16 && xr.position.x > start.x);
});

test('two simultaneous XR grips catch a spin and release the rig together', () => {
  const { xr, rig, fire } = setup();
  rig.spin(new Vector3(0, 4, 0));
  fire(0, 'selectstart');
  fire(1, 'squeezestart');
  xr.update(0.02, 1);
  assert.ok(rig.held && rig.catching);
  fire(0, 'selectend');
  fire(1, 'squeezeend');
  xr.update(0.02, 1.02);
  assert.equal(rig.held, false);
});

test('a direct controller handoff cannot flick with the previous controller’s velocity', () => {
  const { xr, rig, controllers, fire } = setup();
  fire(0, 'selectstart');
  xr.update(0.02, 1);
  controllers[0].rotateY(0.2);
  xr.update(0.02, 1.02);
  fire(0, 'selectend');
  fire(1, 'selectstart');
  xr.update(0.02, 1.04);
  fire(1, 'selectend');
  xr.update(0.02, 1.06);
  assert.equal(rig.omega.length(), 0);
});

test('disconnect clears all inputs without converting recent movement to a flick', () => {
  const { xr, rig, controllers, fire } = setup();
  fire(0, 'selectstart');
  fire(0, 'squeezestart');
  xr.update(0.02, 1);
  controllers[0].rotateY(0.2);
  xr.update(0.02, 1.02);
  fire(0, 'disconnected');
  xr.update(0.02, 1.06);
  assert.equal(rig.held, false);
  assert.equal(rig.omega.length(), 0);
});

class Session extends EventTarget {
  ends = 0;
  async end() {
    this.ends++;
    this.dispatchEvent(new Event('end'));
  }
}

async function withSession(run: (session: Session) => Promise<void>) {
  const session = new Session();
  const saved = Object.getOwnPropertyDescriptor(navigator, 'xr');
  Object.defineProperty(navigator, 'xr', { configurable: true, value: { requestSession: async () => session } });
  try {
    await run(session);
  } finally {
    if (saved) Object.defineProperty(navigator, 'xr', saved);
    else Reflect.deleteProperty(navigator, 'xr');
  }
}

test('renderer initialization failure ends the acquired XR session', () => withSession(async (session) => {
  const { xr, changes } = setup(async () => { throw new Error('no reference space'); });
  xr.supported = true;
  await assert.rejects(xr.enter(), /no reference space/);
  assert.equal(session.ends, 1);
  assert.equal(xr.active, false);
  assert.deepEqual(changes, []);
}));

test('a session ended during renderer setup never becomes active', () => withSession(async (session) => {
  const { xr, changes } = setup(() => session.end());
  xr.supported = true;
  await xr.enter();
  assert.equal(xr.active, false);
  assert.deepEqual(changes, []);
}));
