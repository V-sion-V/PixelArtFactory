import {
  celKey,
  type Anchor,
  type BlendMode,
  type BrushConfig,
  type FlipDirection,
  type Layer,
  type PixelDocument,
  type Point,
  type RotateAngle,
  type SelectionMode,
  type TagDirection,
} from './types.js';
import { getPalettePreset, normalizeHex, parseColor, rgbaToHex } from './color.js';
import {
  base64ToUint8,
  blendPixelOver,
  cloneBuffer,
  createBuffer,
  getBufferBounds,
  getPixel,
  isBufferEmpty,
} from './pixel-buffer.js';
import { blendBufferOnto, compositeFrame } from './blend.js';
import {
  clearSelectedPixels,
  getSelectionBounds,
  invertSelection,
  selectAll,
  selectEllipse,
  selectMagicWand,
  selectRect,
} from './selection.js';
import {
  floodFill,
  paintEllipse,
  paintLine,
  paintRect,
  paintStroke,
  setPixelsBatch,
} from './tools.js';
import {
  adjustBrightnessContrastBuffer,
  adjustHSLBuffer,
  applyOutlineBuffer,
  grayscaleBufferColors,
  invertBufferColors,
  replaceBufferColor,
  type OutlineMode,
} from './color-adjust.js';
import {
  cropBuffer,
  flipBuffer,
  resizeBufferCanvas,
  resizeBufferNearest,
  rotateBuffer,
  shiftBuffer,
} from './transform.js';

export type LayerSelector = string | number; // layerId, layerName, or 0-based index

export type Operation =
  // Drawing
  | {
      type: 'set-pixels';
      pixels: Array<{ x: number; y: number; color: string }>;
      blend?: boolean;
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'stroke';
      points: Point[];
      color?: string;
      brush?: Partial<BrushConfig>;
      erase?: boolean;
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'line';
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      color?: string;
      brush?: Partial<BrushConfig>;
      erase?: boolean;
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      color?: string;
      filled?: boolean;
      brush?: Partial<BrushConfig>;
      erase?: boolean;
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'ellipse';
      x: number;
      y: number;
      width: number;
      height: number;
      color?: string;
      filled?: boolean;
      brush?: Partial<BrushConfig>;
      erase?: boolean;
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'fill';
      x: number;
      y: number;
      color?: string;
      tolerance?: number;
      contiguous?: boolean;
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'eyedrop';
      x: number;
      y: number;
      sampleComposite?: boolean;
      target?: 'fg' | 'bg' | 'none';
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'clear';
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'paste-rgba';
      x: number;
      y: number;
      width: number;
      height: number;
      dataBase64: string;
      layer?: LayerSelector;
      frame?: number;
    }
  // Selection
  | {
      type: 'select-rect';
      x: number;
      y: number;
      width: number;
      height: number;
      mode?: SelectionMode;
    }
  | {
      type: 'select-ellipse';
      x: number;
      y: number;
      width: number;
      height: number;
      mode?: SelectionMode;
    }
  | {
      type: 'select-wand';
      x: number;
      y: number;
      tolerance?: number;
      contiguous?: boolean;
      sampleComposite?: boolean;
      mode?: SelectionMode;
      layer?: LayerSelector;
      frame?: number;
    }
  | { type: 'select-all' }
  | { type: 'select-none' }
  | { type: 'select-invert' }
  // Colors & Palette
  | { type: 'set-fg-color'; color: string }
  | { type: 'set-bg-color'; color: string }
  | { type: 'swap-colors' }
  | { type: 'palette-add'; color: string }
  | { type: 'palette-set'; index: number; color: string }
  | { type: 'palette-remove'; index: number }
  | { type: 'palette-load-preset'; preset: string }
  | { type: 'palette-extract'; maxColors?: number }
  // Color adjustments
  | {
      type: 'adjust-hsl';
      hue?: number;
      saturation?: number;
      lightness?: number;
      scope?: 'cel' | 'layer' | 'all';
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'adjust-bc';
      brightness?: number;
      contrast?: number;
      scope?: 'cel' | 'layer' | 'all';
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'color-invert';
      scope?: 'cel' | 'layer' | 'all';
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'color-grayscale';
      scope?: 'cel' | 'layer' | 'all';
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'color-replace';
      from: string;
      to: string;
      tolerance?: number;
      scope?: 'cel' | 'layer' | 'all';
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'auto-outline';
      color?: string;
      mode?: OutlineMode;
      scope?: 'cel' | 'layer' | 'all';
      layer?: LayerSelector;
      frame?: number;
    }
  // Transform & Sizing
  | {
      type: 'resize-canvas';
      width: number;
      height: number;
      anchor?: Anchor;
      fill?: string;
    }
  | {
      type: 'resize-sprite';
      width: number;
      height: number;
    }
  | {
      type: 'crop';
      x?: number;
      y?: number;
      width?: number;
      height?: number;
    }
  | { type: 'trim' }
  | {
      type: 'flip';
      direction: FlipDirection;
      scope?: 'cel' | 'document';
      layer?: LayerSelector;
      frame?: number;
    }
  | {
      type: 'rotate';
      angle: RotateAngle;
    }
  | {
      type: 'shift';
      dx: number;
      dy: number;
      wrap?: boolean;
      layer?: LayerSelector;
      frame?: number;
    }
  // Layers
  | {
      type: 'layer-add';
      name?: string;
      opacity?: number;
      blendMode?: BlendMode;
      index?: number;
    }
  | { type: 'layer-remove'; layer?: LayerSelector }
  | { type: 'layer-rename'; layer?: LayerSelector; name: string }
  | { type: 'layer-visibility'; layer?: LayerSelector; visible: boolean }
  | { type: 'layer-lock'; layer?: LayerSelector; locked: boolean }
  | { type: 'layer-opacity'; layer?: LayerSelector; opacity: number }
  | { type: 'layer-blend'; layer?: LayerSelector; blendMode: BlendMode }
  | { type: 'layer-move'; layer?: LayerSelector; toIndex: number }
  | { type: 'layer-duplicate'; layer?: LayerSelector; name?: string }
  | { type: 'layer-merge-down'; layer?: LayerSelector }
  | { type: 'layer-flatten' }
  | { type: 'layer-select'; layer: LayerSelector }
  // Frames, Cels & Tags
  | { type: 'frame-add'; durationMs?: number; index?: number; duplicatePrevious?: boolean }
  | { type: 'frame-duplicate'; frame?: number }
  | { type: 'frame-remove'; frame?: number }
  | { type: 'frame-duration'; frame?: number; durationMs: number }
  | { type: 'frame-move'; frame: number; toIndex: number }
  | { type: 'frame-select'; frame: number }
  | { type: 'cel-clear'; layer?: LayerSelector; frame?: number }
  | {
      type: 'cel-copy';
      fromLayer?: LayerSelector;
      fromFrame: number;
      toLayer?: LayerSelector;
      toFrame: number;
    }
  | {
      type: 'cel-link';
      fromLayer?: LayerSelector;
      fromFrame: number;
      toLayer?: LayerSelector;
      toFrame: number;
    }
  | { type: 'cel-unlink'; layer?: LayerSelector; frame?: number }
  | {
      type: 'tag-add';
      name: string;
      from: number;
      to: number;
      direction?: TagDirection;
      color?: string;
    }
  | { type: 'tag-remove'; nameOrId: string };

