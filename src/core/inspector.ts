import { celKey, type PixelDocument, type Rect } from './types.js';
import { rgbaToHex } from './color.js';
import { compositeFrame } from './blend.js';
import { getBufferBounds, isBufferEmpty } from './pixel-buffer.js';
import { getSelectionBounds } from './selection.js';
import { resolveFrameIndex, resolveLayer, type LayerSelector } from './operations.js';

const ASCII_SYMBOLS =
  '#0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz@$%&*+=?!~^:;-';

export interface CelBoundsInfo {
  frameIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  contentBounds: Rect | null; // in canvas coordinates
  extendsOutsideCanvas: boolean;
}

export interface DocumentInfoSummary {
  name: string;
  width: number;
  height: number;
  activeLayerId: string;
  selectedLayerIds: string[];
  activeFrameIndex: number;
  selectedFrameIndices: number[];
  fgColor: string;
  bgColor: string;
  selectionBounds: Rect | null;
  paletteCount: number;
  palette: string[];
  layers: Array<{
    index: number;
    id: string;
    name: string;
    visible: boolean;
    locked: boolean;
    opacity: number;
    blendMode: string;
    populatedFrames: number[];
    cels: CelBoundsInfo[];
  }>;
  frames: Array<{
    index: number;
    id: string;
    durationMs: number;
  }>;
  tags: PixelDocument['tags'];
}

export function inspectDocumentInfo(doc: PixelDocument): DocumentInfoSummary {
  return {
    name: doc.name,
    width: doc.width,
    height: doc.height,
    activeLayerId: doc.activeLayerId,
    selectedLayerIds: [...doc.selectedLayerIds],
    activeFrameIndex: doc.activeFrameIndex,
    selectedFrameIndices: [...doc.selectedFrameIndices],
    fgColor: doc.fgColor,
    bgColor: doc.bgColor,
    selectionBounds: getSelectionBounds(doc.selection),
    paletteCount: doc.palette.length,
    palette: [...doc.palette],
    layers: doc.layers.map((layer, index) => {
      const populatedFrames: number[] = [];
      const cels: CelBoundsInfo[] = [];
      for (let f = 0; f < doc.frames.length; f++) {
        const cel = doc.cels[celKey(layer.id, doc.frames[f].id)];
        const buf = cel ? doc.buffers[cel.bufferId] : undefined;
        if (cel && buf && !isBufferEmpty(buf.data)) {
          populatedFrames.push(f);
          const localBounds = getBufferBounds(buf.data, buf.width, buf.height);
          const contentBounds = localBounds
            ? {
                x: cel.x + localBounds.x,
                y: cel.y + localBounds.y,
                width: localBounds.width,
                height: localBounds.height,
              }
            : null;
          const extendsOutsideCanvas = contentBounds
            ? contentBounds.x < 0 ||
              contentBounds.y < 0 ||
              contentBounds.x + contentBounds.width > doc.width ||
              contentBounds.y + contentBounds.height > doc.height
            : false;
          cels.push({
            frameIndex: f,
            x: cel.x,
            y: cel.y,
            width: buf.width,
            height: buf.height,
            contentBounds,
            extendsOutsideCanvas,
          });
        }
      }
      return {
        index,
        id: layer.id,
        name: layer.name,
        visible: layer.visible,
        locked: layer.locked,
        opacity: layer.opacity,
        blendMode: layer.blendMode,
        populatedFrames,
        cels,
      };
    }),
    frames: doc.frames.map((f, index) => ({
      index,
      id: f.id,
      durationMs: f.durationMs,
    })),
    tags: doc.tags.map((t) => ({ ...t })),
  };
}

export interface CanvasInspectionResult {
  frameIndex: number;
  width: number;
  height: number;
  region: Rect;
  boundingBox: Rect | null;
  nonEmptyPixels: number;
  legend: Array<{ symbol: string; color: string; count: number }>;
  rows: string[];
  text: string;
}

