import test from 'node:test';
import assert from 'node:assert/strict';
import { hudMarkup } from '../src/ui/hud.ts';
import { bindShortcuts } from '../src/ui/keyboard.ts';
import { buildMerlin } from '../src/model/merlin.ts';

const { assemblies } = buildMerlin();
const markup = hudMarkup(assemblies, []);

test('every assembly has a keyboard-operable isolation button', () => {
  for (const part of assemblies) {
    assert.ok(markup.includes(`>${part.name}</button>`), part.name);
  }
});

test('both range inputs have associated labels', () => {
  for (const key of ['explode', 'sensitivity']) {
    const input = markup.match(new RegExp(`<input [^>]*data-key="${key}"[^>]*>`))?.[0];
    const id = input?.match(/id="([^"]+)"/)?.[1];
    assert.ok(id && markup.includes(`<label for="${id}">`), key);
  }
});

test('Space activates focused controls and still catches spin outside them', () => {
  class Element extends EventTarget {}
  class Input extends Element { type = 'checkbox'; }
  class Button extends Element {}
  const win = new EventTarget();
  const g = globalThis as Record<string, unknown>;
  const globals = { window: win, HTMLElement: Element, HTMLInputElement: Input, HTMLButtonElement: Button };
  const saved = Object.fromEntries(Object.keys(globals).map((k) => [k, g[k]]));
  Object.assign(g, globals);
  try {
    let catches = 0;
    bindShortcuts(new Map([[' ', () => catches++]]), () => {});
    const space = (target: Element, type: string) => {
      const event = Object.assign(new Event(type, { cancelable: true }), { key: ' ' });
      Object.defineProperty(event, 'target', { value: target });
      win.dispatchEvent(event);
      return event.defaultPrevented;
    };
    for (const control of [new Input(), new Button()]) {
      assert.equal(space(control, 'keydown'), false);
      assert.equal(space(control, 'keyup'), false);
    }
    assert.equal(catches, 0);
    assert.equal(space(new Element(), 'keydown'), true);
    assert.equal(catches, 1);
  } finally {
    Object.assign(g, saved);
  }
});
