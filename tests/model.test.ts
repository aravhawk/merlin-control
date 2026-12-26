import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, Raycaster, Vector3 } from 'three';
import { arc, cylinder, revolve } from '../src/model/geom.ts';
import { buildMerlin, DIM, wallR } from '../src/model/merlin.ts';

test('the bore follows the inner contour with front faces visible from the axis', () => {
  const walls = buildMerlin().assemblies
    .filter((a) => ['chamber', 'nozzle', 'skirt'].includes(a.id))
    .flatMap((a) => a.solids.map(({ geometry }) => new Mesh(geometry)));
  const ray = new Raycaster(new Vector3(), new Vector3(1, 0, 0.017).normalize());
  for (const y of [DIM.yFace - 0.01, 0.4, 0.06, DIM.yThroat - 0.005, DIM.yRegen - 0.01]) {
    ray.ray.origin.y = y;
    const [hit] = ray.intersectObjects(walls);
    assert.ok(hit && Math.abs(hit.distance - wallR(y)) < 0.001, `bore at y=${y} hit r=${hit?.distance}`);
  }
});

test('cylinder caps emit one triangle per sector without collapsed faces at the axis', () => {
  const radial = 8;
  const { solid } = cylinder(1, 0, 1, { radial });
  assert.equal(solid!.index!.count / 3, radial * 4); // two sides and one per cap
});

test('a revolved arc closes at the pole even with cosine roundoff', () => {
  const profile = arc(0, 0, 1, Math.PI / 2, 0, 2);
  const { solid } = revolve(profile, { radial: 8, smooth: false });
  assert.equal(solid!.index!.count / 3, 8 * 3);
});
