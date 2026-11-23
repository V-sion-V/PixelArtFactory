import type { PixelDocument } from '../types.js';
import { compositeFrame } from '../blend.js';
import { createBuffer } from '../pixel-buffer.js';
import { encodeRgbaToPng, scaleBufferWithOptionalGrid } from './png.js';

export type SpritesheetLayout = 'horizontal' | 'vertical' | 'grid';

export interface SpritesheetExportOptions {
  layout?: SpritesheetLayout;
  columns?: number;
  padding?: number;
  scale?: number;
  background?: string;
}

export interface SpritesheetMetadata {
  frames: Record<
    string,
    {
      frame: { x: number; y: number; w: number; h: number };
      sourceSize: { w: number; h: number };
      duration: number;
    }
  >;
  meta: {
    app: string;
    version: string;
    size: { w: number; h: number };
    scale: string;
    frameTags: Array<{ name: string; from: number; to: number; direction: string }>;
  };
}

export function exportSpritesheet(
  doc: PixelDocument,
  options: SpritesheetExportOptions = {},
): {
  png: Uint8Array;
  width: number;
  height: number;
  metadata: SpritesheetMetadata;
} {
  const layout = options.layout ?? 'horizontal';
  const padding = Math.max(0, Math.round(options.padding ?? 0));
  const scale = Math.max(1, Math.min(32, Math.round(options.scale ?? 1)));
  const count = doc.frames.length;

  let cols = count;
  let rows = 1;
  if (layout === 'vertical') {
    cols = 1;
    rows = count;
  } else if (layout === 'grid') {
    cols = Math.max(1, Math.round(options.columns ?? Math.ceil(Math.sqrt(count))));
    rows = Math.ceil(count / cols);
  }

  const cellW = doc.width * scale;
  const cellH = doc.height * scale;
  const sheetW = cols * cellW + Math.max(0, cols - 1) * padding;
  const sheetH = rows * cellH + Math.max(0, rows - 1) * padding;
  const sheetBuf = createBuffer(sheetW, sheetH);

  const framesMeta: SpritesheetMetadata['frames'] = {};

  for (let i = 0; i < count; i++) {
    const raw = compositeFrame(doc, i);
    const scaled = scaleBufferWithOptionalGrid(raw, doc.width, doc.height, {
      scale,
      background: options.background,
    });
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ox = col * (cellW + padding);
    const oy = row * (cellH + padding);

    for (let y = 0; y < cellH; y++) {
      for (let x = 0; x < cellW; x++) {
        const sIdx = (y * cellW + x) * 4;
        const dIdx = ((oy + y) * sheetW + (ox + x)) * 4;
        sheetBuf[dIdx] = scaled.data[sIdx];
        sheetBuf[dIdx + 1] = scaled.data[sIdx + 1];
        sheetBuf[dIdx + 2] = scaled.data[sIdx + 2];
        sheetBuf[dIdx + 3] = scaled.data[sIdx + 3];
      }
    }

    framesMeta[`${doc.name}_${i}`] = {
      frame: { x: ox, y: oy, w: cellW, h: cellH },
      sourceSize: { w: cellW, h: cellH },
      duration: doc.frames[i].durationMs,
    };
  }

  const png = encodeRgbaToPng(sheetBuf, sheetW, sheetH);
  const metadata: SpritesheetMetadata = {
    frames: framesMeta,
    meta: {
      app: 'PixelArtFactory',
      version: '0.1.0',
      size: { w: sheetW, h: sheetH },
      scale: String(scale),
      frameTags: doc.tags.map((t) => ({
        name: t.name,
        from: t.from,
        to: t.to,
        direction: t.direction,
      })),
    },
  };

  return { png, width: sheetW, height: sheetH, metadata };
}
