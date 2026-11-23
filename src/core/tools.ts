import type { BrushConfig, Point, RGBA, SelectionMask } from './types.js';
import { clampByte, colorsWithinTolerance, parseColor } from './color.js';
import {
  expandSymmetry,
  filterPixelPerfect,
  getBrushOffsets,
  rasterizeEllipse,
  rasterizePolyline,
  rasterizeRect,
} from './brush.js';
import { blendPixelOver, getPixel, inBounds, setPixel } from './pixel-buffer.js';
import { isSelected } from './selection.js';

export const DEFAULT_BRUSH: BrushConfig = {
  shape: 'square',
  size: 1,
  opacity: 255,
  pixelPerfect: false,
  symmetryX: false,
  symmetryY: false,
};

function resolveEffectiveColor(color: RGBA, brushOpacity: number): RGBA {
  const a = clampByte((color.a * clampByte(brushOpacity)) / 255);
  return { r: color.r, g: color.g, b: color.b, a };
}

/**
 * Paints a set of stroke center points onto `buf` with brush stamp, opacity, symmetry, and selection clipping.
 * Uses a visited mask so semi-transparent strokes don't double-darken overlapping brush stamps within one stroke.
 */
export function paintPointsWithBrush(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  centers: Point[],
  color: string | RGBA,
  brushPartial: Partial<BrushConfig> = {},
  selection: SelectionMask | null = null,
  erase = false,
): number {
  const brush: BrushConfig = { ...DEFAULT_BRUSH, ...brushPartial };
  const offsets = getBrushOffsets(brush.shape, brush.size);
  const parsed = parseColor(color);
  const effective = erase ? { r: 0, g: 0, b: 0, a: 0 } : resolveEffectiveColor(parsed, brush.opacity);
  const visited = new Uint8Array(width * height);
  let changed = 0;

  for (const rawPt of centers) {
    const symPts = expandSymmetry(rawPt, width, height, brush.symmetryX, brush.symmetryY);
    for (const pt of symPts) {
      for (const off of offsets) {
        const px = Math.round(pt.x + off.x);
        const py = Math.round(pt.y + off.y);
        if (!inBounds(width, height, px, py)) continue;
        if (!isSelected(selection, px, py)) continue;
        const idx = py * width + px;
        if (visited[idx]) continue;
        visited[idx] = 1;

        if (erase) {
          if (brush.opacity >= 255) {
            setPixel(buf, width, height, px, py, { r: 0, g: 0, b: 0, a: 0 });
          } else {
            const pOff = idx * 4;
            const factor = 1 - clampByte(brush.opacity) / 255;
            buf[pOff + 3] = clampByte(buf[pOff + 3] * factor);
            if (buf[pOff + 3] === 0) {
              buf[pOff] = 0;
              buf[pOff + 1] = 0;
              buf[pOff + 2] = 0;
            }
          }
        } else {
          blendPixelOver(buf, width, height, px, py, effective, false);
        }
        changed++;
      }
    }
  }
  return changed;
}

export function paintStroke(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  points: Point[],
  color: string | RGBA,
  brushPartial: Partial<BrushConfig> = {},
  selection: SelectionMask | null = null,
  erase = false,
): number {
  const brush: BrushConfig = { ...DEFAULT_BRUSH, ...brushPartial };
  let raster = rasterizePolyline(points);
  if (brush.pixelPerfect && brush.size === 1) {
    raster = filterPixelPerfect(raster);
  }
  return paintPointsWithBrush(buf, width, height, raster, color, brush, selection, erase);
}

export function paintLine(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string | RGBA,
  brushPartial: Partial<BrushConfig> = {},
  selection: SelectionMask | null = null,
  erase = false,
): number {
  const pts = rasterizePolyline([
    { x: x0, y: y0 },
    { x: x1, y: y1 },
  ]);
  return paintPointsWithBrush(buf, width, height, pts, color, brushPartial, selection, erase);
}

export function paintRect(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  rectWidth: number,
  rectHeight: number,
  color: string | RGBA,
  filled = false,
  brushPartial: Partial<BrushConfig> = {},
  selection: SelectionMask | null = null,
  erase = false,
): number {
  if (rectWidth <= 0 || rectHeight <= 0) return 0;
  const x1 = x + rectWidth - 1;
  const y1 = y + rectHeight - 1;
  const pts = rasterizeRect(x, y, x1, y1, filled);
  const brush: Partial<BrushConfig> = filled ? { ...brushPartial, size: 1, shape: 'square' } : brushPartial;
  return paintPointsWithBrush(buf, width, height, pts, color, brush, selection, erase);
}

export function paintEllipse(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  rectWidth: number,
  rectHeight: number,
  color: string | RGBA,
  filled = false,
  brushPartial: Partial<BrushConfig> = {},
  selection: SelectionMask | null = null,
  erase = false,
): number {
  if (rectWidth <= 0 || rectHeight <= 0) return 0;
  const x1 = x + rectWidth - 1;
  const y1 = y + rectHeight - 1;
  const pts = rasterizeEllipse(x, y, x1, y1, filled);
  const brush: Partial<BrushConfig> = filled ? { ...brushPartial, size: 1, shape: 'square' } : brushPartial;
  return paintPointsWithBrush(buf, width, height, pts, color, brush, selection, erase);
}

export function floodFill(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  color: string | RGBA,
  tolerance = 0,
  contiguous = true,
  selection: SelectionMask | null = null,
): number {
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (!inBounds(width, height, sx, sy)) return 0;
  if (!isSelected(selection, sx, sy)) return 0;

  const fillCol = parseColor(color);
  const targetCol = getPixel(buf, width, height, sx, sy);

  if (
    targetCol.r === fillCol.r &&
    targetCol.g === fillCol.g &&
    targetCol.b === fillCol.b &&
    targetCol.a === fillCol.a
  ) {
    return 0;
  }

  let changed = 0;

  if (!contiguous) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!isSelected(selection, x, y)) continue;
        const cur = getPixel(buf, width, height, x, y);
        if (colorsWithinTolerance(cur, targetCol, tolerance)) {
          setPixel(buf, width, height, x, y, fillCol);
          changed++;
        }
      }
    }
    return changed;
  }

  const visited = new Uint8Array(width * height);
  const stack: number[] = [sx, sy];
  visited[sy * width + sx] = 1;

  while (stack.length > 0) {
    const cy = stack.pop()!;
    const cx = stack.pop()!;
    setPixel(buf, width, height, cx, cy, fillCol);
    changed++;

    const neighbors = [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (!inBounds(width, height, nx, ny)) continue;
      if (!isSelected(selection, nx, ny)) continue;
      const idx = ny * width + nx;
      if (visited[idx]) continue;
      const cur = getPixel(buf, width, height, nx, ny);
      if (colorsWithinTolerance(cur, targetCol, tolerance)) {
        visited[idx] = 1;
        stack.push(nx, ny);
      }
    }
  }

  return changed;
}

export function setPixelsBatch(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  pixels: Array<{ x: number; y: number; color: string | RGBA }>,
  selection: SelectionMask | null = null,
  blend = false,
): number {
  let changed = 0;
  for (const p of pixels) {
    const ix = Math.floor(p.x);
    const iy = Math.floor(p.y);
    if (!inBounds(width, height, ix, iy)) continue;
    if (!isSelected(selection, ix, iy)) continue;
    const col = parseColor(p.color);
    if (blend) {
      blendPixelOver(buf, width, height, ix, iy, col, false);
    } else {
      setPixel(buf, width, height, ix, iy, col);
    }
    changed++;
  }
  return changed;
}