export interface OperationResult {
  type: Operation['type'];
  changed: boolean;
  details?: Record<string, unknown>;
}

let idCounter = 0;
export function generateId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function resolveLayer(doc: PixelDocument, selector?: LayerSelector): Layer {
  if (selector === undefined) {
    const active = doc.layers.find((l) => l.id === doc.activeLayerId) ?? doc.layers[0];
    if (!active) throw new Error('Document has no layers');
    return active;
  }
  if (typeof selector === 'number') {
    const layer = doc.layers[selector];
    if (!layer) throw new Error(`Layer index out of range: ${selector}`);
    return layer;
  }
  const byId = doc.layers.find((l) => l.id === selector);
  if (byId) return byId;
  const byName = doc.layers.find((l) => l.name === selector);
  if (byName) return byName;
  const asNum = Number(selector);
  if (!Number.isNaN(asNum) && Number.isInteger(asNum) && doc.layers[asNum]) {
    return doc.layers[asNum];
  }
  throw new Error(`Layer not found: "${selector}"`);
}

export function resolveFrameIndex(doc: PixelDocument, frame?: number): number {
  const idx = frame === undefined ? doc.activeFrameIndex : frame;
  if (idx < 0 || idx >= doc.frames.length) {
    throw new Error(`Frame index out of range: ${idx} (total frames: ${doc.frames.length})`);
  }
  return idx;
}

/**
 * Gets or creates the mutable RGBA buffer for a given layer & frame.
 */
export function ensureCelBuffer(
  doc: PixelDocument,
  layerId: string,
  frameIndex: number,
  checkLocked = true,
): Uint8ClampedArray {
  const layer = doc.layers.find((l) => l.id === layerId);
  if (!layer) throw new Error(`Layer not found: ${layerId}`);
  if (checkLocked && layer.locked) {
    throw new Error(`Layer "${layer.name}" is locked`);
  }
  const frame = doc.frames[frameIndex];
  if (!frame) throw new Error(`Frame out of range: ${frameIndex}`);

  const key = celKey(layer.id, frame.id);
  const existing = doc.cels[key];
  if (existing && doc.buffers[existing.bufferId]) {
    return doc.buffers[existing.bufferId];
  }
  const bufferId = generateId('buf');
  const buf = createBuffer(doc.width, doc.height);
  doc.buffers[bufferId] = buf;
  doc.cels[key] = { layerId: layer.id, frameId: frame.id, bufferId };
  return buf;
}

export function getCelBuffer(
  doc: PixelDocument,
  layerId: string,
  frameIndex: number,
): Uint8ClampedArray | null {
  const frame = doc.frames[frameIndex];
  if (!frame) return null;
  const cel = doc.cels[celKey(layerId, frame.id)];
  if (!cel) return null;
  return doc.buffers[cel.bufferId] ?? null;
}

