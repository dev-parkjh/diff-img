import assert from 'node:assert/strict';
import test from 'node:test';
import { cameraDuration, sampleCamera } from '../src/compare/useCameraMotion.ts';

test('off-center zoom keeps the clicked photo point fixed on screen for the whole transition', () => {
  const from = { zoom: 1, x: .5, y: .5 };
  const to = { zoom: 2, x: .625, y: .375 };
  for (const t of [0, .1, .5, .9, 1]) {
    const view = sampleCamera(from, to, t, false);
    assert.ok(Math.abs((.75 - view.x) * view.zoom - .25) < 1e-10);
    assert.ok(Math.abs((.25 - view.y) * view.zoom + .25) < 1e-10);
  }
});

test('zoom and fit use distance-limited timing and settle exactly at the requested camera', () => {
  const fit = { zoom: 1, x: .5, y: .5 };
  const near = { zoom: 1.1, x: .5, y: .5 };
  const far = { zoom: 32, x: .95, y: .05 };
  assert.equal(cameraDuration(fit, near, 900, 600, false), 170);
  assert.equal(cameraDuration(fit, far, 900, 600, false), 320);
  assert.equal(cameraDuration(near, fit, 900, 600, true), 260);
  assert.equal(cameraDuration(far, fit, 900, 600, true), 500);
  assert.deepEqual(sampleCamera(far, fit, 0, true), far);
  assert.equal(sampleCamera(far, fit, 1, true), fit);
});
