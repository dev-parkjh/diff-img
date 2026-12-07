import assert from 'node:assert/strict';
import test from 'node:test';
import { extractFeatures, groupPhotos } from '../src/similarity.ts';

type Color = [number, number, number];
type Scene = (x: number, y: number) => Color;

function photo(id: string, scene: Scene, width = 90, height = 72) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      rgba.set([...scene((x + 0.5) / width, (y + 0.5) / height), 255], (y * width + x) * 4);
    }
  }
  return { id, features: extractFeatures(rgba, width, height) };
}

const coast: Scene = (x, y) => {
  if (y < 0.52 + 0.15 * Math.cos(8 * x)) return [122 + 54 * y, 164, 204];
  if (x > 0.16 && x < 0.47 && y < 0.78) return [42, 61, 37];
  return [176 + 22 * Math.sin(15 * x), 143 + 28 * y, 98];
};

const interior: Scene = (x, y) => {
  if (x > 0.54 && x < 0.91 && y < 0.7) return [218, 206, 170];
  if (Math.abs(x - y) < 0.1) return [103, 63, 25];
  return [38 + 33 * x, 47, 66 + 26 * y];
};

const ids = (groups: { id: string }[][]) => groups.map(group => group.map(p => p.id));

test('groups a resized, color-graded version and a slightly reframed version by scene', () => {
  const original = photo('DSC0124', coast);
  const different = photo('DSC0124-edit', interior);
  const retouched = photo('수정본', (x, y) => {
    const [r, g, b] = coast(x, y);
    return [r * 0.87 + 25, g * 0.92 + 14, b * 0.85 + 9];
  }, 150, 120);
  const burst = photo('다음 컷', (x, y) => coast(x * 0.96 + 0.075, y + 0.04));
  const library = [original, different, retouched, burst];
  assert.deepEqual(ids(groupPhotos(library)), [['DSC0124', '수정본', '다음 컷'], ['DSC0124-edit']]);
  assert.deepEqual(ids(groupPhotos(library.slice(1))), [['DSC0124-edit'], ['수정본', '다음 컷']]);
});

test('accepts black-and-white retouching and rejects a different composition with the same palette', () => {
  const original = photo('color', coast);
  const gray = photo('bw', (x, y) => {
    const [r, g, b] = coast(x, y);
    const level = 12 + (0.299 * r + 0.587 * g + 0.114 * b) * 0.88;
    return [level, level, level];
  });
  const rearranged = photo('different', (x, y) => coast(1 - x, 1 - y));
  assert.deepEqual(ids(groupPhotos([original, gray, rearranged])), [['color', 'bw'], ['different']]);
});

test('solid colors use pixel color and cannot transitively bridge two different groups', () => {
  const solids = [71, 79, 87].map(level => photo(String(level), () => [level, level, level], 1, 1));
  const red = photo('red', () => [225, 11, 52], 1, 1);
  assert.deepEqual(ids(groupPhotos([...solids, red])), [['71', '79'], ['87'], ['red']]);
});

test('transparent pixels use their displayed white background, independent of hidden RGB', () => {
  const transparent = extractFeatures(new Uint8Array([220, 21, 14, 0]), 1, 1);
  const white = extractFeatures(new Uint8Array([255, 255, 255, 255]), 1, 1);
  assert.deepEqual(transparent, white);
});

test('empty, singleton and malformed inputs are handled explicitly', () => {
  assert.deepEqual(groupPhotos([]), []);
  const only = photo('only', interior);
  assert.deepEqual(groupPhotos([only]), [[only]]);
  assert.throws(() => extractFeatures(new Uint8Array(3), 1, 1), RangeError);
  assert.throws(() => extractFeatures(new Uint8Array(), 0, 0), RangeError);
});