function collectScopedBuffers(
  doc: PixelDocument,
  scope: 'cel' | 'layer' | 'all',
  layerSel?: LayerSelector,
  frameSel?: number,
): Uint8ClampedArray[] {
  const uniqueIds = new Set<string>();
  const out: Uint8ClampedArray[] = [];

  const pushCel = (layerId: string, frameIdx: number) => {
    const frame = doc.frames[frameIdx];
    if (!frame) return;
    const cel = doc.cels[celKey(layerId, frame.id)];
    if (!cel) return;
    if (uniqueIds.has(cel.bufferId)) return;
    const buf = doc.buffers[cel.bufferId];
    if (buf) {
      uniqueIds.add(cel.bufferId);
      out.push(buf);
    }
  };

  if (scope === 'cel') {
    const layer = resolveLayer(doc, layerSel);
    if (layer.locked) throw new Error(`Layer "${layer.name}" is locked`);
    const fIdx = resolveFrameIndex(doc, frameSel);
    pushCel(layer.id, fIdx);
  } else if (scope === 'layer') {
    const layer = resolveLayer(doc, layerSel);
    if (layer.locked) throw new Error(`Layer "${layer.name}" is locked`);
    for (let f = 0; f < doc.frames.length; f++) {
      pushCel(layer.id, f);
    }
  } else {
    for (const layer of doc.layers) {
      if (layer.locked) continue;
      for (let f = 0; f < doc.frames.length; f++) {
        pushCel(layer.id, f);
      }
    }
  }
  return out;
}

function gcUnusedBuffers(doc: PixelDocument): void {
  const used = new Set<string>();
  for (const cel of Object.values(doc.cels)) {
    used.add(cel.bufferId);
  }
  for (const id of Object.keys(doc.buffers)) {
    if (!used.has(id)) {
      delete doc.buffers[id];
    }
  }
}

