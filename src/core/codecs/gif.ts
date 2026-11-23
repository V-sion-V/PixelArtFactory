import * as gifencModule from 'gifenc';
import type { GifPalette } from 'gifenc';
import type { PixelDocument } from '../types.js';
import { compositeFrame } from '../blend.js';
import { scaleBufferWithOptionalGrid } from './png.js';

const gifenc = (
  typeof gifencModule.GIFEncoder === 'function' ? gifencModule : gifencModule.default
) as {
  GIFEncoder: typeof gifencModule.GIFEncoder;
  quantize: typeof gifencModule.quantize;
  applyPalette: typeof gifencModule.applyPalette;
};
const { GIFEncoder, quantize, applyPalette } = gifenc;

export interface GifExportOptions {
  scale?: number;
  repeat?: number; // 0 = loop forever, -1 = once, >0 = repeat N times
  background?: string;
  tag?: string; // optional animation tag name to export only that range
}

function buildFrameOrder(doc: PixelDocument, tagName?: string): number[] {
  if (!tagName) {
    return doc.frames.map((_, i) => i);
  }
  const tag = doc.tags.find((t) => t.name === tagName || t.id === tagName);
  if (!tag) {
    throw new Error(`Animation tag not found: "${tagName}"`);
  }
  const indices: number[] = [];
  if (tag.direction === 'reverse') {
    for (let i = tag.to; i >= tag.from; i--) indices.push(i);
  } else if (tag.direction === 'pingpong') {
    for (let i = tag.from; i <= tag.to; i++) indices.push(i);
    for (let i = tag.to - 1; i > tag.from; i--) indices.push(i);
  } else {
    for (let i = tag.from; i <= tag.to; i++) indices.push(i);
  }
  return indices;
}

export function exportAnimatedGif(
  doc: PixelDocument,
  options: GifExportOptions = {},
): Uint8Array {
  const scale = Math.max(1, Math.min(32, Math.round(options.scale ?? 1)));
  const repeat = options.repeat ?? 0;
  const order = buildFrameOrder(doc, options.tag);

  const renderedFrames: Array<{ data: Uint8ClampedArray; width: number; height: number; delay: number }> = [];
  for (const fIdx of order) {
    const raw = compositeFrame(doc, fIdx);
    const scaled = scaleBufferWithOptionalGrid(raw, doc.width, doc.height, {
      scale,
      background: options.background,
    });
    renderedFrames.push({
      data: scaled.data,
      width: scaled.width,
      height: scaled.height,
      delay: doc.frames[fIdx]?.durationMs ?? 100,
    });
  }

  // Check if all frames fit in an exact lossless <= 255-color pixel-art palette!
  let hasTransparency = false;
  const exactMap = new Map<number, number>();
  const exactPalette: Array<[number, number, number]> = [];
  let exceeded255 = false;

  for (const frame of renderedFrames) {
    const d = frame.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) {
        hasTransparency = true;
        continue;
      }
      const rgbKey = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      if (!exactMap.has(rgbKey)) {
        if (exactPalette.length >= 255) {
          exceeded255 = true;
          break;
        }
        exactMap.set(rgbKey, exactPalette.length);
        exactPalette.push([d[i], d[i + 1], d[i + 2]]);
      }
    }
    if (exceeded255) break;
  }

  const gif = GIFEncoder();

  if (!exceeded255) {
    // Lossless exact pixel-art palette! Reserve index 0 for transparency if needed.
    const palette: GifPalette = hasTransparency
      ? [[0, 0, 0], ...exactPalette]
      : exactPalette.length > 0
        ? exactPalette
        : [[0, 0, 0]];
    if (palette.length < 2) {
      palette.push([0, 0, 0]);
    }

    for (let idx = 0; idx < renderedFrames.length; idx++) {
      const frame = renderedFrames[idx];
      const pixelCount = frame.width * frame.height;
      const indexed = new Uint8Array(pixelCount);
      const d = frame.data;
      const offset = hasTransparency ? 1 : 0;

      for (let p = 0; p < pixelCount; p++) {
        const off = p * 4;
        if (hasTransparency && d[off + 3] < 128) {
          indexed[p] = 0;
        } else {
          const rgbKey = (d[off] << 16) | (d[off + 1] << 8) | d[off + 2];
          indexed[p] = (exactMap.get(rgbKey) ?? 0) + offset;
        }
      }

      gif.writeFrame(indexed, frame.width, frame.height, {
        palette: idx === 0 ? palette : null,
        delay: frame.delay,
        repeat,
        transparent: hasTransparency,
        transparentIndex: 0,
        dispose: hasTransparency ? 2 : 1,
      });
    }
  } else {
    // Fallback for >255 colors: per-frame quantization with 1-bit alpha
    for (const frame of renderedFrames) {
      const palette = quantize(frame.data, 256, {
        format: hasTransparency ? 'rgba4444' : 'rgb565',
        oneBitAlpha: hasTransparency,
      });
      const transparentIndex = hasTransparency
        ? palette.findIndex((c) => c.length === 4 && c[3] === 0)
        : -1;
      const indexed = applyPalette(frame.data, palette, hasTransparency ? 'rgba4444' : 'rgb565');
      gif.writeFrame(indexed, frame.width, frame.height, {
        palette,
        delay: frame.delay,
        repeat,
        transparent: transparentIndex >= 0,
        transparentIndex: transparentIndex >= 0 ? transparentIndex : 0,
        dispose: transparentIndex >= 0 ? 2 : 1,
      });
    }
  }

  gif.finish();
  return gif.bytes();
}
