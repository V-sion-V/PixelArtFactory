import type { Anchor, FlipDirection, RGBA, Rect, RotateAngle, SelectionMask } from './types.js';
import { createBuffer, cloneBuffer } from './pixel-buffer.js';
import { getSelectionBounds, isSelected } from './selection.js';

export function computeAnchorOffset(
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
  anchor: Anchor,
): { dx: number; dy: number } {
  const diffX = newW - oldW;
  const diffY = newH - oldH;
  let dx = 0;
  let dy = 0;

  if (anchor.includes('right')) dx = diffX;
  else if (!anchor.includes('left')) dx = Math.floor(diffX / 2);

  if (anchor.includes('bottom')) dy = diffY;
  else if (!anchor.includes('top')) dy = Math.floor(diffY / 2);

  return { dx, dy };
}

export function resizeBufferCanvas(
  buf: Uint8ClampedArray,
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
  anchor: Anchor = 'top-left',
  fill?: RGBA,
): Uint8ClampedArray {
  const out = createBuffer(newW, newH, fill);
  const { dx, dy } = computeAnchorOffset(oldW, oldH, newW, newH, anchor);

  for (let y = 0; y < oldH; y++) {
    const ty = y + dy;
    if (ty < 0 || ty >= newH) continue;
    for (let x = 0; x < oldW; x++) {
      const tx = x + dx;
      if (tx < 0 || tx >= newW) continue;
      const srcIdx = (y * oldW + x) * 4;
      const dstIdx = (ty * newW + tx) * 4;
      out[dstIdx] = buf[srcIdx];
      out[dstIdx + 1] = buf[srcIdx + 1];
      out[dstIdx + 2] = buf[srcIdx + 2];
      out[dstIdx + 3] = buf[srcIdx + 3];
    }
  }
  return out;
}

export function resizeBufferNearest(
  buf: Uint8ClampedArray,
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
): Uint8ClampedArray {
  const out = createBuffer(newW, newH);
  for (let y = 0; y < newH; y++) {
    const sy = Math.min(oldH - 1, Math.floor((y * oldH) / newH));
    for (let x = 0; x < newW; x++) {
      const sx = Math.min(oldW - 1, Math.floor((x * oldW) / newW));
      const srcIdx = (sy * oldW + sx) * 4;
      const dstIdx = (y * newW + x) * 4;
      out[dstIdx] = buf[srcIdx];
      out[dstIdx + 1] = buf[srcIdx + 1];
      out[dstIdx + 2] = buf[srcIdx + 2];
      out[dstIdx + 3] = buf[srcIdx + 3];
    }
  }
  return out;
}

export function cropBuffer(
  buf: Uint8ClampedArray,
  oldW: number,
  oldH: number,
  rect: Rect,
): Uint8ClampedArray {
  const w = Math.max(1, Math.floor(rect.width));
  const h = Math.max(1, Math.floor(rect.height));
  const out = createBuffer(w, h);
  for (let y = 0; y < h; y++) {
    const sy = rect.y + y;
    if (sy < 0 || sy >= oldH) continue;
    for (let x = 0; x < w; x++) {
      const sx = rect.x + x;
      if (sx < 0 || sx >= oldW) continue;
      const srcIdx = (sy * oldW + sx) * 4;
      const dstIdx = (y * w + x) * 4;
      out[dstIdx] = buf[srcIdx];
      out[dstIdx + 1] = buf[srcIdx + 1];
      out[dstIdx + 2] = buf[srcIdx + 2];
      out[dstIdx + 3] = buf[srcIdx + 3];
    }
  }
  return out;
}

export function flipBuffer(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  direction: FlipDirection,
  selection: SelectionMask | null = null,
): Uint8ClampedArray {
  const bounds = selection ? getSelectionBounds(selection) : { x: 0, y: 0, width, height };
  if (!bounds) return cloneBuffer(buf);

  const out = cloneBuffer(buf);
  for (let y = bounds.y; y < bounds.y + bounds.height; y++) {
    for (let x = bounds.x; x < bounds.x + bounds.width; x++) {
      if (!isSelected(selection, x, y)) continue;
      const fx = direction === 'horizontal' ? bounds.x + bounds.width - 1 - (x - bounds.x) : x;
      const fy = direction === 'vertical' ? bounds.y + bounds.height - 1 - (y - bounds.y) : y;
      const srcIdx = (y * width + x) * 4;
      const dstIdx = (fy * width + fx) * 4;
      out[dstIdx] = buf[srcIdx];
      out[dstIdx + 1] = buf[srcIdx + 1];
      out[dstIdx + 2] = buf[srcIdx + 2];
      out[dstIdx + 3] = buf[srcIdx + 3];
    }
  }
  return out;
}

export function rotateBuffer(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  angle: RotateAngle,
): { width: number; height: number; data: Uint8ClampedArray } {
  if (angle === 180) {
    const out = createBuffer(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const srcIdx = (y * width + x) * 4;
        const dstIdx = ((height - 1 - y) * width + (width - 1 - x)) * 4;
        out[dstIdx] = buf[srcIdx];
        out[dstIdx + 1] = buf[srcIdx + 1];
        out[dstIdx + 2] = buf[srcIdx + 2];
        out[dstIdx + 3] = buf[srcIdx + 3];
      }
    }
    return { width, height, data: out };
  }

  const newW = height;
  const newH = width;
  const out = createBuffer(newW, newH);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * 4;
      const nx = angle === 90 ? height - 1 - y : y;
      const ny = angle === 90 ? x : width - 1 - x;
      const dstIdx = (ny * newW + nx) * 4;
      out[dstIdx] = buf[srcIdx];
      out[dstIdx + 1] = buf[srcIdx + 1];
      out[dstIdx + 2] = buf[srcIdx + 2];
      out[dstIdx + 3] = buf[srcIdx + 3];
    }
  }
  return { width: newW, height: newH, data: out };
}

export function shiftBuffer(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  dx: number,
  dy: number,
  wrap = false,
  selection: SelectionMask | null = null,
): Uint8ClampedArray {
  const ix = Math.round(dx);
  const iy = Math.round(dy);
  if (ix === 0 && iy === 0) return cloneBuffer(buf);

  const out = selection ? cloneBuffer(buf) : createBuffer(width, height);

  if (selection) {
    // Clear selected region first before writing shifted selected pixels
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (isSelected(selection, x, y)) {
          const idx = (y * width + x) * 4;
          out[idx] = 0;
          out[idx + 1] = 0;
          out[idx + 2] = 0;
          out[idx + 3] = 0;
        }
      }
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (selection && !isSelected(selection, x, y)) continue;
      let tx = x + ix;
      let ty = y + iy;
      if (wrap) {
        tx = ((tx % width) + width) % width;
        ty = ((ty % height) + height) % height;
      } else if (tx < 0 || ty < 0 || tx >= width || ty >= height) {
        continue;
      }
      const srcIdx = (y * width + x) * 4;
      const dstIdx = (ty * width + tx) * 4;
      out[dstIdx] = buf[srcIdx];
      out[dstIdx + 1] = buf[srcIdx + 1];
      out[dstIdx + 2] = buf[srcIdx + 2];
      out[dstIdx + 3] = buf[srcIdx + 3];
    }
  }

  return out;
}