export function applyOperation(doc: PixelDocument, op: Operation): OperationResult {
  switch (op.type) {
    case 'set-pixels': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const buf = ensureCelBuffer(doc, layer.id, frameIdx);
      const count = setPixelsBatch(buf, doc.width, doc.height, op.pixels, doc.selection, op.blend ?? false);
      return { type: op.type, changed: count > 0, details: { pixelsAffected: count } };
    }

    case 'stroke': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const buf = ensureCelBuffer(doc, layer.id, frameIdx);
      const count = paintStroke(
        buf,
        doc.width,
        doc.height,
        op.points,
        op.color ?? doc.fgColor,
        op.brush,
        doc.selection,
        op.erase ?? false,
      );
      return { type: op.type, changed: count > 0, details: { pixelsAffected: count } };
    }

    case 'line': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const buf = ensureCelBuffer(doc, layer.id, frameIdx);
      const count = paintLine(
        buf,
        doc.width,
        doc.height,
        op.x0,
        op.y0,
        op.x1,
        op.y1,
        op.color ?? doc.fgColor,
        op.brush,
        doc.selection,
        op.erase ?? false,
      );
      return { type: op.type, changed: count > 0, details: { pixelsAffected: count } };
    }

    case 'rect': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const buf = ensureCelBuffer(doc, layer.id, frameIdx);
      const count = paintRect(
        buf,
        doc.width,
        doc.height,
        op.x,
        op.y,
        op.width,
        op.height,
        op.color ?? doc.fgColor,
        op.filled ?? false,
        op.brush,
        doc.selection,
        op.erase ?? false,
      );
      return { type: op.type, changed: count > 0, details: { pixelsAffected: count } };
    }

    case 'ellipse': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const buf = ensureCelBuffer(doc, layer.id, frameIdx);
      const count = paintEllipse(
        buf,
        doc.width,
        doc.height,
        op.x,
        op.y,
        op.width,
        op.height,
        op.color ?? doc.fgColor,
        op.filled ?? false,
        op.brush,
        doc.selection,
        op.erase ?? false,
      );
      return { type: op.type, changed: count > 0, details: { pixelsAffected: count } };
    }

    case 'fill': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const buf = ensureCelBuffer(doc, layer.id, frameIdx);
      const count = floodFill(
        buf,
        doc.width,
        doc.height,
        op.x,
        op.y,
        op.color ?? doc.fgColor,
        op.tolerance ?? 0,
        op.contiguous ?? true,
        doc.selection,
      );
      return { type: op.type, changed: count > 0, details: { pixelsAffected: count } };
    }

    case 'eyedrop': {
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const sampleComposite = op.sampleComposite ?? true;
      let sampleBuf: Uint8ClampedArray;
      if (sampleComposite) {
        sampleBuf = compositeFrame(doc, frameIdx);
      } else {
        const layer = resolveLayer(doc, op.layer);
        sampleBuf = getCelBuffer(doc, layer.id, frameIdx) ?? createBuffer(doc.width, doc.height);
      }
      const rgba = getPixel(sampleBuf, doc.width, doc.height, op.x, op.y);
      const hex = rgbaToHex(rgba);
      const target = op.target ?? 'fg';
      if (target === 'fg' && rgba.a > 0) doc.fgColor = hex;
      if (target === 'bg' && rgba.a > 0) doc.bgColor = hex;
      return { type: op.type, changed: target !== 'none' && rgba.a > 0, details: { color: hex, rgba } };
    }

    case 'clear': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const buf = getCelBuffer(doc, layer.id, frameIdx);
      if (!buf) return { type: op.type, changed: false };
      if (layer.locked) throw new Error(`Layer "${layer.name}" is locked`);
      clearSelectedPixels(buf, doc.width, doc.height, doc.selection);
      return { type: op.type, changed: true };
    }

    case 'paste-rgba': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const buf = ensureCelBuffer(doc, layer.id, frameIdx);
      const raw = base64ToUint8(op.dataBase64);
      let count = 0;
      for (let sy = 0; sy < op.height; sy++) {
        for (let sx = 0; sx < op.width; sx++) {
          const sIdx = (sy * op.width + sx) * 4;
          if (sIdx + 3 >= raw.length) continue;
          const a = raw[sIdx + 3];
          if (a === 0) continue;
          blendPixelOver(
            buf,
            doc.width,
            doc.height,
            op.x + sx,
            op.y + sy,
            { r: raw[sIdx], g: raw[sIdx + 1], b: raw[sIdx + 2], a },
            false,
          );
          count++;
        }
      }
      return { type: op.type, changed: count > 0, details: { pixelsPasted: count } };
    }

    // Selection
    case 'select-rect': {
      doc.selection = selectRect(
        doc.width,
        doc.height,
        { x: op.x, y: op.y, width: op.width, height: op.height },
        doc.selection,
        op.mode ?? 'replace',
      );
      return { type: op.type, changed: true, details: { bounds: getSelectionBounds(doc.selection) } };
    }

    case 'select-ellipse': {
      doc.selection = selectEllipse(
        doc.width,
        doc.height,
        { x: op.x, y: op.y, width: op.width, height: op.height },
        doc.selection,
        op.mode ?? 'replace',
      );
      return { type: op.type, changed: true, details: { bounds: getSelectionBounds(doc.selection) } };
    }

    case 'select-wand': {
      const frameIdx = resolveFrameIndex(doc, op.frame);
      let sampleBuf: Uint8ClampedArray;
      if (op.sampleComposite ?? false) {
        sampleBuf = compositeFrame(doc, frameIdx);
      } else {
        const layer = resolveLayer(doc, op.layer);
        sampleBuf = getCelBuffer(doc, layer.id, frameIdx) ?? createBuffer(doc.width, doc.height);
      }
      doc.selection = selectMagicWand(
        sampleBuf,
        doc.width,
        doc.height,
        op.x,
        op.y,
        op.tolerance ?? 0,
        op.contiguous ?? true,
        doc.selection,
        op.mode ?? 'replace',
      );
      return { type: op.type, changed: true, details: { bounds: getSelectionBounds(doc.selection) } };
    }

    case 'select-all': {
      doc.selection = selectAll(doc.width, doc.height);
      return { type: op.type, changed: true };
    }

    case 'select-none': {
      const had = doc.selection !== null;
      doc.selection = null;
      return { type: op.type, changed: had };
    }

    case 'select-invert': {
      doc.selection = invertSelection(doc.width, doc.height, doc.selection);
      return { type: op.type, changed: true, details: { bounds: getSelectionBounds(doc.selection) } };
    }

    // Colors & Palette
    case 'set-fg-color': {
      doc.fgColor = normalizeHex(op.color);
      return { type: op.type, changed: true, details: { fgColor: doc.fgColor } };
    }

    case 'set-bg-color': {
      doc.bgColor = normalizeHex(op.color);
      return { type: op.type, changed: true, details: { bgColor: doc.bgColor } };
    }

    case 'swap-colors': {
      const tmp = doc.fgColor;
      doc.fgColor = doc.bgColor;
      doc.bgColor = tmp;
      return { type: op.type, changed: true, details: { fgColor: doc.fgColor, bgColor: doc.bgColor } };
    }

    case 'palette-add': {
      const hex = normalizeHex(op.color);
      doc.palette.push(hex);
      return { type: op.type, changed: true, details: { index: doc.palette.length - 1, color: hex } };
    }

    case 'palette-set': {
      if (op.index < 0 || op.index >= doc.palette.length) {
        throw new Error(`Palette index out of range: ${op.index}`);
      }
      const hex = normalizeHex(op.color);
      doc.palette[op.index] = hex;
      return { type: op.type, changed: true, details: { index: op.index, color: hex } };
    }

    case 'palette-remove': {
      if (op.index < 0 || op.index >= doc.palette.length) {
        throw new Error(`Palette index out of range: ${op.index}`);
      }
      const [removed] = doc.palette.splice(op.index, 1);
      return { type: op.type, changed: true, details: { removed } };
    }

    case 'palette-load-preset': {
      doc.palette = getPalettePreset(op.preset);
      return { type: op.type, changed: true, details: { preset: op.preset, count: doc.palette.length } };
    }

    case 'palette-extract': {
      const maxColors = op.maxColors ?? 64;
      const counts = new Map<string, number>();
      for (let f = 0; f < doc.frames.length; f++) {
        const comp = compositeFrame(doc, f);
        for (let i = 0; i < comp.length; i += 4) {
          if (comp[i + 3] === 0) continue;
          const hex = rgbaToHex({ r: comp[i], g: comp[i + 1], b: comp[i + 2], a: comp[i + 3] });
          counts.set(hex, (counts.get(hex) ?? 0) + 1);
        }
      }
      const sorted = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, maxColors)
        .map(([hex]) => hex);
      doc.palette = sorted;
      return { type: op.type, changed: true, details: { count: sorted.length, colors: sorted } };
    }

    // Color Adjustments
    case 'adjust-hsl': {
      const bufs = collectScopedBuffers(doc, op.scope ?? 'cel', op.layer, op.frame);
      for (const buf of bufs) {
        adjustHSLBuffer(buf, doc.width, doc.height, op, doc.selection);
      }
      return { type: op.type, changed: bufs.length > 0, details: { buffersAffected: bufs.length } };
    }

    case 'adjust-bc': {
      const bufs = collectScopedBuffers(doc, op.scope ?? 'cel', op.layer, op.frame);
      for (const buf of bufs) {
        adjustBrightnessContrastBuffer(buf, doc.width, doc.height, op, doc.selection);
      }
      return { type: op.type, changed: bufs.length > 0, details: { buffersAffected: bufs.length } };
    }

    case 'color-invert': {
      const bufs = collectScopedBuffers(doc, op.scope ?? 'cel', op.layer, op.frame);
      for (const buf of bufs) {
        invertBufferColors(buf, doc.width, doc.height, doc.selection);
      }
      return { type: op.type, changed: bufs.length > 0, details: { buffersAffected: bufs.length } };
    }

    case 'color-grayscale': {
      const bufs = collectScopedBuffers(doc, op.scope ?? 'cel', op.layer, op.frame);
      for (const buf of bufs) {
        grayscaleBufferColors(buf, doc.width, doc.height, doc.selection);
      }
      return { type: op.type, changed: bufs.length > 0, details: { buffersAffected: bufs.length } };
    }

    case 'color-replace': {
      const bufs = collectScopedBuffers(doc, op.scope ?? 'cel', op.layer, op.frame);
      let replaced = 0;
      for (const buf of bufs) {
        replaced += replaceBufferColor(
          buf,
          doc.width,
          doc.height,
          op.from,
          op.to,
          op.tolerance ?? 0,
          doc.selection,
        );
      }
      return { type: op.type, changed: replaced > 0, details: { pixelsReplaced: replaced } };
    }

    case 'auto-outline': {
      const bufs = collectScopedBuffers(doc, op.scope ?? 'cel', op.layer, op.frame);
      let total = 0;
      for (const buf of bufs) {
        total += applyOutlineBuffer(
          buf,
          doc.width,
          doc.height,
          op.color ?? doc.fgColor,
          op.mode ?? '4-way',
          doc.selection,
        );
      }
      return { type: op.type, changed: total > 0, details: { pixelsAdded: total } };
    }

    // Transform & Sizing
    case 'resize-canvas': {
      const newW = Math.max(1, Math.min(2048, Math.round(op.width)));
      const newH = Math.max(1, Math.min(2048, Math.round(op.height)));
      const anchor = op.anchor ?? 'top-left';
      const fill = op.fill ? parseColor(op.fill) : undefined;
      for (const [id, buf] of Object.entries(doc.buffers)) {
        doc.buffers[id] = resizeBufferCanvas(buf, doc.width, doc.height, newW, newH, anchor, fill);
      }
      doc.width = newW;
      doc.height = newH;
      doc.selection = null;
      return { type: op.type, changed: true, details: { width: newW, height: newH } };
    }

    case 'resize-sprite': {
      const newW = Math.max(1, Math.min(2048, Math.round(op.width)));
      const newH = Math.max(1, Math.min(2048, Math.round(op.height)));
      for (const [id, buf] of Object.entries(doc.buffers)) {
        doc.buffers[id] = resizeBufferNearest(buf, doc.width, doc.height, newW, newH);
      }
      doc.width = newW;
      doc.height = newH;
      doc.selection = null;
      return { type: op.type, changed: true, details: { width: newW, height: newH } };
    }

    case 'crop': {
      let rect =
        op.x !== undefined && op.y !== undefined && op.width !== undefined && op.height !== undefined
          ? { x: Math.round(op.x), y: Math.round(op.y), width: Math.round(op.width), height: Math.round(op.height) }
          : getSelectionBounds(doc.selection);
      if (!rect) {
        throw new Error('Crop requires explicit rect (x, y, width, height) or an active selection');
      }
      if (rect.width <= 0 || rect.height <= 0) {
        throw new Error('Crop width and height must be positive');
      }
      for (const [id, buf] of Object.entries(doc.buffers)) {
        doc.buffers[id] = cropBuffer(buf, doc.width, doc.height, rect);
      }
      doc.width = rect.width;
      doc.height = rect.height;
      doc.selection = null;
      return { type: op.type, changed: true, details: { rect } };
    }

    case 'trim': {
      let minX = doc.width;
      let minY = doc.height;
      let maxX = -1;
      let maxY = -1;
      for (const buf of Object.values(doc.buffers)) {
        const b = getBufferBounds(buf, doc.width, doc.height);
        if (!b) continue;
        if (b.x < minX) minX = b.x;
        if (b.y < minY) minY = b.y;
        if (b.x + b.width - 1 > maxX) maxX = b.x + b.width - 1;
        if (b.y + b.height - 1 > maxY) maxY = b.y + b.height - 1;
      }
      if (maxX < minX || maxY < minY) {
        return { type: op.type, changed: false, details: { message: 'Canvas is completely empty' } };
      }
      const rect = { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
      for (const [id, buf] of Object.entries(doc.buffers)) {
        doc.buffers[id] = cropBuffer(buf, doc.width, doc.height, rect);
      }
      doc.width = rect.width;
      doc.height = rect.height;
      doc.selection = null;
      return { type: op.type, changed: true, details: { rect } };
    }

    case 'flip': {
      const scope = op.scope ?? 'cel';
      if (scope === 'document') {
        for (const [id, buf] of Object.entries(doc.buffers)) {
          doc.buffers[id] = flipBuffer(buf, doc.width, doc.height, op.direction, null);
        }
        return { type: op.type, changed: true };
      }
      const layer = resolveLayer(doc, op.layer);
      if (layer.locked) throw new Error(`Layer "${layer.name}" is locked`);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const frame = doc.frames[frameIdx];
      const cel = doc.cels[celKey(layer.id, frame.id)];
      if (!cel || !doc.buffers[cel.bufferId]) return { type: op.type, changed: false };
      doc.buffers[cel.bufferId] = flipBuffer(
        doc.buffers[cel.bufferId],
        doc.width,
        doc.height,
        op.direction,
        doc.selection,
      );
      return { type: op.type, changed: true };
    }

    case 'rotate': {
      let newW = doc.width;
      let newH = doc.height;
      for (const [id, buf] of Object.entries(doc.buffers)) {
        const res = rotateBuffer(buf, doc.width, doc.height, op.angle);
        doc.buffers[id] = res.data;
        newW = res.width;
        newH = res.height;
      }
      if (Object.keys(doc.buffers).length === 0 && (op.angle === 90 || op.angle === 270)) {
        newW = doc.height;
        newH = doc.width;
      }
      doc.width = newW;
      doc.height = newH;
      doc.selection = null;
      return { type: op.type, changed: true, details: { width: newW, height: newH } };
    }

    case 'shift': {
      const layer = resolveLayer(doc, op.layer);
      if (layer.locked) throw new Error(`Layer "${layer.name}" is locked`);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const frame = doc.frames[frameIdx];
      const cel = doc.cels[celKey(layer.id, frame.id)];
      if (!cel || !doc.buffers[cel.bufferId]) return { type: op.type, changed: false };
      doc.buffers[cel.bufferId] = shiftBuffer(
        doc.buffers[cel.bufferId],
        doc.width,
        doc.height,
        op.dx,
        op.dy,
        op.wrap ?? false,
        doc.selection,
      );
      return { type: op.type, changed: true };
    }

    // Layers
    case 'layer-add': {
      const id = generateId('layer');
      const name = op.name ?? `Layer ${doc.layers.length + 1}`;
      const newLayer: Layer = {
        id,
        name,
        visible: true,
        locked: false,
        opacity: op.opacity ?? 255,
        blendMode: op.blendMode ?? 'normal',
      };
      if (op.index !== undefined && op.index >= 0 && op.index <= doc.layers.length) {
        doc.layers.splice(op.index, 0, newLayer);
      } else {
        doc.layers.push(newLayer);
      }
      doc.activeLayerId = id;
      return { type: op.type, changed: true, details: { layer: newLayer } };
    }

    case 'layer-remove': {
      if (doc.layers.length <= 1) {
        throw new Error('Cannot remove the last remaining layer');
      }
      const layer = resolveLayer(doc, op.layer);
      const idx = doc.layers.findIndex((l) => l.id === layer.id);
      doc.layers.splice(idx, 1);
      for (const frame of doc.frames) {
        delete doc.cels[celKey(layer.id, frame.id)];
      }
      gcUnusedBuffers(doc);
      if (doc.activeLayerId === layer.id) {
        doc.activeLayerId = doc.layers[Math.max(0, idx - 1)].id;
      }
      return { type: op.type, changed: true, details: { removedLayerId: layer.id } };
    }

    case 'layer-rename': {
      const layer = resolveLayer(doc, op.layer);
      layer.name = op.name;
      return { type: op.type, changed: true, details: { layerId: layer.id, name: layer.name } };
    }

    case 'layer-visibility': {
      const layer = resolveLayer(doc, op.layer);
      layer.visible = op.visible;
      return { type: op.type, changed: true, details: { layerId: layer.id, visible: layer.visible } };
    }

    case 'layer-lock': {
      const layer = resolveLayer(doc, op.layer);
      layer.locked = op.locked;
      return { type: op.type, changed: true, details: { layerId: layer.id, locked: layer.locked } };
    }

    case 'layer-opacity': {
      const layer = resolveLayer(doc, op.layer);
      layer.opacity = Math.max(0, Math.min(255, Math.round(op.opacity)));
      return { type: op.type, changed: true, details: { layerId: layer.id, opacity: layer.opacity } };
    }

    case 'layer-blend': {
      const layer = resolveLayer(doc, op.layer);
      layer.blendMode = op.blendMode;
      return { type: op.type, changed: true, details: { layerId: layer.id, blendMode: layer.blendMode } };
    }

    case 'layer-move': {
      const layer = resolveLayer(doc, op.layer);
      const fromIdx = doc.layers.findIndex((l) => l.id === layer.id);
      const toIdx = Math.max(0, Math.min(doc.layers.length - 1, op.toIndex));
      if (fromIdx === toIdx) return { type: op.type, changed: false };
      doc.layers.splice(fromIdx, 1);
      doc.layers.splice(toIdx, 0, layer);
      return { type: op.type, changed: true, details: { layerId: layer.id, fromIdx, toIdx } };
    }

    case 'layer-duplicate': {
      const src = resolveLayer(doc, op.layer);
      const idx = doc.layers.findIndex((l) => l.id === src.id);
      const newLayer: Layer = {
        ...src,
        id: generateId('layer'),
        name: op.name ?? `${src.name} Copy`,
      };
      doc.layers.splice(idx + 1, 0, newLayer);
      for (const frame of doc.frames) {
        const srcCel = doc.cels[celKey(src.id, frame.id)];
        if (srcCel && doc.buffers[srcCel.bufferId]) {
          const newBufId = generateId('buf');
          doc.buffers[newBufId] = cloneBuffer(doc.buffers[srcCel.bufferId]);
          doc.cels[celKey(newLayer.id, frame.id)] = {
            layerId: newLayer.id,
            frameId: frame.id,
            bufferId: newBufId,
          };
        }
      }
      doc.activeLayerId = newLayer.id;
      return { type: op.type, changed: true, details: { layer: newLayer } };
    }

    case 'layer-merge-down': {
      const upper = resolveLayer(doc, op.layer);
      const upperIdx = doc.layers.findIndex((l) => l.id === upper.id);
      if (upperIdx <= 0) {
        throw new Error('Cannot merge down the bottom-most layer');
      }
      const lower = doc.layers[upperIdx - 1];
      for (let f = 0; f < doc.frames.length; f++) {
        const frame = doc.frames[f];
        const upCel = doc.cels[celKey(upper.id, frame.id)];
        const upBuf = upCel ? doc.buffers[upCel.bufferId] : undefined;
        if (!upBuf) continue;
        const lowCel = doc.cels[celKey(lower.id, frame.id)];
        const lowBuf = lowCel && doc.buffers[lowCel.bufferId]
          ? cloneBuffer(doc.buffers[lowCel.bufferId])
          : createBuffer(doc.width, doc.height);
        blendBufferOnto(lowBuf, upBuf, upper.opacity, upper.blendMode);
        const newBufId = generateId('buf');
        doc.buffers[newBufId] = lowBuf;
        doc.cels[celKey(lower.id, frame.id)] = {
          layerId: lower.id,
          frameId: frame.id,
          bufferId: newBufId,
        };
      }
      doc.layers.splice(upperIdx, 1);
      for (const frame of doc.frames) {
        delete doc.cels[celKey(upper.id, frame.id)];
      }
      gcUnusedBuffers(doc);
      doc.activeLayerId = lower.id;
      return { type: op.type, changed: true, details: { mergedIntoLayerId: lower.id } };
    }

    case 'layer-flatten': {
      const flatLayer: Layer = {
        id: generateId('layer'),
        name: 'Flattened',
        visible: true,
        locked: false,
        opacity: 255,
        blendMode: 'normal',
      };
      const newCels: PixelDocument['cels'] = {};
      const newBuffers: PixelDocument['buffers'] = {};
      for (let f = 0; f < doc.frames.length; f++) {
        const comp = compositeFrame(doc, f);
        if (!isBufferEmpty(comp)) {
          const bufId = generateId('buf');
          newBuffers[bufId] = comp;
          newCels[celKey(flatLayer.id, doc.frames[f].id)] = {
            layerId: flatLayer.id,
            frameId: doc.frames[f].id,
            bufferId: bufId,
          };
        }
      }
      doc.layers = [flatLayer];
      doc.cels = newCels;
      doc.buffers = newBuffers;
      doc.activeLayerId = flatLayer.id;
      return { type: op.type, changed: true, details: { layerId: flatLayer.id } };
    }

    case 'layer-select': {
      const layer = resolveLayer(doc, op.layer);
      doc.activeLayerId = layer.id;
      return { type: op.type, changed: true, details: { activeLayerId: layer.id } };
    }

    // Animation: Frames, Cels & Tags
    case 'frame-add': {
      const insertAt =
        op.index !== undefined
          ? Math.max(0, Math.min(doc.frames.length, op.index))
          : doc.activeFrameIndex + 1;
      const prevFrame = doc.frames[Math.max(0, insertAt - 1)];
      const newFrame = {
        id: generateId('frame'),
        durationMs: Math.max(10, Math.round(op.durationMs ?? prevFrame?.durationMs ?? 100)),
      };
      doc.frames.splice(insertAt, 0, newFrame);

      if (op.duplicatePrevious && prevFrame) {
        for (const layer of doc.layers) {
          const prevCel = doc.cels[celKey(layer.id, prevFrame.id)];
          if (prevCel && doc.buffers[prevCel.bufferId]) {
            const newBufId = generateId('buf');
            doc.buffers[newBufId] = cloneBuffer(doc.buffers[prevCel.bufferId]);
            doc.cels[celKey(layer.id, newFrame.id)] = {
              layerId: layer.id,
              frameId: newFrame.id,
              bufferId: newBufId,
            };
          }
        }
      }
      doc.activeFrameIndex = insertAt;
      return { type: op.type, changed: true, details: { frameIndex: insertAt, frame: newFrame } };
    }

    case 'frame-duplicate': {
      const srcIdx = resolveFrameIndex(doc, op.frame);
      const srcFrame = doc.frames[srcIdx];
      const newFrame = {
        id: generateId('frame'),
        durationMs: srcFrame.durationMs,
      };
      const insertAt = srcIdx + 1;
      doc.frames.splice(insertAt, 0, newFrame);
      for (const layer of doc.layers) {
        const srcCel = doc.cels[celKey(layer.id, srcFrame.id)];
        if (srcCel && doc.buffers[srcCel.bufferId]) {
          const newBufId = generateId('buf');
          doc.buffers[newBufId] = cloneBuffer(doc.buffers[srcCel.bufferId]);
          doc.cels[celKey(layer.id, newFrame.id)] = {
            layerId: layer.id,
            frameId: newFrame.id,
            bufferId: newBufId,
          };
        }
      }
      doc.activeFrameIndex = insertAt;
      return { type: op.type, changed: true, details: { frameIndex: insertAt, frame: newFrame } };
    }

    case 'frame-remove': {
      if (doc.frames.length <= 1) {
        throw new Error('Cannot remove the last remaining frame');
      }
      const idx = resolveFrameIndex(doc, op.frame);
      const [removed] = doc.frames.splice(idx, 1);
      for (const layer of doc.layers) {
        delete doc.cels[celKey(layer.id, removed.id)];
      }
      gcUnusedBuffers(doc);
      // Adjust tags
      doc.tags = doc.tags
        .map((t) => ({
          ...t,
          from: Math.min(t.from, doc.frames.length - 1),
          to: Math.min(t.to, doc.frames.length - 1),
        }))
        .filter((t) => t.from <= t.to);
      doc.activeFrameIndex = Math.min(doc.activeFrameIndex, doc.frames.length - 1);
      return { type: op.type, changed: true, details: { removedFrameIndex: idx } };
    }

    case 'frame-duration': {
      const idx = resolveFrameIndex(doc, op.frame);
      doc.frames[idx].durationMs = Math.max(10, Math.round(op.durationMs));
      return {
        type: op.type,
        changed: true,
        details: { frameIndex: idx, durationMs: doc.frames[idx].durationMs },
      };
    }

    case 'frame-move': {
      const fromIdx = resolveFrameIndex(doc, op.frame);
      const toIdx = Math.max(0, Math.min(doc.frames.length - 1, op.toIndex));
      if (fromIdx === toIdx) return { type: op.type, changed: false };
      const [moved] = doc.frames.splice(fromIdx, 1);
      doc.frames.splice(toIdx, 0, moved);
      doc.activeFrameIndex = toIdx;
      return { type: op.type, changed: true, details: { fromIdx, toIdx } };
    }

    case 'frame-select': {
      const idx = resolveFrameIndex(doc, op.frame);
      doc.activeFrameIndex = idx;
      return { type: op.type, changed: true, details: { activeFrameIndex: idx } };
    }

    case 'cel-clear': {
      const layer = resolveLayer(doc, op.layer);
      if (layer.locked) throw new Error(`Layer "${layer.name}" is locked`);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const key = celKey(layer.id, doc.frames[frameIdx].id);
      const existed = Boolean(doc.cels[key]);
      delete doc.cels[key];
      gcUnusedBuffers(doc);
      return { type: op.type, changed: existed };
    }

    case 'cel-copy': {
      const fromLayer = resolveLayer(doc, op.fromLayer);
      const toLayer = resolveLayer(doc, op.toLayer ?? op.fromLayer);
      if (toLayer.locked) throw new Error(`Layer "${toLayer.name}" is locked`);
      const fromIdx = resolveFrameIndex(doc, op.fromFrame);
      const toIdx = resolveFrameIndex(doc, op.toFrame);
      const srcCel = doc.cels[celKey(fromLayer.id, doc.frames[fromIdx].id)];
      const dstKey = celKey(toLayer.id, doc.frames[toIdx].id);
      if (!srcCel || !doc.buffers[srcCel.bufferId]) {
        delete doc.cels[dstKey];
      } else {
        const newBufId = generateId('buf');
        doc.buffers[newBufId] = cloneBuffer(doc.buffers[srcCel.bufferId]);
        doc.cels[dstKey] = {
          layerId: toLayer.id,
          frameId: doc.frames[toIdx].id,
          bufferId: newBufId,
        };
      }
      gcUnusedBuffers(doc);
      return { type: op.type, changed: true };
    }

    case 'cel-link': {
      const fromLayer = resolveLayer(doc, op.fromLayer);
      const toLayer = resolveLayer(doc, op.toLayer ?? op.fromLayer);
      if (toLayer.locked) throw new Error(`Layer "${toLayer.name}" is locked`);
      const fromIdx = resolveFrameIndex(doc, op.fromFrame);
      const toIdx = resolveFrameIndex(doc, op.toFrame);
      ensureCelBuffer(doc, fromLayer.id, fromIdx, false);
      const srcCel = doc.cels[celKey(fromLayer.id, doc.frames[fromIdx].id)]!;
      doc.cels[celKey(toLayer.id, doc.frames[toIdx].id)] = {
        layerId: toLayer.id,
        frameId: doc.frames[toIdx].id,
        bufferId: srcCel.bufferId,
      };
      gcUnusedBuffers(doc);
      return { type: op.type, changed: true, details: { sharedBufferId: srcCel.bufferId } };
    }

    case 'cel-unlink': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const key = celKey(layer.id, doc.frames[frameIdx].id);
      const cel = doc.cels[key];
      if (!cel || !doc.buffers[cel.bufferId]) return { type: op.type, changed: false };
      const newBufId = generateId('buf');
      doc.buffers[newBufId] = cloneBuffer(doc.buffers[cel.bufferId]);
      doc.cels[key] = { ...cel, bufferId: newBufId };
      return { type: op.type, changed: true, details: { bufferId: newBufId } };
    }

    case 'tag-add': {
      const from = Math.max(0, Math.min(doc.frames.length - 1, Math.round(op.from)));
      const to = Math.max(from, Math.min(doc.frames.length - 1, Math.round(op.to)));
      const tag = {
        id: generateId('tag'),
        name: op.name,
        from,
        to,
        direction: op.direction ?? ('forward' as TagDirection),
        color: op.color ?? '#5fcde4',
      };
      doc.tags.push(tag);
      return { type: op.type, changed: true, details: { tag } };
    }

    case 'tag-remove': {
      const idx = doc.tags.findIndex((t) => t.id === op.nameOrId || t.name === op.nameOrId);
      if (idx === -1) throw new Error(`Animation tag not found: "${op.nameOrId}"`);
      const [removed] = doc.tags.splice(idx, 1);
      return { type: op.type, changed: true, details: { removed } };
    }
  }
}

export function applyOperations(doc: PixelDocument, ops: Operation[]): OperationResult[] {
  const results: OperationResult[] = [];
  for (const op of ops) {
    results.push(applyOperation(doc, op));
  }
  return results;
}
