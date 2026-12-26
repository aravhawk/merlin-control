import test from 'node:test';
import assert from 'node:assert/strict';
import { Frustum, Matrix4, PerspectiveCamera } from 'three';
import { buildMerlin } from '../src/model/merlin.ts';
import { EngineView } from '../src/scene/engineView.ts';

test('a nozzle close-up culls the gimbal wire and solids until they return to view', () => {
  const view = new EngineView(buildMerlin());
  view.setMode('both');
  view.root.updateMatrixWorld();
  const camera = new PerspectiveCamera(34, 1.6, 0.01, 100);
  const gimbal = view.byId.get('gimbal')!;
  const objects = [gimbal.wire, ...gimbal.solids.map(({ mesh }) => mesh)];
  const submitted = (y: number) => {
    camera.position.set(0, y, 2.8);
    camera.updateMatrixWorld();
    const frustum = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    );
    return objects.filter((o) => o.visible && (!o.frustumCulled || o.intersectsFrustum(frustum))).length;
  };
  assert.equal(submitted(-1.3), 0);
  assert.equal(submitted(1.3), objects.length);
});
