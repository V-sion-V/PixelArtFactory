import type { BrushShape, Point } from './types.js';

/**
 * Generates integer pixel offsets centered around (0, 0) for a given brush shape and size.
 */
export function getBrushOffsets(shape: BrushShape, size: number): Point[] {
  const s = Math.max(1, Math.min(64, Math.round(size)));
  if (s === 1) return [{ x: 0, y: 0 }];

  const offsets: Point[] = [];
  const start = -Math.floor((s - 1) / 2);
  const end = start + s - 1;
  const center = (start + end) / 2;
  const radius = s / 2;

  switch (shape) {
    case 'square': {
      for (let y = start; y <= end; y++) {
        for (let x = start; x <= end; x++) {
          offsets.push({ x, y });
        }
      }
      break;
    }
    case 'circle': {
      if (s === 2) {
        for (let y = start; y <= end; y++) {
          for (let x = start; x <= end; x++) offsets.push({ x, y });
        }
        break;
      }
      const effR = radius - 0.15;
      const rSq = effR * effR;
      for (let y = start; y <= end; y++) {
        for (let x = start; x <= end; x++) {
          const dx = x - center;
          const dy = y - center;
          if (dx * dx + dy * dy <= rSq) {
            offsets.push({ x, y });
          }
        }
      }
      if (offsets.length === 0) offsets.push({ x: 0, y: 0 });
      break;
    }
    case 'diamond': {
      const maxDist = (s - 1) / 2 + 0.001;
      for (let y = start; y <= end; y++) {
        for (let x = start; x <= end; x++) {
          if (Math.abs(x - center) + Math.abs(y - center) <= maxDist) {
            offsets.push({ x, y });
          }
        }
      }
      if (offsets.length === 0) offsets.push({ x: 0, y: 0 });
      break;
    }
    case 'hline': {
      for (let x = start; x <= end; x++) {
        offsets.push({ x, y: 0 });
      }
      break;
    }
    case 'vline': {
      for (let y = start; y <= end; y++) {
        offsets.push({ x: 0, y });
      }
      break;
    }
    case 'diag-right': {
      // Bottom-left to top-right `/`
      for (let i = 0; i < s; i++) {
        offsets.push({ x: start + i, y: end - i });
      }
      break;
    }
    case 'diag-left': {
      // Top-left to bottom-right `\`
      for (let i = 0; i < s; i++) {
        offsets.push({ x: start + i, y: start + i });
      }
      break;
    }
  }
  return offsets;
}

export function bresenhamLine(x0: number, y0: number, x1: number, y1: number): Point[] {
  let cx = Math.round(x0);
  let cy = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);

  const points: Point[] = [];
  const dx = Math.abs(tx - cx);
  const dy = Math.abs(ty - cy);
  const sx = cx < tx ? 1 : -1;
  const sy = cy < ty ? 1 : -1;
  let err = dx - dy;

  while (true) {
    points.push({ x: cx, y: cy });
    if (cx === tx && cy === ty) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
  return points;
}

/**
 * Expands a polyline into contiguous 1px Bresenham points.
 */
export function rasterizePolyline(points: Point[]): Point[] {
  if (points.length === 0) return [];
  if (points.length === 1) {
    return [{ x: Math.round(points[0].x), y: Math.round(points[0].y) }];
  }
  const out: Point[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const seg = bresenhamLine(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
    for (let j = 0; j < seg.length; j++) {
      if (out.length > 0) {
        const last = out[out.length - 1];
        if (last.x === seg[j].x && last.y === seg[j].y) continue;
      }
      out.push(seg[j]);
    }
  }
  return out;
}

/**
 * Aseprite-style pixel-perfect filter: removes L-shaped double corners on 1px freehand strokes.
 */
export function filterPixelPerfect(points: Point[]): Point[] {
  if (points.length < 3) return points;
  const out: Point[] = [points[0]];
  let i = 1;
  while (i < points.length) {
    if (i + 1 < points.length) {
      const prev = out[out.length - 1];
      const curr = points[i];
      const next = points[i + 1];
      const isCorner =
        (prev.x === curr.x || prev.y === curr.y) &&
        (next.x === curr.x || next.y === curr.y) &&
        prev.x !== next.x &&
        prev.y !== next.y &&
        Math.abs(prev.x - next.x) === 1 &&
        Math.abs(prev.y - next.y) === 1;
      if (isCorner) {
        // Skip curr, keep next
        i++;
        continue;
      }
    }
    out.push(points[i]);
    i++;
  }
  return out;
}

export function rasterizeRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  filled: boolean,
): Point[] {
  const minX = Math.round(Math.min(x0, x1));
  const maxX = Math.round(Math.max(x0, x1));
  const minY = Math.round(Math.min(y0, y1));
  const maxY = Math.round(Math.max(y0, y1));
  const pts: Point[] = [];

  if (filled) {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        pts.push({ x, y });
      }
    }
    return pts;
  }

  for (let x = minX; x <= maxX; x++) {
    pts.push({ x, y: minY });
    if (maxY !== minY) pts.push({ x, y: maxY });
  }
  for (let y = minY + 1; y < maxY; y++) {
    pts.push({ x: minX, y });
    if (maxX !== minX) pts.push({ x: maxX, y });
  }
  return pts;
}