export function inspectFrameCanvas(
  doc: PixelDocument,
  options: {
    frame?: number;
    layer?: LayerSelector;
    region?: Rect;
    format?: 'ascii' | 'ansi';
  } = {},
): CanvasInspectionResult {
  const frameIndex = resolveFrameIndex(doc, options.frame);
  const onlyLayerId = options.layer !== undefined ? resolveLayer(doc, options.layer).id : undefined;
  const buf = compositeFrame(doc, frameIndex, { onlyLayerId });

  const region: Rect = options.region
    ? {
        x: Math.max(0, Math.floor(options.region.x)),
        y: Math.max(0, Math.floor(options.region.y)),
        width: Math.max(
          1,
          Math.min(doc.width - Math.max(0, Math.floor(options.region.x)), Math.floor(options.region.width)),
        ),
        height: Math.max(
          1,
          Math.min(doc.height - Math.max(0, Math.floor(options.region.y)), Math.floor(options.region.height)),
        ),
      }
    : { x: 0, y: 0, width: doc.width, height: doc.height };

  const colorCounts = new Map<string, number>();
  let nonEmptyPixels = 0;

  for (let y = region.y; y < region.y + region.height; y++) {
    for (let x = region.x; x < region.x + region.width; x++) {
      const idx = (y * doc.width + x) * 4;
      const a = buf[idx + 3];
      if (a === 0) continue;
      nonEmptyPixels++;
      const hex = rgbaToHex({ r: buf[idx], g: buf[idx + 1], b: buf[idx + 2], a });
      colorCounts.set(hex, (colorCounts.get(hex) ?? 0) + 1);
    }
  }

  const sortedColors = [...colorCounts.entries()].sort((a, b) => b[1] - a[1]);
  const colorToSym = new Map<string, string>();
  const legend: Array<{ symbol: string; color: string; count: number }> = [];
  sortedColors.forEach(([color, count], i) => {
    const sym = ASCII_SYMBOLS[i] ?? '?';
    colorToSym.set(color, sym);
    legend.push({ symbol: sym, color, count });
  });

  const rows: string[] = [];
  const ansiLines: string[] = [];

  for (let y = region.y; y < region.y + region.height; y++) {
    let rowStr = '';
    let ansiStr = '';
    for (let x = region.x; x < region.x + region.width; x++) {
      const idx = (y * doc.width + x) * 4;
      const a = buf[idx + 3];
      if (a === 0) {
        rowStr += '.';
        ansiStr += '\x1b[0m  ';
      } else {
        const hex = rgbaToHex({ r: buf[idx], g: buf[idx + 1], b: buf[idx + 2], a });
        rowStr += colorToSym.get(hex) ?? '?';
        ansiStr += `\x1b[48;2;${buf[idx]};${buf[idx + 1]};${buf[idx + 2]}m  \x1b[0m`;
      }
    }
    rows.push(rowStr);
    ansiLines.push(ansiStr);
  }

  const boundingBox = getBufferBounds(buf, doc.width, doc.height);

  const lines: string[] = [];
  lines.push(
    `Canvas ${doc.width}x${doc.height} | Frame ${frameIndex}/${doc.frames.length - 1} | Region (${region.x},${region.y} ${region.width}x${region.height}) | Non-empty: ${nonEmptyPixels}px`,
  );
  if (boundingBox) {
    lines.push(
      `Content Bounds: x=${boundingBox.x}, y=${boundingBox.y}, w=${boundingBox.width}, h=${boundingBox.height}`,
    );
  }

  if (options.format === 'ansi') {
    for (let i = 0; i < ansiLines.length; i++) {
      lines.push(`${String(region.y + i).padStart(3, ' ')} | ${ansiLines[i]}`);
    }
  } else {
    if (region.width <= 128) {
      let ones = '    ';
      for (let x = 0; x < region.width; x++) {
        ones += String((region.x + x) % 10);
      }
      lines.push(ones);
    }
    for (let i = 0; i < rows.length; i++) {
      lines.push(`${String(region.y + i).padStart(3, ' ')} ${rows[i]}`);
    }
  }

  lines.push('Legend: "." = transparent');
  for (const item of legend) {
    lines.push(`  "${item.symbol}" = ${item.color} (${item.count} px)`);
  }

  return {
    frameIndex,
    width: doc.width,
    height: doc.height,
    region,
    boundingBox,
    nonEmptyPixels,
    legend,
    rows,
    text: lines.join('\n'),
  };
}
