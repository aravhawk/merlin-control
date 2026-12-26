import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Scene, Vector3 } from 'three';
import { XRSupport } from '../src/xr/xr.ts';
import type { Stage } from '../src/scene/stage.ts';
import { Rig } from '../src/kinematics/rig.ts';

function setup(setSession = async (_session: XRSession) => {}) {
  const controllers = [new Group(), new Group()];
  const renderer = { xr: {
    setReferenceSpaceType() {},
    getController: (i: number) => controllers[i],
    getHand: () => Object.assign(new Group(), { joints: {} }),
    setSession,
  } };
  const stage = { renderer, scene: new Scene() } as unknown as Stage;
  const rig = new Rig();
  const changes: boolean[] = [];
  const xr = new XRSupport({ stage, rig, onChange: (active) => changes.push(active) });
  const fire = (i: number, type: string) => controllers[i].dispatchEvent({ type } as never);
  return { xr, rig, controllers, changes, fire };
}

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
