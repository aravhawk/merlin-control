import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { EngineView } from '../src/scene/engineView.ts';
import { Labels } from '../src/ui/labels.ts';
import type { AssemblyId } from '../src/model/merlin.ts';

function element() {
  return { style: {} as CSSStyleDeclaration, append() {}, appendChild() {}, setAttribute() {} };
}

test('clipped anchors cannot push a visible part label out of the viewport while zooming', (t) => {
  const texts: ReturnType<typeof element>[] = [];
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElementNS: element,
    createElement: () => {
      const text = element();
      texts.push(text);
      return text;
    },
  } });
  t.after(() => { Reflect.deleteProperty(globalThis, 'document'); });
  const assembly = (id: AssemblyId, anchor: [number, number, number]) => ({
    id, anchor, name: id, info: '', explode: [0, 0, 0] as [number, number, number],
    wire: new Float32Array(), solids: [], segments: 0,
  });
  const view = new EngineView({
    bounds: new THREE.Box3(new THREE.Vector3(-1, -2, -1), new THREE.Vector3(1, 2, 1)),
    totalSegments: 0,
    assemblies: [
      assembly('chamber', [-0.2, 0, 0]),
      assembly('skirt', [-0.2, -1.8, 0]),
      assembly('nozzle', [-0.01, 0, 0.95]),
    ],
  });
  const labels = new Labels(element() as unknown as HTMLElement, view);
  labels.setVisible(true);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.z = 1;
  labels.update(camera, 600, 600);
  assert.match(texts[0].style.transform, /, 292\.0px\)/);
  assert.deepEqual(texts.map((text) => text.style.opacity), ['1', '0', '0']);
  camera.position.z = 5;
  labels.update(camera, 600, 600);
  assert.deepEqual(texts.map((text) => text.style.opacity), ['1', '1', '1']);
});
