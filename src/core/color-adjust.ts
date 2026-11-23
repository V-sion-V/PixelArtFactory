import type { RGBA, SelectionMask } from './types.js';
import { clampByte, colorsWithinTolerance, hslToRgb, parseColor, rgbToHsl } from './color.js';
import { isSelected } from './selection.js';
import { cloneBuffer } from './pixel-buffer.js';

export function adjustHSLBuffer(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  options: { hue?: number; saturation?: number; lightness?: number },
  selection: SelectionMask | null = null,
  originX = 0,
  originY = 0,
): void {
  const dH = options.hue ?? 0;
  const dS = options.saturation ?? 0;
  const dL = options.lightness ?? 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isSelected(selection, originX + x, originY + y)) continue;
      const idx = (y * width + x) * 4;
      if (buf[idx + 3] === 0) continue;
      const hsl = rgbToHsl(buf[idx], buf[idx + 1], buf[idx + 2]);
      const rgb = hslToRgb(
        hsl.h + dH,
        Math.max(0, Math.min(100, hsl.s + dS)),
        Math.max(0, Math.min(100, hsl.l + dL)),
      );
      buf[idx] = rgb.r;
      buf[idx + 1] = rgb.g;
      buf[idx + 2] = rgb.b;
    }
  }
}

export function adjustBrightnessContrastBuffer(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  options: { brightness?: number; contrast?: number },
  selection: SelectionMask | null = null,
  originX = 0,
  originY = 0,
): void {
  const brightness = options.brightness ?? 0;
  const contrast = options.contrast ?? 0;
  const bOffset = (brightness / 100) * 255;
  const cVal = (contrast / 100) * 255;
  const factor = (259 * (cVal + 255)) / (255 * (259 - cVal));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isSelected(selection, originX + x, originY + y)) continue;
      const idx = (y * width + x) * 4;
      if (buf[idx + 3] === 0) continue;
      buf[idx] = clampByte(factor * (buf[idx] + bOffset - 128) + 128);
      buf[idx + 1] = clampByte(factor * (buf[idx + 1] + bOffset - 128) + 128);
      buf[idx + 2] = clampByte(factor * (buf[idx + 2] + bOffset - 128) + 128);
    }
  }
}

export function invertBufferColors(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  selection: SelectionMask | null = null,
  originX = 0,
  originY = 0,
): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isSelected(selection, originX + x, originY + y)) continue;
      const idx = (y * width + x) * 4;
      if (buf[idx + 3] === 0) continue;
      buf[idx] = 255 - buf[idx];
      buf[idx + 1] = 255 - buf[idx + 1];
      buf[idx + 2] = 255 - buf[idx + 2];
    }
  }
}

export function grayscaleBufferColors(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  selection: SelectionMask | null = null,
  originX = 0,
  originY = 0,
): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isSelected(selection, originX + x, originY + y)) continue;
      const idx = (y * width + x) * 4;
      if (buf[idx + 3] === 0) continue;
      const lum = clampByte(0.299 * buf[idx] + 0.587 * buf[idx + 1] + 0.114 * buf[idx + 2]);
      buf[idx] = lum;
      buf[idx + 1] = lum;
      buf[idx + 2] = lum;
    }
  }
}

export function replaceBufferColor(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  fromColor: string | RGBA,
  toColor: string | RGBA,
  tolerance = 0,
  selection: SelectionMask | null = null,
  originX = 0,
  originY = 0,
): number {
  const from = parseColor(fromColor);
  const to = parseColor(toColor);
  let replaced = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isSelected(selection, originX + x, originY + y)) continue;
      const idx = (y * width + x) * 4;
      const cur: RGBA = {
        r: buf[idx],
        g: buf[idx + 1],
        b: buf[idx + 2],
        a: buf[idx + 3],
      };
      if (colorsWithinTolerance(cur, from, tolerance)) {
        buf[idx] = to.r;
        buf[idx + 1] = to.g;
        buf[idx + 2] = to.b;
        buf[idx + 3] = to.a;
        replaced++;
      }
    }
  }
  return replaced;
}

export type OutlineMode = '4-way' | '8-way' | 'inside';

export function applyOutlineBuffer(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  color: string | RGBA,
  mode: OutlineMode = '4-way',
  selection: SelectionMask | null = null,
  originX = 0,
  originY = 0,
): number {
  const col = parseColor(color);
  const src = cloneBuffer(buf);
  const dirs4 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const dirs8 = [
    ...dirs4,
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  const dirs = mode === '8-way' ? dirs8 : dirs4;
  let changed = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isSelected(selection, originX + x, originY + y)) continue;
      const idx = (y * width + x) * 4;
      const isOpaque = src[idx + 3] > 0;

      if (mode === 'inside') {
        if (!isOpaque) continue;
        let touchesTransparent = false;
        for (const [dx, dy] of dirs4) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
            touchesTransparent = true;
            break;
          }
          if (src[(ny * width + nx) * 4 + 3] === 0) {
            touchesTransparent = true;
            break;
          }
        }
        if (touchesTransparent) {
          buf[idx] = col.r;
          buf[idx + 1] = col.g;
          buf[idx + 2] = col.b;
          buf[idx + 3] = col.a;
          changed++;
        }
      } else {
        if (isOpaque) continue;
        let touchesOpaque = false;
        for (const [dx, dy] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          if (src[(ny * width + nx) * 4 + 3] > 0) {
            touchesOpaque = true;
            break;
          }
        }
        if (touchesOpaque) {
          buf[idx] = col.r;
          buf[idx + 1] = col.g;
          buf[idx + 2] = col.b;
          buf[idx + 3] = col.a;
          changed++;
        }
      }
    }
  }
  return changed;
}
