import type { CelBuffer, CelRef, RGBA, Rect } from './types.js';
import { clampByte } from './color.js';

export function createBuffer(width: number, height: number, fill?: RGBA): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  if (fill && fill.a > 0) {
    for (let i = 0; i < buf.length; i += 4) {
      buf[i] = fill.r;
      buf[i + 1] = fill.g;
      buf[i + 2] = fill.b;
      buf[i + 3] = fill.a;
    }
  }
  return buf;
}

export function createCelBuffer(width: number, height: number, fill?: RGBA): CelBuffer {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  return {
    width: w,
    height: h,
    data: createBuffer(w, h, fill),
  };
}

export function cloneBuffer(buf: Uint8ClampedArray): Uint8ClampedArray {
  return new Uint8ClampedArray(buf);
}

export function cloneCelBuffer(buf: CelBuffer): CelBuffer {
  return {
    width: buf.width,
    height: buf.height,
    data: cloneBuffer(buf.data),
  };
}

/**
 * Expands `buf` in-place so that at `cel.x, cel.y` it covers `targetRect` (in canvas coordinates)
 * without losing any existing pixels (including pixels outside the canvas).
 * Updates `x, y` on `cel` and any sibling `linkedCels` sharing the same buffer.
 */
export function expandCelBufferToCover(
  cel: CelRef,
  buf: CelBuffer,
  targetRect: Rect,
  linkedCels: CelRef[] = [cel],
): void {
  const curMinX = cel.x;
  const curMinY = cel.y;
  const curMaxX = cel.x + buf.width;
  const curMaxY = cel.y + buf.height;

  const newMinX = Math.min(curMinX, Math.floor(targetRect.x));
  const newMinY = Math.min(curMinY, Math.floor(targetRect.y));
  const newMaxX = Math.max(curMaxX, Math.ceil(targetRect.x + targetRect.width));
  const newMaxY = Math.max(curMaxY, Math.ceil(targetRect.y + targetRect.height));

  if (newMinX === curMinX && newMinY === curMinY && newMaxX === curMaxX && newMaxY === curMaxY) {
    return;
  }

  const newW = Math.max(1, newMaxX - newMinX);
  const newH = Math.max(1, newMaxY - newMinY);
  const next = createBuffer(newW, newH);
  const offsetX = curMinX - newMinX;
  const offsetY = curMinY - newMinY;

  for (let y = 0; y < buf.height; y++) {
    const srcRowStart = y * buf.width * 4;
    const dstRowStart = ((y + offsetY) * newW + offsetX) * 4;
    next.set(buf.data.subarray(srcRowStart, srcRowStart + buf.width * 4), dstRowStart);
  }

  buf.width = newW;
  buf.height = newH;
  buf.data = next;

  const dx = newMinX - curMinX;
  const dy = newMinY - curMinY;
  if (dx !== 0 || dy !== 0) {
    for (const c of linkedCels) {
      c.x += dx;
      c.y += dy;
    }
  }
}

export function inBounds(width: number, height: number, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < width && y < height;
}

export function getPixel(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
): RGBA {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (!inBounds(width, height, ix, iy)) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  const idx = (iy * width + ix) * 4;
  return {
    r: buf[idx],
    g: buf[idx + 1],
    b: buf[idx + 2],
    a: buf[idx + 3],
  };
}

export function setPixel(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  color: RGBA,
): void {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (!inBounds(width, height, ix, iy)) return;
  const idx = (iy * width + ix) * 4;
  buf[idx] = color.r;
  buf[idx + 1] = color.g;
  buf[idx + 2] = color.b;
  buf[idx + 3] = color.a;
}

export function blendPixelOver(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  src: RGBA,
  replace = false,
): void {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (!inBounds(width, height, ix, iy)) return;
  const idx = (iy * width + ix) * 4;

  if (replace || src.a === 255) {
    buf[idx] = src.r;
    buf[idx + 1] = src.g;
    buf[idx + 2] = src.b;
    buf[idx + 3] = src.a;
    return;
  }
  if (src.a === 0) return;

  const sa = src.a / 255;
  const da = buf[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) {
    buf[idx] = 0;
    buf[idx + 1] = 0;
    buf[idx + 2] = 0;
    buf[idx + 3] = 0;
    return;
  }
  buf[idx] = clampByte((src.r * sa + buf[idx] * da * (1 - sa)) / outA);
  buf[idx + 1] = clampByte((src.g * sa + buf[idx + 1] * da * (1 - sa)) / outA);
  buf[idx + 2] = clampByte((src.b * sa + buf[idx + 2] * da * (1 - sa)) / outA);
  buf[idx + 3] = clampByte(outA * 255);
}

