import type { Rect, SelectionMask, SelectionMode } from './types.js';
import { colorsWithinTolerance } from './color.js';
import { createBuffer, getPixel, inBounds } from './pixel-buffer.js';

export function createSelectionMask(width: number, height: number, fill: 0 | 1 = 0): SelectionMask {
  const mask = new Uint8Array(width * height);
  if (fill === 1) mask.fill(1);
  return { width, height, mask };
}

export function cloneSelectionMask(sel: SelectionMask | null): SelectionMask | null {
  if (!sel) return null;
  return {
    width: sel.width,
    height: sel.height,
    mask: new Uint8Array(sel.mask),
  };
}

export function isSelected(sel: SelectionMask | null, x: number, y: number): boolean {
  if (!sel) return true;
  if (x < 0 || y < 0 || x >= sel.width || y >= sel.height) return false;
  return sel.mask[y * sel.width + x] === 1;
}

export function isSelectionEmpty(sel: SelectionMask | null): boolean {
  if (!sel) return true;
  for (let i = 0; i < sel.mask.length; i++) {
    if (sel.mask[i] === 1) return false;
  }
  return true;
}

export function getSelectionBounds(sel: SelectionMask | null): Rect | null {
  if (!sel) return null;
  let minX = sel.width;
  let minY = sel.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < sel.height; y++) {
    for (let x = 0; x < sel.width; x++) {
      if (sel.mask[y * sel.width + x] === 1) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

function combineMask(
  existing: SelectionMask | null,
  incoming: SelectionMask,
  mode: SelectionMode,
): SelectionMask | null {
  let result: SelectionMask;
  if (mode === 'replace' || !existing) {
    result = incoming;
  } else {
    result = cloneSelectionMask(existing)!;
    for (let i = 0; i < result.mask.length; i++) {
      if (mode === 'add') {
        if (incoming.mask[i] === 1) result.mask[i] = 1;
      } else if (mode === 'subtract') {
        if (incoming.mask[i] === 1) result.mask[i] = 0;
      }
    }
  }
  return isSelectionEmpty(result) ? null : result;
}

export function selectRect(
  width: number,
  height: number,
  rect: Rect,
  existing: SelectionMask | null = null,
  mode: SelectionMode = 'replace',
): SelectionMask | null {
  const incoming = createSelectionMask(width, height, 0);
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(width - 1, Math.floor(rect.x + rect.width - 1));
  const y1 = Math.min(height - 1, Math.floor(rect.y + rect.height - 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      incoming.mask[y * width + x] = 1;
    }
  }
  return combineMask(existing, incoming, mode);
}

export function selectEllipse(
  width: number,
  height: number,
  rect: Rect,
  existing: SelectionMask | null = null,
  mode: SelectionMode = 'replace',
): SelectionMask | null {
  const incoming = createSelectionMask(width, height, 0);
  const rx = rect.width / 2;
  const ry = rect.height / 2;
  if (rx <= 0 || ry <= 0) return combineMask(existing, incoming, mode);
  const cx = rect.x + rx - 0.5;
  const cy = rect.y + ry - 0.5;

  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(width - 1, Math.floor(rect.x + rect.width - 1));
  const y1 = Math.min(height - 1, Math.floor(rect.y + rect.height - 1));

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      if (nx * nx + ny * ny <= 1.0) {
        incoming.mask[y * width + x] = 1;
      }
    }
  }
  return combineMask(existing, incoming, mode);
}

export function selectAll(width: number, height: number): SelectionMask {
  return createSelectionMask(width, height, 1);
}

export function invertSelection(
  width: number,
  height: number,
  existing: SelectionMask | null,
): SelectionMask | null {
  if (!existing) return selectAll(width, height);
  const out = createSelectionMask(width, height, 0);
  for (let i = 0; i < out.mask.length; i++) {
    out.mask[i] = existing.mask[i] === 1 ? 0 : 1;
  }
  return isSelectionEmpty(out) ? null : out;
}

export function selectMagicWand(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  tolerance = 0,
  contiguous = true,
  existing: SelectionMask | null = null,
  mode: SelectionMode = 'replace',
): SelectionMask | null {
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (!inBounds(width, height, sx, sy)) return existing;

  const target = getPixel(buf, width, height, sx, sy);
  const incoming = createSelectionMask(width, height, 0);

  if (!contiguous) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (colorsWithinTolerance(getPixel(buf, width, height, x, y), target, tolerance)) {
          incoming.mask[y * width + x] = 1;
        }
      }
    }
    return combineMask(existing, incoming, mode);
  }

  const visited = new Uint8Array(width * height);
  const stack: number[] = [sx, sy];
  visited[sy * width + sx] = 1;

  while (stack.length > 0) {
    const cy = stack.pop()!;
    const cx = stack.pop()!;
    incoming.mask[cy * width + cx] = 1;

    const neighbors = [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (!inBounds(width, height, nx, ny)) continue;
      const idx = ny * width + nx;
      if (visited[idx]) continue;
      if (colorsWithinTolerance(getPixel(buf, width, height, nx, ny), target, tolerance)) {
        visited[idx] = 1;
        stack.push(nx, ny);
      }
    }
  }

  return combineMask(existing, incoming, mode);
}

export function clearSelectedPixels(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  selection: SelectionMask | null,
  originX = 0,
  originY = 0,
): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isSelected(selection, originX + x, originY + y)) {
        const idx = (y * width + x) * 4;
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
      }
    }
  }
}

export function extractSelectedBuffer(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  selection: SelectionMask | null,
  originX = 0,
  originY = 0,
): { rect: Rect; data: Uint8ClampedArray } | null {
  const bounds = selection ? getSelectionBounds(selection) : { x: originX, y: originY, width, height };
  if (!bounds) return null;
  const out = createBuffer(bounds.width, bounds.height);
  for (let y = 0; y < bounds.height; y++) {
    for (let x = 0; x < bounds.width; x++) {
      const cx = bounds.x + x;
      const cy = bounds.y + y;
      if (selection && !isSelected(selection, cx, cy)) continue;
      const lx = cx - originX;
      const ly = cy - originY;
      if (lx < 0 || ly < 0 || lx >= width || ly >= height) continue;
      const srcIdx = (ly * width + lx) * 4;
      const dstIdx = (y * bounds.width + x) * 4;
      out[dstIdx] = buf[srcIdx];
      out[dstIdx + 1] = buf[srcIdx + 1];
      out[dstIdx + 2] = buf[srcIdx + 2];
      out[dstIdx + 3] = buf[srcIdx + 3];
    }
  }
  return { rect: bounds, data: out };
}
