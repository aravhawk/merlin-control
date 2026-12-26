/**
 * Optional WebXR (immersive VR) mode.
 * The engine floats in front of the user; grab with a controller squeeze/trigger
 * or a hand pinch to rotate it (same Rig physics as the webcam: flick and catch
 * work), grab with both to scale and move it.
 */
import * as THREE from 'three';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
import type { Rig } from '../kinematics/rig.ts';
import type { Stage } from '../scene/stage.ts';
import type { SfxName } from '../audio/sfx.ts';

type InputKind = 'select' | 'squeeze' | 'pinch';
interface Pose {
  i: number;
  p: THREE.Vector3;
  q: THREE.Quaternion;
}
interface Source {
  controller: THREE.XRTargetRaySpace;
  hand: THREE.XRHandSpace;
}
export interface XROptions {
  stage: Stage;
  rig: Rig;
  /** called when a session starts / ends */
  onChange?: (active: boolean) => void;
  onGrab?: (kind: Extract<SfxName, 'grab' | 'release'>) => void;
}

const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qi = new THREE.Quaternion();

export class XRSupport {
  active = false;
  supported = false;
  /** where the engine floats in the room (m) */
  readonly position = new THREE.Vector3(0, 1.3, -0.85);
  scale = 0.16;
  private readonly stage: Stage;
  private readonly rig: Rig;
  private readonly onChange: NonNullable<XROptions['onChange']>;
  private readonly onGrab: NonNullable<XROptions['onGrab']>;
  private readonly sources: Source[];
  /** which of select / squeeze / pinch are currently down, per hand */
  private readonly inputs = [new Set<InputKind>(), new Set<InputKind>()];
  private prev: (THREE.Quaternion | null)[] = [null, null];
  private readonly poses: Pose[] = [0, 1].map((i) => ({ i, p: new THREE.Vector3(), q: new THREE.Quaternion() }));
  private prevDist = 0;
  private readonly prevMid = new THREE.Vector3();
  private wasHeld = false;
  private wasDual = false;

  constructor({ stage, rig, onChange = () => {}, onGrab = () => {} }: XROptions) {
    this.stage = stage;
    this.rig = rig;
    this.onChange = onChange;
    this.onGrab = onGrab;

    const r = stage.renderer;
    r.xr.enabled = true;
    r.xr.setReferenceSpaceType('local-floor');

    const handFactory = new XRHandModelFactory();
    this.sources = [0, 1].map((i): Source => {
      const controller = r.xr.getController(i);
      const hand = r.xr.getHand(i);
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.012, 12, 8),
        new THREE.MeshBasicMaterial({ color: 0x59d8ff, toneMapped: false })
      );
      controller.add(marker);
      hand.add(handFactory.createHandModel(hand, 'spheres'));
      // a grab lasts while ANY of trigger / squeeze / pinch is held, so releasing one doesn't drop the engine
      const set = (kind: InputKind, down: boolean) => () => {
        if (down) this.inputs[i].add(kind);
        else this.inputs[i].delete(kind);
      };
      // three's event map doesn't list pinch events, so subscribe through the base dispatcher type
      for (const src of [controller, hand] as THREE.EventDispatcher<Record<string, object>>[]) {
        src.addEventListener('disconnected', () => {
          this.inputs[i].clear();
          if (this.prev[i]) this.rig.clearHistory();
          this.prev[i] = null;
        });
        for (const kind of ['select', 'squeeze', 'pinch'] as const) {
          src.addEventListener(`${kind}start`, set(kind, true));
          src.addEventListener(`${kind}end`, set(kind, false));
        }
      }
      stage.scene.add(controller, hand);
      return { controller, hand };
    });
  }

  async detect(): Promise<boolean> {
    try {
      this.supported = !!(navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr')));
    } catch {
      this.supported = false;
    }
    return this.supported;
  }

  async enter(): Promise<void> {
    if (!this.supported || !navigator.xr) throw new Error('WebXR immersive VR is not available in this browser');
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
    });
    let ended = false;
    session.addEventListener('end', () => {
      ended = true;
      // leaving mid-grab must not leave the rig "held" (that would over-damp every later spin)
      if (this.wasHeld) this.rig.endGrab(performance.now() / 1000, { flick: false });
      this.wasHeld = false;
      this.wasDual = false;
      this.inputs.forEach((s) => s.clear());
      this.prev = [null, null];
      if (this.active) {
        this.active = false;
        this.onChange(false);
      }
    }, { once: true });
    try {
      await this.stage.renderer.xr.setSession(session);
    } catch (err) {
      if (!ended) await session.end().catch(() => {});
      throw err;
    }
    if (ended) return;
    this.active = true;
    this.onChange(true);
  }

  async exit(): Promise<void> {
    await this.stage.renderer.xr.getSession()?.end();
  }

  private _pose({ i, p, q }: Pose): boolean {
    const { hand, controller } = this.sources[i];
    // Three keeps joints on a hidden hand when a controller takes over its slot.
    // A missing wrist on a tracked hand must not switch to the target ray's frame.
    const source = hand.visible ? hand.joints.wrist : controller;
    if (!source?.visible) return false;
    source.getWorldPosition(p);
    source.getWorldQuaternion(q);
    return true;
  }

  /** Call once per frame while `active`: turns controller/hand input into rig rotation, position and scale (main.ts places the engine). */
  update(dt: number, t: number): void {
    const poses = this.poses.filter(({ i }) => this.inputs[i].size > 0);
    for (const pose of poses) {
      if (!this._pose(pose)) {
        // Keep the grab, but never measure motion across a tracking gap.
        if (this.wasHeld) this.rig.clearHistory();
        this.prev[0] = this.prev[1] = null;
        this.wasDual = false;
        return;
      }
    }

    if (poses.length && !this.wasHeld) {
      this.rig.beginGrab();
      this.onGrab('grab');
    }
    if (poses.length === 1) {
      const { i, q } = poses[0];
      const prev = this.prev[i];
      if (prev) {
        // world-frame rotation delta of the controller
        _q.copy(q).multiply(_qi.copy(prev).invert());
        this.rig.addRotation(_q, Math.max(dt, 1e-3), t);
        prev.copy(q);
      } else {
        // A direct handoff must not inherit the other hand's flick velocity.
        if (this.wasHeld) this.rig.clearHistory();
        this.prev[i] = q.clone();
      }
      this.prev[1 - i] = null; // a stale baseline on the idle hand would jump on its next grab
      this.wasHeld = true;
      this.wasDual = false;
    } else if (poses.length === 2) {
      const [a, b] = poses;
      const d = a.p.distanceTo(b.p);
      _p.copy(a.p).add(b.p).multiplyScalar(0.5);
      if (!this.wasDual) {
        this.rig.clearHistory();
        this.prev = [null, null];
      } else {
        this.scale = THREE.MathUtils.clamp(this.scale * (d / Math.max(this.prevDist, 1e-3)), 0.04, 1.2);
        this.position.add(_d.copy(_p).sub(this.prevMid));
      }
      this.prevDist = d;
      this.prevMid.copy(_p);
      this.wasHeld = true;
      this.wasDual = true;
    } else if (this.wasHeld) {
      this.rig.endGrab(t, { from: 0.25, to: 0.02, flick: !this.wasDual });
      this.onGrab('release');
      this.wasHeld = false;
      this.wasDual = false;
      this.prev = [null, null];
    }
  }
}
