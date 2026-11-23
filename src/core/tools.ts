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

export interface TargetSurface {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  originX?: number;
  originY?: number;
  canvasWidth?: number;
  canvasHeight?: number;
}

function resolveEffectiveColor(color: RGBA, brushOpacity: number): RGBA {
  const a = clampByte((color.a * clampByte(brushOpacity)) / 255);
  return { r: color.r, g: color.g, b: color.b, a };
}

/**
 * Paints stroke center points (in canvas coordinates) onto a positioned buffer.
 */
export function paintPointsWithBrush(
  buf: Uint8ClampedArray,
  bufWidth: number,
  bufHeight: number,
  centers: Point[],
  color: string | RGBA,
  brushPartial: Partial<BrushConfig> = {},
  selection: SelectionMask | null = null,
  erase = false,
  originX = 0,
  originY = 0,
  canvasWidth = bufWidth,
  canvasHeight = bufHeight,
): number {
  const brush: BrushConfig = { ...DEFAULT_BRUSH, ...brushPartial };
  const offsets = getBrushOffsets(brush.shape, brush.size);
  const parsed = parseColor(color);
  const effective = erase ? { r: 0, g: 0, b: 0, a: 0 } : resolveEffectiveColor(parsed, brush.opacity);
  const visited = new Uint8Array(bufWidth * bufHeight);
  let changed = 0;

  for (const rawPt of centers) {
    const symPts = expandSymmetry(rawPt, canvasWidth, canvasHeight, brush.symmetryX, brush.symmetryY);
    for (const pt of symPts) {
      for (const off of offsets) {
        const cx = Math.round(pt.x + off.x);
        const cy = Math.round(pt.y + off.y);
        if (!isSelected(selection, cx, cy)) continue;
        const lx = cx - originX;
        const ly = cy - originY;
        if (!inBounds(bufWidth, bufHeight, lx, ly)) continue;
        const idx = ly * bufWidth + lx;
        if (visited[idx]) continue;
        visited[idx] = 1;

        if (erase) {
          if (brush.opacity >= 255) {
            setPixel(buf, bufWidth, bufHeight, lx, ly, { r: 0, g: 0, b: 0, a: 0 });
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
          blendPixelOver(buf, bufWidth, bufHeight, lx, ly, effective, false);
        }
        changed++;
      }
    }
  }
  return changed;
}

export function paintStroke(
  buf: Uint8ClampedArray,
  bufWidth: number,
  bufHeight: number,
  points: Point[],
  color: string | RGBA,
  brushPartial: Partial<BrushConfig> = {},
  selection: SelectionMask | null = null,
  erase = false,
  originX = 0,
  originY = 0,
  canvasWidth = bufWidth,
  canvasHeight = bufHeight,
): number {
  const brush: BrushConfig = { ...DEFAULT_BRUSH, ...brushPartial };
  let raster = rasterizePolyline(points);
  if (brush.pixelPerfect && brush.size === 1) {
    raster = filterPixelPerfect(raster);
  }
  return paintPointsWithBrush(
    buf,
    bufWidth,
    bufHeight,
    raster,
    color,
    brush,
    selection,
    erase,
    originX,
    originY,
    canvasWidth,
    canvasHeight,
  );
}

export function paintLine(
  buf: Uint8ClampedArray,
  bufWidth: number,
  bufHeight: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string | RGBA,
  brushPartial: Partial<BrushConfig> = {},
  selection: SelectionMask | null = null,
  erase = false,
  originX = 0,
  originY = 0,
  canvasWidth = bufWidth,
  canvasHeight = bufHeight,
): number {
  const pts = rasterizePolyline([
    { x: x0, y: y0 },
    { x: x1, y: y1 },
  ]);
  return paintPointsWithBrush(
    buf,
    bufWidth,
    bufHeight,
    pts,
    color,
    brushPartial,
    selection,
    erase,
    originX,
    originY,
    canvasWidth,
    canvasHeight,
  );
}

export function paintRect(
  buf: Uint8ClampedArray,
  bufWidth: number,
  bufHeight: number,
  x: number,
  y: number,
  rectWidth: number,
  rectHeight: number,
  color: string | RGBA,
  filled = false,
  brushPartial: Partial<BrushConfig> = {},
  selection: SelectionMask | null = null,
  erase = false,
  originX = 0,
  originY = 0,
  canvasWidth = bufWidth,
  canvasHeight = bufHeight,
): number {
  if (rectWidth <= 0 || rectHeight <= 0) return 0;
  const x1 = x + rectWidth - 1;
  const y1 = y + rectHeight - 1;
  const pts = rasterizeRect(x, y, x1, y1, filled);
  const brush: Partial<BrushConfig> = filled ? { ...brushPartial, size: 1, shape: 'square' } : brushPartial;
  return paintPointsWithBrush(
    buf,
    bufWidth,
    bufHeight,
    pts,
    color,
    brush,
    selection,
    erase,
    originX,
    originY,
    canvasWidth,
    canvasHeight,
  );
}

export function paintEllipse(
  buf: Uint8ClampedArray,
  bufWidth: number,
  bufHeight: number,
  x: number,
  y: number,
  rectWidth: number,
  rectHeight: number,
  color: string | RGBA,
  filled = false,
  brushPartial: Partial<BrushConfig> = {},
  selection: SelectionMask | null = null,
  erase = false,
  originX = 0,
  originY = 0,
  canvasWidth = bufWidth,
  canvasHeight = bufHeight,
): number {
  if (rectWidth <= 0 || rectHeight <= 0) return 0;
  const x1 = x + rectWidth - 1;
  const y1 = y + rectHeight - 1;
  const pts = rasterizeEllipse(x, y, x1, y1, filled);
  const brush: Partial<BrushConfig> = filled ? { ...brushPartial, size: 1, shape: 'square' } : brushPartial;
  return paintPointsWithBrush(
    buf,
    bufWidth,
    bufHeight,
    pts,
    color,
    brush,
    selection,
    erase,
    originX,
    originY,
    canvasWidth,
    canvasHeight,
  );
}

export function floodFill(
  buf: Uint8ClampedArray,
  bufWidth: number,
  bufHeight: number,
  startX: number,
  startY: number,
  color: string | RGBA,
  tolerance = 0,
  contiguous = true,
  selection: SelectionMask | null = null,
  originX = 0,
  originY = 0,
  canvasWidth = bufWidth,
  canvasHeight = bufHeight,
): number {
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (!inBounds(canvasWidth, canvasHeight, sx, sy)) return 0;
  if (!isSelected(selection, sx, sy)) return 0;

  const fillCol = parseColor(color);
  const targetCol = getPixel(buf, bufWidth, bufHeight, sx - originX, sy - originY);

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
    for (let y = 0; y < canvasHeight; y++) {
      for (let x = 0; x < canvasWidth; x++) {
        if (!isSelected(selection, x, y)) continue;
        const lx = x - originX;
        const ly = y - originY;
        if (!inBounds(bufWidth, bufHeight, lx, ly)) continue;
        const cur = getPixel(buf, bufWidth, bufHeight, lx, ly);
        if (colorsWithinTolerance(cur, targetCol, tolerance)) {
          setPixel(buf, bufWidth, bufHeight, lx, ly, fillCol);
          changed++;
        }
      }
    }
    return changed;
  }

  const visited = new Uint8Array(canvasWidth * canvasHeight);
  const stack: number[] = [sx, sy];
  visited[sy * canvasWidth + sx] = 1;

  while (stack.length > 0) {
    const cy = stack.pop()!;
    const cx = stack.pop()!;
    const lx = cx - originX;
    const ly = cy - originY;
    if (inBounds(bufWidth, bufHeight, lx, ly)) {
      setPixel(buf, bufWidth, bufHeight, lx, ly, fillCol);
      changed++;
    }

    const neighbors = [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (!inBounds(canvasWidth, canvasHeight, nx, ny)) continue;
      if (!isSelected(selection, nx, ny)) continue;
      const idx = ny * canvasWidth + nx;
      if (visited[idx]) continue;
      const cur = getPixel(buf, bufWidth, bufHeight, nx - originX, ny - originY);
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
  bufWidth: number,
  bufHeight: number,
  pixels: Array<{ x: number; y: number; color: string | RGBA }>,
  selection: SelectionMask | null = null,
  blend = false,
  originX = 0,
  originY = 0,
): number {
  let changed = 0;
  for (const p of pixels) {
    const cx = Math.floor(p.x);
    const cy = Math.floor(p.y);
    if (!isSelected(selection, cx, cy)) continue;
    const lx = cx - originX;
    const ly = cy - originY;
    if (!inBounds(bufWidth, bufHeight, lx, ly)) continue;
    const col = parseColor(p.color);
    if (blend) {
      blendPixelOver(buf, bufWidth, bufHeight, lx, ly, col, false);
    } else {
      setPixel(buf, bufWidth, bufHeight, lx, ly, col);
    }
    changed++;
  }
  return changed;
}
