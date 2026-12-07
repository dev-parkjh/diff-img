import assert from 'node:assert/strict';
import test from 'node:test';
import { detailWipe, splitAt } from '../src/compare/detailWipe.ts';

test('panning a partially clipped photo moves the wipe along with the same point of the original', () => {
  const frame = { left: -400, top: -120, width: 1400, height: 520 };
  for (const dx of [-700, 0, 80, 330]) {
    const before = { ...frame, left: frame.left + dx };
    const wipe = detailWipe(before, before, 700, 480, 35);
    assert.equal(wipe.edge, 90 + dx);
    assert.equal(wipe.clipEdge, Math.max(0, Math.min(700, 90 + dx)));
    assert.equal(splitAt(wipe.edge, before), 35);
    assert.equal(wipe.top, 0);
    assert.equal(wipe.height, 400);
  }
});

test('a different crop keeps the original as the wipe reference, with fully revealed endpoints', () => {
  const before = { left: 150, top: 10, width: 300, height: 500 };
  const after = { left: -100, top: 110, width: 800, height: 300 };
  assert.deepEqual(detailWipe(before, after, 600, 480, 25), { edge: 225, clipEdge: 225, top: 10, height: 470 });
  assert.equal(splitAt(225, before), 25);
  assert.equal(detailWipe(before, after, 600, 480, 0).clipEdge, 0);
  assert.equal(detailWipe(before, after, 600, 480, 100).clipEdge, 600);
});