export function isBufferEmpty(buf: Uint8ClampedArray): boolean {
  for (let i = 3; i < buf.length; i += 4) {
    if (buf[i] !== 0) return false;
  }
  return true;
}

export function getBufferBounds(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
): Rect | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (buf[(y * width + x) * 4 + 3] > 0) {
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

/**
 * Returns a canvas-sized (canvasW x canvasH) RGBA snapshot of a positioned CelBuffer (clipped to canvas).
 */
export function renderCelToCanvasBuffer(
  cel: CelRef,
  buf: CelBuffer,
  canvasW: number,
  canvasH: number,
): Uint8ClampedArray {
  const out = createBuffer(canvasW, canvasH);
  const x0 = Math.max(0, cel.x);
  const y0 = Math.max(0, cel.y);
  const x1 = Math.min(canvasW, cel.x + buf.width);
  const y1 = Math.min(canvasH, cel.y + buf.height);
  for (let cy = y0; cy < y1; cy++) {
    const sy = cy - cel.y;
    for (let cx = x0; cx < x1; cx++) {
      const sx = cx - cel.x;
      const sIdx = (sy * buf.width + sx) * 4;
      const dIdx = (cy * canvasW + cx) * 4;
      out[dIdx] = buf.data[sIdx];
      out[dIdx + 1] = buf.data[sIdx + 1];
      out[dIdx + 2] = buf.data[sIdx + 2];
      out[dIdx + 3] = buf.data[sIdx + 3];
    }
  }
  return out;
}

// Pure JS Base64 encoder/decoder (works identically in browser & Node without globals)
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = new Uint8Array(256).fill(255);
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(triple >> 18) & 63];
    out += B64_CHARS[(triple >> 12) & 63];
    out += i + 1 < len ? B64_CHARS[(triple >> 6) & 63] : '=';
    out += i + 2 < len ? B64_CHARS[triple & 63] : '=';
  }
  return out;
}

export function base64ToUint8(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const len = clean.length;
  if (len === 0) return new Uint8Array(0);
  let pad = 0;
  if (clean.endsWith('==')) pad = 2;
  else if (clean.endsWith('=')) pad = 1;
  const outLen = (len * 3) / 4 - pad;
  const out = new Uint8Array(outLen);
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const c0 = B64_LOOKUP[clean.charCodeAt(i)];
    const c1 = B64_LOOKUP[clean.charCodeAt(i + 1)];
    const c2 = i + 2 < len && clean[i + 2] !== '=' ? B64_LOOKUP[clean.charCodeAt(i + 2)] : 0;
    const c3 = i + 3 < len && clean[i + 3] !== '=' ? B64_LOOKUP[clean.charCodeAt(i + 3)] : 0;
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (p < outLen) out[p++] = (triple >> 16) & 255;
    if (p < outLen) out[p++] = (triple >> 8) & 255;
    if (p < outLen) out[p++] = triple & 255;
  }
  return out;
}

/**
 * Compact pixel-level RLE encoder: [runLenHi, runLenLo, r, g, b, a] per run (max run 65535).
 */
export function encodeBufferRLE(buf: Uint8ClampedArray): string {
  const pixelCount = buf.length / 4;
  if (pixelCount === 0) return '';
  const chunks: number[] = [];
  let i = 0;
  while (i < pixelCount) {
    const off = i * 4;
    const r = buf[off];
    const g = buf[off + 1];
    const b = buf[off + 2];
    const a = buf[off + 3];
    let run = 1;
    while (i + run < pixelCount && run < 65535) {
      const noff = (i + run) * 4;
      if (
        buf[noff] === r &&
        buf[noff + 1] === g &&
        buf[noff + 2] === b &&
        buf[noff + 3] === a
      ) {
        run++;
      } else {
        break;
      }
    }
    chunks.push((run >> 8) & 255, run & 255, r, g, b, a);
    i += run;
  }
  return uint8ToBase64(new Uint8Array(chunks));
}

export function decodeBufferRLE(encoded: string, expectedBytes: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(expectedBytes);
  if (!encoded) return out;
  const raw = base64ToUint8(encoded);
  let outOffset = 0;
  for (let i = 0; i + 5 < raw.length; i += 6) {
    const run = (raw[i] << 8) | raw[i + 1];
    const r = raw[i + 2];
    const g = raw[i + 3];
    const b = raw[i + 4];
    const a = raw[i + 5];
    for (let k = 0; k < run && outOffset + 3 < expectedBytes; k++) {
      out[outOffset++] = r;
      out[outOffset++] = g;
      out[outOffset++] = b;
      out[outOffset++] = a;
    }
  }
  return out;
}
