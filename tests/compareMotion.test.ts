import assert from 'node:assert/strict';
import test from 'node:test';
import { cameraDuration, fitCamera, maxZoom, minZoom, sampleCamera, wheelZoom } from '../src/compare/useCameraMotion.ts';

test('a large Ctrl+wheel step zooms gradually around the pointer and is reversible', () => {
  for (const pixels of [48, 100, 120, 800]) {
    const { target, duration } = wheelZoom(fitCamera, undefined, -pixels, true, .25, -.15);
    assert.ok(duration > 0);
    assert.equal(target.zoom, 1.2);
    let last = fitCamera.zoom;
    for (let ms = 16; ms < duration; ms += 16) {
      const view = sampleCamera(fitCamera, target, ms / duration, false);
      assert.ok(view.zoom > last && view.zoom < target.zoom);
      assert.ok(Math.abs((.75 - view.x) * view.zoom - .25) < 1e-10);
      assert.ok(Math.abs((.35 - view.y) * view.zoom + .15) < 1e-10);
      last = view.zoom;
    }
    const back = wheelZoom(target, undefined, pixels, true, .25, -.15);
    assert.ok(back.duration > 0);
    assert.deepEqual(back.target, fitCamera);
  }
});

test('wheel bursts accumulate, re-anchor at the current pointer and reverse from the visible scale', () => {
  const first = wheelZoom(fitCamera, undefined, -100, true, .25, 0);
  const second = wheelZoom(fitCamera, first.target, -100, true, .25, 0);
  assert.equal(second.target.zoom, 1.2 ** 2);
  const shown = sampleCamera(fitCamera, second.target, .25, false);
  const third = wheelZoom(shown, second.target, -100, true, -.1, 0);
  assert.ok(Math.abs(third.target.zoom - 1.2 ** 3) < 1e-10);
  assert.ok(Math.abs(shown.x - .1 / shown.zoom - (third.target.x - .1 / third.target.zoom)) < 1e-10);
  const reverse = wheelZoom(shown, third.target, 100, true, -.1, 0);
  assert.ok(Math.abs(reverse.target.zoom - shown.zoom / 1.2) < 1e-10);
});

test('fine pinch deltas stay direct and wheel zoom respects the existing limits', () => {
  const pinch = wheelZoom(fitCamera, undefined, -1.5, true, 0, 0);
  assert.equal(pinch.duration, 0);
  assert.equal(pinch.target.zoom, Math.exp(.018));
  for (const [zoom, pixels] of [[maxZoom, -100], [minZoom, 100]]) {
    const atLimit = { ...fitCamera, zoom };
    assert.deepEqual(wheelZoom(atLimit, undefined, pixels, true, .1, .2).target, atLimit);
  }
});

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