/**
 * Pixel-accurate ellipse inside bounding box [x0..x1] x [y0..y1].
 */
export function rasterizeEllipse(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  filled: boolean,
): Point[] {
  let lx = Math.round(Math.min(x0, x1));
  let rx = Math.round(Math.max(x0, x1));
  let ty = Math.round(Math.min(y0, y1));
  let by = Math.round(Math.max(y0, y1));

  if (lx === rx && ty === by) return [{ x: lx, y: ty }];
  if (lx === rx || ty === by) return rasterizeRect(lx, ty, rx, by, true);

  const pts: Point[] = [];
  const seen = new Set<string>();
  const add = (x: number, y: number) => {
    const k = `${x},${y}`;
    if (!seen.has(k)) {
      seen.add(k);
      pts.push({ x, y });
    }
  };

  if (filled) {
    const cx = (lx + rx) / 2;
    const cy = (ty + by) / 2;
    const rxRad = (rx - lx + 1) / 2;
    const ryRad = (by - ty + 1) / 2;
    for (let y = ty; y <= by; y++) {
      for (let x = lx; x <= rx; x++) {
        const nx = (x - cx) / rxRad;
        const ny = (y - cy) / ryRad;
        if (nx * nx + ny * ny <= 1.0) {
          add(x, y);
        }
      }
    }
    return pts;
  }

  // Zingl's integer Bresenham ellipse algorithm for crisp pixel-art outlines
  let a = Math.abs(rx - lx);
  let b = Math.abs(by - ty);
  let b1 = b & 1;
  let dx = 4 * (1 - a) * b * b;
  let dy = 4 * (b1 + 1) * a * a;
  let err = dx + dy + b1 * a * a;

  let y0p = ty + Math.floor((b + 1) / 2);
  let y1p = y0p - b1;
  let x0p = lx;
  let x1p = rx;
  a *= 8 * a;
  b1 = 8 * b * b;

  do {
    add(x1p, y0p);
    add(x0p, y0p);
    add(x0p, y1p);
    add(x1p, y1p);
    const e2 = 2 * err;
    if (e2 <= dy) {
      y0p++;
      y1p--;
      err += dy += a;
    }
    if (e2 >= dx || 2 * err > dy) {
      x0p++;
      x1p--;
      err += dx += b1;
    }
  } while (x0p <= x1p);

  while (y0p - y1p < b) {
    add(x0p - 1, y0p);
    add(x1p + 1, y0p++);
    add(x0p - 1, y1p);
    add(x1p + 1, y1p--);
  }

  return pts;
}

export function expandSymmetry(
  point: Point,
  width: number,
  height: number,
  symmetryX?: boolean,
  symmetryY?: boolean,
): Point[] {
  const out: Point[] = [point];
  const mx = width - 1 - point.x;
  const my = height - 1 - point.y;
  if (symmetryX && mx !== point.x) {
    out.push({ x: mx, y: point.y });
  }
  if (symmetryY && my !== point.y) {
    out.push({ x: point.x, y: my });
  }
  if (symmetryX && symmetryY && (mx !== point.x || my !== point.y)) {
    out.push({ x: mx, y: my });
  }
  return out;
}
