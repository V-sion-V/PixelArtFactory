import { decode as decodeFastPng, encode as encodeFastPng } from 'fast-png';
import type { PixelDocument, RGBA } from '../types.js';
import { parseColor } from '../color.js';
import { blendPixelOver, createBuffer } from '../pixel-buffer.js';
import { compositeFrame } from '../blend.js';
import { ensureCelBuffer, resolveFrameIndex, resolveLayer, type LayerSelector } from '../operations.js';
import { resizeBufferNearest } from '../transform.js';

export interface PngExportOptions {
  scale?: number;
  grid?: boolean;
  gridColor?: string;
  background?: string;
  onlyLayer?: LayerSelector;
}

export function scaleBufferWithOptionalGrid(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: { scale?: number; grid?: boolean; gridColor?: string; background?: string } = {},
): { width: number; height: number; data: Uint8ClampedArray } {
  const scale = Math.max(1, Math.min(32, Math.round(options.scale ?? 1)));
  const bg: RGBA | null = options.background ? parseColor(options.background) : null;

  let base = rgba;
  if (bg) {
    base = createBuffer(width, height, bg);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        blendPixelOver(base, width, height, x, y, {
          r: rgba[idx],
          g: rgba[idx + 1],
          b: rgba[idx + 2],
          a: rgba[idx + 3],
        });
      }
    }
  }

  const outW = width * scale;
  const outH = height * scale;
  const scaled = scale === 1 ? new Uint8ClampedArray(base) : resizeBufferNearest(base, width, height, outW, outH);

  if (options.grid && scale >= 4) {
    const gridCol = parseColor(options.gridColor ?? '#80808088');
    for (let y = 0; y < outH; y++) {
      const isRowBorder = y % scale === 0;
      for (let x = 0; x < outW; x++) {
        if (isRowBorder || x % scale === 0) {
          blendPixelOver(scaled, outW, outH, x, y, gridCol);
        }
      }
    }
  }

  return { width: outW, height: outH, data: scaled };
}

export function encodeRgbaToPng(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: Omit<PngExportOptions, 'onlyLayer'> = {},
): Uint8Array {
  const prepared = scaleBufferWithOptionalGrid(rgba, width, height, options);
  return encodeFastPng({
    width: prepared.width,
    height: prepared.height,
    data: prepared.data,
    channels: 4,
    depth: 8,
  });
}

export function decodePngToRgba(bytes: Uint8Array): {
  width: number;
  height: number;
  data: Uint8ClampedArray;
} {
  const decoded = decodeFastPng(bytes);
  const { width, height, channels, depth, data, palette } = decoded;
  const out = new Uint8ClampedArray(width * height * 4);
  const pixelCount = width * height;
  const shift = depth === 16 ? 8 : 0;

  if (palette && channels === 1) {
    for (let i = 0; i < pixelCount; i++) {
      const entry = palette[data[i]] ?? [0, 0, 0];
      out[i * 4] = entry[0] ?? 0;
      out[i * 4 + 1] = entry[1] ?? 0;
      out[i * 4 + 2] = entry[2] ?? 0;
      out[i * 4 + 3] = entry[3] ?? 255;
    }
    return { width, height, data: out };
  }

  for (let i = 0; i < pixelCount; i++) {
    const dst = i * 4;
    if (channels === 4) {
      out[dst] = data[i * 4] >> shift;
      out[dst + 1] = data[i * 4 + 1] >> shift;
      out[dst + 2] = data[i * 4 + 2] >> shift;
      out[dst + 3] = data[i * 4 + 3] >> shift;
    } else if (channels === 3) {
      out[dst] = data[i * 3] >> shift;
      out[dst + 1] = data[i * 3 + 1] >> shift;
      out[dst + 2] = data[i * 3 + 2] >> shift;
      out[dst + 3] = 255;
    } else if (channels === 2) {
      const v = data[i * 2] >> shift;
      out[dst] = v;
      out[dst + 1] = v;
      out[dst + 2] = v;
      out[dst + 3] = data[i * 2 + 1] >> shift;
    } else {
      const v = data[i] >> shift;
      out[dst] = v;
      out[dst + 1] = v;
      out[dst + 2] = v;
      out[dst + 3] = 255;
    }
  }
  return { width, height, data: out };
}

export function exportFramePng(
  doc: PixelDocument,
  frameIndex = doc.activeFrameIndex,
  options: PngExportOptions = {},
): Uint8Array {
  const fIdx = resolveFrameIndex(doc, frameIndex);
  const onlyLayerId = options.onlyLayer !== undefined ? resolveLayer(doc, options.onlyLayer).id : undefined;
  const rgba = compositeFrame(doc, fIdx, { onlyLayerId });
  return encodeRgbaToPng(rgba, doc.width, doc.height, options);
}

export function importPngIntoDocument(
  doc: PixelDocument,
  pngBytes: Uint8Array,
  options: {
    layer?: LayerSelector;
    frame?: number;
    resizeCanvas?: boolean;
    offsetX?: number;
    offsetY?: number;
  } = {},
): { width: number; height: number } {
  const decoded = decodePngToRgba(pngBytes);
  const layer = resolveLayer(doc, options.layer);
  const frameIdx = resolveFrameIndex(doc, options.frame);

  if (options.resizeCanvas) {
    doc.width = decoded.width;
    doc.height = decoded.height;
    doc.selection = null;
  }

  const ox = Math.round(options.offsetX ?? 0);
  const oy = Math.round(options.offsetY ?? 0);
  // Preserve full imported PNG dimensions even when larger than canvas!
  const { cel, buffer } = ensureCelBuffer(doc, layer.id, frameIdx, true, {
    x: ox,
    y: oy,
    width: decoded.width,
    height: decoded.height,
  });

  for (let y = 0; y < decoded.height; y++) {
    const ly = oy + y - cel.y;
    if (ly < 0 || ly >= buffer.height) continue;
    for (let x = 0; x < decoded.width; x++) {
      const lx = ox + x - cel.x;
      if (lx < 0 || lx >= buffer.width) continue;
      const srcIdx = (y * decoded.width + x) * 4;
      const dstIdx = (ly * buffer.width + lx) * 4;
      buffer.data[dstIdx] = decoded.data[srcIdx];
      buffer.data[dstIdx + 1] = decoded.data[srcIdx + 1];
      buffer.data[dstIdx + 2] = decoded.data[srcIdx + 2];
      buffer.data[dstIdx + 3] = decoded.data[srcIdx + 3];
    }
  }
  return { width: decoded.width, height: decoded.height };
}
