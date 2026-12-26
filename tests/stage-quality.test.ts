import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Stage } from '../src/scene/stage.ts';

test('low quality frees the previous shadow target even when returning to the same resolution', () => {
  const keyLight = new THREE.DirectionalLight();
  const shadow = keyLight.shadow;
  shadow.mapSize.set(2048, 2048);
  const target = new THREE.WebGLRenderTarget(2048, 2048);
  shadow.map = target;
  let disposals = 0;
  target.addEventListener('dispose', () => disposals++);

  // Exercise the real quality switch without creating a canvas or GL context.
  const stage: Stage = Object.assign(Object.create(Stage.prototype), {
    renderer: { shadowMap: { enabled: true } },
    scene: new THREE.Scene(),
    composer: { renderTarget1: new THREE.WebGLRenderTarget(), renderTarget2: new THREE.WebGLRenderTarget() },
    keyLight,
    resize() {},
  });
  stage.applyQuality('high');
  assert.equal(disposals, 0);
  stage.applyQuality('low');
  assert.equal(disposals, 1);
  assert.equal(shadow.map, null);
  assert.equal(keyLight.castShadow, false);
  stage.applyQuality('low');
  stage.applyQuality('high');
  assert.equal(disposals, 1);
  assert.equal(keyLight.castShadow, true);
  assert.deepEqual(shadow.mapSize.toArray(), [2048, 2048]);
});
