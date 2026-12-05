// Lightweight visual tracker for Multiple Scan AR labels.
// After a QR code is recognized once, a small grayscale snapshot (template)
// of the code is taken. On every new camera frame the template is searched
// for near its last position, so the label follows the card even between
// (slower) QR decodes and through mild motion blur.

export type GrayFrame = { data: Uint8Array; width: number; height: number };
export type Template = { data: Uint8Array; size: number; mean: number; contrast: number };
export type Match = { cx: number; cy: number; cost: number };

export const toGray = (rgba: Uint8ClampedArray, width: number, height: number): GrayFrame => {
  const data = new Uint8Array(width * height);
  for (let i = 0, j = 0; j < data.length; i += 4, j += 1) {
    data[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  }
  return { data, width, height };
};

// Soften the frame with a 3x3 box blur. Matching softened images makes the
// tracker far less sensitive to motion blur and camera noise.
export const softenGray = (frame: GrayFrame): GrayFrame => {
  const { width, height, data } = frame;
  const temp = new Uint16Array(width * height);
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const left = x > 0 ? data[row + x - 1] : data[row + x];
      const right = x < width - 1 ? data[row + x + 1] : data[row + x];
      temp[row + x] = left + data[row + x] + right;
    }
  }
  for (let y = 0; y < height; y++) {
    const up = (y > 0 ? y - 1 : y) * width;
    const row = y * width;
    const down = (y < height - 1 ? y + 1 : y) * width;
    for (let x = 0; x < width; x++) {
      out[row + x] = ((temp[up + x] + temp[row + x] + temp[down + x]) / 9) | 0;
    }
  }
  return { data: out, width, height };
};

// Cut a square template centred on (cx, cy). Returns null when it would fall
// outside the frame or when the patch has too little contrast to track.
export const cutTemplate = (
  frame: GrayFrame,
  cx: number,
  cy: number,
  size: number
): Template | null => {
  const half = size >> 1;
  const x0 = Math.round(cx) - half;
  const y0 = Math.round(cy) - half;
  if (x0 < 0 || y0 < 0 || x0 + size > frame.width || y0 + size > frame.height) return null;
  const data = new Uint8Array(size * size);
  let sum = 0;
  for (let y = 0; y < size; y++) {
    const row = (y0 + y) * frame.width + x0;
    for (let x = 0; x < size; x++) {
      const value = frame.data[row + x];
      data[y * size + x] = value;
      sum += value;
    }
  }
  const mean = sum / (size * size);
  let deviation = 0;
  for (let i = 0; i < data.length; i++) deviation += Math.abs(data[i] - mean);
  const contrast = deviation / data.length;
  if (contrast < 10) return null;
  return { data, size, mean, contrast };
};

// Mean absolute difference after removing each patch's average brightness,
// sampled on every other pixel for speed. Lower is a better match.
const patchCost = (frame: GrayFrame, tpl: Template, x0: number, y0: number): number => {
  const size = tpl.size;
  let sum = 0;
  let count = 0;
  for (let y = 0; y < size; y += 2) {
    const row = (y0 + y) * frame.width + x0;
    for (let x = 0; x < size; x += 2) {
      sum += frame.data[row + x];
      count++;
    }
  }
  const offset = sum / count - tpl.mean;
  let cost = 0;
  for (let y = 0; y < size; y += 2) {
    const row = (y0 + y) * frame.width + x0;
    const tRow = y * size;
    for (let x = 0; x < size; x += 2) {
      cost += Math.abs(frame.data[row + x] - offset - tpl.data[tRow + x]);
    }
  }
  return cost / count;
};

// Search for the template within `radius` pixels of (cx, cy): a coarse pass
// every 2 px, then a 1 px refinement around the best spot.
export const matchTemplate = (
  frame: GrayFrame,
  tpl: Template,
  cx: number,
  cy: number,
  radius: number
): Match | null => {
  const half = tpl.size >> 1;
  const maxX = frame.width - tpl.size;
  const maxY = frame.height - tpl.size;
  const startX = Math.round(cx) - half;
  const startY = Math.round(cy) - half;
  let bestX = -1;
  let bestY = -1;
  let best = Infinity;
  const tryAt = (x0: number, y0: number) => {
    if (x0 < 0 || y0 < 0 || x0 > maxX || y0 > maxY) return;
    const cost = patchCost(frame, tpl, x0, y0);
    if (cost < best) {
      best = cost;
      bestX = x0;
      bestY = y0;
    }
  };
  for (let dy = -radius; dy <= radius; dy += 2) {
    for (let dx = -radius; dx <= radius; dx += 2) tryAt(startX + dx, startY + dy);
  }
  if (bestX < 0) return null;
  const coarseX = bestX;
  const coarseY = bestY;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx || dy) tryAt(coarseX + dx, coarseY + dy);
    }
  }
  return { cx: bestX + half, cy: bestY + half, cost: best };
};

// Highest match cost still accepted as the same code. A flat background
// scores about tpl.contrast, so require a clearly better match than that.
export const maxMatchCost = (tpl: Template) => Math.min(40, tpl.contrast * 0.6);
