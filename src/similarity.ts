// Compare whole-frame composition and edge directions at the same visual scale.
const GRID = 12;
const CELLS = GRID * GRID;
const MIN_MATCH = 0.80;

export interface PhotoFeatures {
  aspect: number;
  meanRgb: [number, number, number];
  contrast: number;
  luminance: Float32Array;
  edgeX: Float32Array;
  edgeY: Float32Array;
  coarse: Float32Array;
}

// Three samples in each axis suppress single-pixel texture while bounding work
// independently of the source resolution. Each cell spans the same frame area.
export function extractFeatures(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): PhotoFeatures {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width <= 0 || height <= 0 || data.length !== width * height * 4) {
    throw new RangeError('RGBA 픽셀 수와 이미지 크기가 일치해야 합니다.');
  }

  const luminance = new Float32Array(CELLS);
  const meanRgb: [number, number, number] = [0, 0, 0];
  const coarse = new Float32Array(16);
  let mean = 0;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      let red = 0, green = 0, blue = 0;
      for (let sy = 0; sy < 3; sy++) {
        const py = Math.floor((y + (sy + 0.5) / 3) * height / GRID);
        for (let sx = 0; sx < 3; sx++) {
          const px = Math.floor((x + (sx + 0.5) / 3) * width / GRID);
          const i = (py * width + px) * 4;
          const alpha = data[i + 3] / 255;
          const background = 255 * (1 - alpha);
          red += alpha * data[i] + background;
          green += alpha * data[i + 1] + background;
          blue += alpha * data[i + 2] + background;
        }
      }
      meanRgb[0] += red / (9 * CELLS);
      meanRgb[1] += green / (9 * CELLS);
      meanRgb[2] += blue / (9 * CELLS);
      const light = (red * 0.299 + green * 0.587 + blue * 0.114) / 9;
      luminance[y * GRID + x] = light;
      coarse[Math.floor(y / 3) * 4 + Math.floor(x / 3)] += light / 9;
      mean += light / CELLS;
    }
  }

  const edgeX = new Float32Array(CELLS);
  const edgeY = new Float32Array(CELLS);
  let variance = 0;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const i = y * GRID + x;
      const left = y * GRID + Math.max(0, x - 1);
      const right = y * GRID + Math.min(GRID - 1, x + 1);
      const top = Math.max(0, y - 1) * GRID + x;
      const bottom = Math.min(GRID - 1, y + 1) * GRID + x;
      edgeX[i] = luminance[right] - luminance[left];
      edgeY[i] = luminance[bottom] - luminance[top];
      variance += (luminance[i] - mean) ** 2;
    }
  }

  // A low-detail coarse image has no reliable layout for the prefilter.
  let coarseEnergy = 0;
  for (let i = 0; i < coarse.length; i++) {
    coarse[i] -= mean;
    coarseEnergy += coarse[i] ** 2;
  }
  const coarseScale = coarseEnergy > variance / 80 ? 1 / Math.sqrt(coarseEnergy || 1) : 0;
  for (let i = 0; i < coarse.length; i++) coarse[i] *= coarseScale;

  return { aspect: width / height, meanRgb, contrast: Math.sqrt(variance / CELLS),
    luminance, edgeX, edgeY, coarse };
}

// Pearson correlation tolerates exposure/contrast changes. Comparing local
// edge directions as well keeps a shared horizon or backdrop from dominating.
function alignedScore(a: PhotoFeatures, b: PhotoFeatures, dx: number, dy: number): number {
  const endX = Math.min(GRID, GRID - dx);
  const endY = Math.min(GRID, GRID - dy);
  const startX = Math.max(0, -dx);
  const startY = Math.max(0, -dy);
  const count = (endX - startX) * (endY - startY);
  let sumA = 0, sumB = 0, powerA = 0, powerB = 0, dot = 0;
  let edgeA = 0, edgeB = 0, edgeDot = 0;
  for (let y = startY; y < endY; y++) {
    let i = y * GRID + startX;
    let j = (y + dy) * GRID + startX + dx;
    for (let x = startX; x < endX; x++, i++, j++) {
      const l = a.luminance[i], r = b.luminance[j];
      sumA += l;
      sumB += r;
      powerA += l * l;
      powerB += r * r;
      dot += l * r;
      const ax = a.edgeX[i], ay = a.edgeY[i], bx = b.edgeX[j], by = b.edgeY[j];
      edgeA += ax * ax + ay * ay;
      edgeB += bx * bx + by * by;
      edgeDot += ax * bx + ay * by;
    }
  }
  const energyA = Math.max(0, powerA - sumA * sumA / count);
  const energyB = Math.max(0, powerB - sumB * sumB / count);
  const layout = (dot - sumA * sumB / count) / Math.sqrt(energyA * energyB || 1);
  const edges = edgeDot / Math.sqrt(edgeA * edgeB || 1);
  return 0.55 * layout + 0.45 * edges;
}

function matchScore(a: PhotoFeatures, b: PhotoFeatures): number {
  if (Math.max(a.aspect, b.aspect) > Math.min(a.aspect, b.aspect) * 1.35) return 0;

  const rgbDelta = a.meanRgb.map((channel, i) => channel - b.meanRgb[i]);
  if (Math.min(a.contrast, b.contrast) < 2) {
    // Nearly solid images carry little structural information.
    if (Math.max(a.contrast, b.contrast) >= 3) return 0;
    return 1 - Math.max(...rgbDelta.map(Math.abs)) / 48;
  }

  let coarseMatch = 0;
  for (let i = 0; i < a.coarse.length; i++) coarseMatch += a.coarse[i] * b.coarse[i];
  if (coarseMatch !== 0 && coarseMatch < 0.42) return 0;

  // Preserve monochrome edits. Only penalize opposing dominant color casts
  // when both photos have meaningful color.
  const saturation = Math.min(
    Math.max(...a.meanRgb) - Math.min(...a.meanRgb),
    Math.max(...b.meanRgb) - Math.min(...b.meanRgb),
  );
  const chromaGap = Math.max(...rgbDelta) - Math.min(...rgbDelta);
  const colorPenalty = saturation > 24 ? Math.max(0, chromaGap - 48) / 400 : 0;
  let best = alignedScore(a, b, 0, 0) - colorPenalty;
  if (best >= 0.96) return best;

  // Check a one-cell shift to accommodate small framing changes in a burst.
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      best = Math.max(best, alignedScore(a, b, dx, dy) - colorPenalty - 0.025);
    }
  }
  return best;
}

/** Group and display in import order. Every pair in a group must be similar. */
export function groupPhotos<T extends { id: string; features: PhotoFeatures }>(
  photos: readonly T[],
): T[][] {
  const groups: T[][] = [];
  for (const photo of photos) {
    let bestGroup: T[] | undefined;
    let bestScore = -Infinity;
    for (const group of groups) {
      let minimum = 1;
      for (const member of group) {
        minimum = Math.min(minimum, matchScore(photo.features, member.features));
        if (minimum < MIN_MATCH || minimum <= bestScore) break;
      }
      if (minimum >= MIN_MATCH && minimum > bestScore) {
        bestScore = minimum;
        bestGroup = group;
      }
    }
    if (bestGroup) bestGroup.push(photo);
    else groups.push([photo]);
  }
  return groups;
}
