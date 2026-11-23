import {
  celKey,
  type Anchor,
  type BlendMode,
  type BrushConfig,
  type CelBuffer,
  type CelRef,
  type FlipDirection,
  type Layer,
  type MultiSelectMode,
  type PixelDocument,
  type Point,
  type Rect,
  type RotateAngle,
  type SelectionMode,
  type TagDirection,
} from './types.js';
import { getPalettePreset, normalizeHex, parseColor, rgbaToHex } from './color.js';
import {
  base64ToUint8,
  blendPixelOver,
  cloneBuffer,
  cloneCelBuffer,
  createBuffer,
  createCelBuffer,
  expandCelBufferToCover,
  getBufferBounds,
  getPixel,
  isBufferEmpty,
  renderCelToCanvasBuffer,
} from './pixel-buffer.js';
import { blendPositionedBufferOnto, compositeFrame } from './blend.js';
import {
  clearSelectedPixels,
  getSelectionBounds,
  invertSelection,
  isSelected,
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
  computeAnchorOffset,
  flipBuffer,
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
      layers?: LayerSelector[];
      frame?: number;
      frames?: number[];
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
      layers?: LayerSelector[];
      frame?: number;
      frames?: number[];
    }
  // Layers
  | {
      type: 'layer-add';
      name?: string;
      opacity?: number;
      blendMode?: BlendMode;
      index?: number;
    }
  | { type: 'layer-remove'; layer?: LayerSelector; layers?: LayerSelector[] }
  | { type: 'layer-rename'; layer?: LayerSelector; name: string }
  | { type: 'layer-visibility'; layer?: LayerSelector; layers?: LayerSelector[]; visible: boolean }
  | { type: 'layer-lock'; layer?: LayerSelector; layers?: LayerSelector[]; locked: boolean }
  | { type: 'layer-opacity'; layer?: LayerSelector; layers?: LayerSelector[]; opacity: number }
  | { type: 'layer-blend'; layer?: LayerSelector; layers?: LayerSelector[]; blendMode: BlendMode }
  | { type: 'layer-move'; layer?: LayerSelector; toIndex: number }
  | { type: 'layer-reorder'; layers: LayerSelector[]; toIndex: number }
  | { type: 'layer-duplicate'; layer?: LayerSelector; layers?: LayerSelector[]; name?: string }
  | { type: 'layer-merge-down'; layer?: LayerSelector }
  | { type: 'layer-merge'; layers?: LayerSelector[] }
  | { type: 'layer-flatten' }
  | {
      type: 'layer-select';
      layer?: LayerSelector;
      layers?: LayerSelector[];
      mode?: MultiSelectMode;
      anchorLayer?: LayerSelector;
    }
  // Frames, Cels & Tags
  | { type: 'frame-add'; durationMs?: number; index?: number; duplicatePrevious?: boolean }
  | { type: 'frame-duplicate'; frame?: number; frames?: number[] }
  | { type: 'frame-remove'; frame?: number; frames?: number[] }
  | { type: 'frame-duration'; frame?: number; frames?: number[]; durationMs: number }
  | { type: 'frame-move'; frame: number; toIndex: number }
  | { type: 'frame-reorder'; frames: number[]; toIndex: number }
  | {
      type: 'frame-select';
      frame?: number;
      frames?: number[];
      mode?: MultiSelectMode;
      anchorFrame?: number;
    }
  | {
      type: 'cel-clear';
      layer?: LayerSelector;
      layers?: LayerSelector[];
      frame?: number;
      frames?: number[];
    }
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
  | { type: 'cel-crop-to-canvas'; layer?: LayerSelector; frame?: number }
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

export function resolveLayers(
  doc: PixelDocument,
  layers?: LayerSelector[],
  single?: LayerSelector,
  fallbackToSelected = false,
): Layer[] {
  if (layers && layers.length > 0) {
    const seen = new Set<string>();
    const out: Layer[] = [];
    for (const sel of layers) {
      const l = resolveLayer(doc, sel);
      if (!seen.has(l.id)) {
        seen.add(l.id);
        out.push(l);
      }
    }
    return out;
  }
  if (single !== undefined) {
    return [resolveLayer(doc, single)];
  }
  if (fallbackToSelected && doc.selectedLayerIds.length > 0) {
    const selSet = new Set(doc.selectedLayerIds);
    const out = doc.layers.filter((l) => selSet.has(l.id));
    if (out.length > 0) return out;
  }
  return [resolveLayer(doc)];
}

export function resolveFrameIndex(doc: PixelDocument, frame?: number): number {
  const idx = frame === undefined ? doc.activeFrameIndex : frame;
  if (idx < 0 || idx >= doc.frames.length) {
    throw new Error(`Frame index out of range: ${idx} (total frames: ${doc.frames.length})`);
  }
  return idx;
}

export function resolveFrameIndices(
  doc: PixelDocument,
  frames?: number[],
  single?: number,
  fallbackToSelected = false,
): number[] {
  if (frames && frames.length > 0) {
    const set = new Set<number>();
    for (const f of frames) {
      set.add(resolveFrameIndex(doc, f));
    }
    return [...set].sort((a, b) => a - b);
  }
  if (single !== undefined) {
    return [resolveFrameIndex(doc, single)];
  }
  if (fallbackToSelected && doc.selectedFrameIndices.length > 0) {
    const valid = doc.selectedFrameIndices.filter((i) => i >= 0 && i < doc.frames.length);
    if (valid.length > 0) return [...new Set(valid)].sort((a, b) => a - b);
  }
  return [resolveFrameIndex(doc)];
}

/**
 * Pure block-reorder helper: moves items at `selectedIndices` as a contiguous block
 * before gap `insertBeforeIndex` (0..items.length), preserving relative order of moved items.
 */
export function reorderArrayBlock<T>(
  items: T[],
  selectedIndices: number[],
  insertBeforeIndex: number,
): T[] {
  const sortedSel = [...new Set(selectedIndices)]
    .filter((i) => i >= 0 && i < items.length)
    .sort((a, b) => a - b);
  if (sortedSel.length === 0) return [...items];

  const selSet = new Set(sortedSel);
  const clampedGap = Math.max(0, Math.min(items.length, Math.round(insertBeforeIndex)));
  const moving = sortedSel.map((i) => items[i]);
  const remaining = items.filter((_, i) => !selSet.has(i));
  const removedBefore = sortedSel.filter((i) => i < clampedGap).length;
  const adjustedInsert = Math.max(0, Math.min(remaining.length, clampedGap - removedBefore));

  return [...remaining.slice(0, adjustedInsert), ...moving, ...remaining.slice(adjustedInsert)];
}

function getLinkedCels(doc: PixelDocument, bufferId: string): CelRef[] {
  return Object.values(doc.cels).filter((c) => c.bufferId === bufferId);
}

/**
 * Gets or creates the mutable CelRef + CelBuffer for a layer & frame,
 * optionally expanding the buffer to cover `coverRect` (in canvas coords) without clipping off-canvas pixels.
 */
export function ensureCelBuffer(
  doc: PixelDocument,
  layerId: string,
  frameIndex: number,
  checkLocked = true,
  coverRect?: Rect,
): { cel: CelRef; buffer: CelBuffer } {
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
    const buffer = doc.buffers[existing.bufferId];
    if (coverRect) {
      expandCelBufferToCover(existing, buffer, coverRect, getLinkedCels(doc, existing.bufferId));
    }
    return { cel: existing, buffer };
  }

  const rect = coverRect ?? { x: 0, y: 0, width: doc.width, height: doc.height };
  const initX = Math.min(0, Math.floor(rect.x));
  const initY = Math.min(0, Math.floor(rect.y));
  const initMaxX = Math.max(doc.width, Math.ceil(rect.x + rect.width));
  const initMaxY = Math.max(doc.height, Math.ceil(rect.y + rect.height));

  const bufferId = generateId('buf');
  const buffer = createCelBuffer(initMaxX - initX, initMaxY - initY);
  const cel: CelRef = {
    layerId: layer.id,
    frameId: frame.id,
    bufferId,
    x: initX,
    y: initY,
  };
  doc.buffers[bufferId] = buffer;
  doc.cels[key] = cel;
  return { cel, buffer };
}

export function getCelEntry(
  doc: PixelDocument,
  layerId: string,
  frameIndex: number,
): { cel: CelRef; buffer: CelBuffer } | null {
  const frame = doc.frames[frameIndex];
  if (!frame) return null;
  const cel = doc.cels[celKey(layerId, frame.id)];
  if (!cel) return null;
  const buffer = doc.buffers[cel.bufferId];
  if (!buffer) return null;
  return { cel, buffer };
}

/**
 * Convenience accessor returning canvas-clipped RGBA buffer (for backward-compatible reads).
 */
export function getCelBuffer(
  doc: PixelDocument,
  layerId: string,
  frameIndex: number,
): Uint8ClampedArray | null {
  const entry = getCelEntry(doc, layerId, frameIndex);
  if (!entry) return null;
  return renderCelToCanvasBuffer(entry.cel, entry.buffer, doc.width, doc.height);
}

function collectScopedCelEntries(
  doc: PixelDocument,
  scope: 'cel' | 'layer' | 'all',
  layerSel?: LayerSelector,
  frameSel?: number,
): Array<{ cel: CelRef; buffer: CelBuffer }> {
  const uniqueIds = new Set<string>();
  const out: Array<{ cel: CelRef; buffer: CelBuffer }> = [];

  const pushCel = (layerId: string, frameIdx: number) => {
    const entry = getCelEntry(doc, layerId, frameIdx);
    if (!entry) return;
    if (uniqueIds.has(entry.cel.bufferId)) return;
    uniqueIds.add(entry.cel.bufferId);
    out.push(entry);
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

function normalizeLayerSelection(doc: PixelDocument): void {
  const valid = new Set(doc.layers.map((l) => l.id));
  if (!valid.has(doc.activeLayerId)) {
    doc.activeLayerId = doc.layers[0]?.id ?? '';
  }
  const filtered = doc.selectedLayerIds.filter((id) => valid.has(id));
  if (filtered.length === 0 && doc.activeLayerId) {
    doc.selectedLayerIds = [doc.activeLayerId];
  } else {
    doc.selectedLayerIds = [...new Set(filtered)];
    if (doc.activeLayerId && !doc.selectedLayerIds.includes(doc.activeLayerId)) {
      doc.selectedLayerIds.push(doc.activeLayerId);
    }
  }
}

function normalizeFrameSelection(doc: PixelDocument): void {
  const maxIdx = Math.max(0, doc.frames.length - 1);
  doc.activeFrameIndex = Math.max(0, Math.min(maxIdx, doc.activeFrameIndex));
  const filtered = doc.selectedFrameIndices.filter((i) => Number.isInteger(i) && i >= 0 && i <= maxIdx);
  const set = new Set(filtered.length > 0 ? filtered : [doc.activeFrameIndex]);
  set.add(doc.activeFrameIndex);
  doc.selectedFrameIndices = [...set].sort((a, b) => a - b);
}

function pointsBoundingRect(points: Point[], pad = 0): Rect | undefined {
  if (points.length === 0) return undefined;
  let minX = points[0].x;
  let minY = points[0].y;
  let maxX = points[0].x;
  let maxY = points[0].y;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: Math.floor(minX - pad),
    y: Math.floor(minY - pad),
    width: Math.ceil(maxX - minX + 1 + pad * 2),
    height: Math.ceil(maxY - minY + 1 + pad * 2),
  };
}

function canvasRect(doc: PixelDocument): Rect {
  return { x: 0, y: 0, width: doc.width, height: doc.height };
}

function unionRects(a: Rect, b?: Rect): Rect {
  if (!b) return a;
  const minX = Math.min(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxX = Math.max(a.x + a.width, b.x + b.width);
  const maxY = Math.max(a.y + a.height, b.y + b.height);
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function mergeLayersInPlace(doc: PixelDocument, targetLayers: Layer[]): Layer {
  // Sort bottom-to-top according to current doc.layers stack order
  const idxMap = new Map(doc.layers.map((l, i) => [l.id, i]));
  const ordered = [...targetLayers].sort((a, b) => (idxMap.get(a.id) ?? 0) - (idxMap.get(b.id) ?? 0));
  const baseLayer = ordered[0];

  for (let f = 0; f < doc.frames.length; f++) {
    const frame = doc.frames[f];
    const contributing: Array<{ layer: Layer; cel: CelRef; buf: CelBuffer }> = [];
    for (const l of ordered) {
      const cel = doc.cels[celKey(l.id, frame.id)];
      const buf = cel ? doc.buffers[cel.bufferId] : undefined;
      if (cel && buf) {
        contributing.push({ layer: l, cel, buf });
      }
    }
    if (contributing.length === 0) continue;

    // Preserve full union bounding box (including off-canvas pixels!)
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const item of contributing) {
      if (item.cel.x < minX) minX = item.cel.x;
      if (item.cel.y < minY) minY = item.cel.y;
      if (item.cel.x + item.buf.width > maxX) maxX = item.cel.x + item.buf.width;
      if (item.cel.y + item.buf.height > maxY) maxY = item.cel.y + item.buf.height;
    }

    const outW = Math.max(1, maxX - minX);
    const outH = Math.max(1, maxY - minY);
    const mergedData = createBuffer(outW, outH);

    for (const item of contributing) {
      const isBase = item.layer.id === baseLayer.id;
      blendPositionedBufferOnto(
        mergedData,
        minX,
        minY,
        outW,
        outH,
        item.buf.data,
        item.cel.x,
        item.cel.y,
        item.buf.width,
        item.buf.height,
        isBase ? 255 : item.layer.opacity,
        isBase ? 'normal' : item.layer.blendMode,
      );
    }

    const newBufId = generateId('buf');
    doc.buffers[newBufId] = { width: outW, height: outH, data: mergedData };
    doc.cels[celKey(baseLayer.id, frame.id)] = {
      layerId: baseLayer.id,
      frameId: frame.id,
      bufferId: newBufId,
      x: minX,
      y: minY,
    };
  }

  const removeIds = new Set(ordered.slice(1).map((l) => l.id));
  doc.layers = doc.layers.filter((l) => !removeIds.has(l.id));
  for (const rid of removeIds) {
    for (const frame of doc.frames) {
      delete doc.cels[celKey(rid, frame.id)];
    }
  }
  gcUnusedBuffers(doc);
  doc.activeLayerId = baseLayer.id;
  doc.selectedLayerIds = [baseLayer.id];
  return baseLayer;
}

export function applyOperation(doc: PixelDocument, op: Operation): OperationResult {
  switch (op.type) {
    case 'set-pixels': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const cover = unionRects(canvasRect(doc), pointsBoundingRect(op.pixels));
      const { cel, buffer } = ensureCelBuffer(doc, layer.id, frameIdx, true, cover);
      const count = setPixelsBatch(
        buffer.data,
        buffer.width,
        buffer.height,
        op.pixels,
        doc.selection,
        op.blend ?? false,
        cel.x,
        cel.y,
      );
      return { type: op.type, changed: count > 0, details: { pixelsAffected: count } };
    }

    case 'stroke': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const pad = Math.ceil((op.brush?.size ?? 1) / 2) + 1;
      const cover = unionRects(canvasRect(doc), pointsBoundingRect(op.points, pad));
      const { cel, buffer } = ensureCelBuffer(doc, layer.id, frameIdx, true, cover);
      const count = paintStroke(
        buffer.data,
        buffer.width,
        buffer.height,
        op.points,
        op.color ?? doc.fgColor,
        op.brush,
        doc.selection,
        op.erase ?? false,
        cel.x,
        cel.y,
        doc.width,
        doc.height,
      );
      return { type: op.type, changed: count > 0, details: { pixelsAffected: count } };
    }

    case 'line': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const pad = Math.ceil((op.brush?.size ?? 1) / 2) + 1;
      const cover = unionRects(
        canvasRect(doc),
        pointsBoundingRect(
          [
            { x: op.x0, y: op.y0 },
            { x: op.x1, y: op.y1 },
          ],
          pad,
        ),
      );
      const { cel, buffer } = ensureCelBuffer(doc, layer.id, frameIdx, true, cover);
      const count = paintLine(
        buffer.data,
        buffer.width,
        buffer.height,
        op.x0,
        op.y0,
        op.x1,
        op.y1,
        op.color ?? doc.fgColor,
        op.brush,
        doc.selection,
        op.erase ?? false,
        cel.x,
        cel.y,
        doc.width,
        doc.height,
      );
      return { type: op.type, changed: count > 0, details: { pixelsAffected: count } };
    }

    case 'rect': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const pad = Math.ceil((op.brush?.size ?? 1) / 2) + 1;
      const cover = unionRects(canvasRect(doc), {
        x: op.x - pad,
        y: op.y - pad,
        width: op.width + pad * 2,
        height: op.height + pad * 2,
      });
      const { cel, buffer } = ensureCelBuffer(doc, layer.id, frameIdx, true, cover);
      const count = paintRect(
        buffer.data,
        buffer.width,
        buffer.height,
        op.x,
        op.y,
        op.width,
        op.height,
        op.color ?? doc.fgColor,
        op.filled ?? false,
        op.brush,
        doc.selection,
        op.erase ?? false,
        cel.x,
        cel.y,
        doc.width,
        doc.height,
      );
      return { type: op.type, changed: count > 0, details: { pixelsAffected: count } };
    }

    case 'ellipse': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const pad = Math.ceil((op.brush?.size ?? 1) / 2) + 1;
      const cover = unionRects(canvasRect(doc), {
        x: op.x - pad,
        y: op.y - pad,
        width: op.width + pad * 2,
        height: op.height + pad * 2,
      });
      const { cel, buffer } = ensureCelBuffer(doc, layer.id, frameIdx, true, cover);
      const count = paintEllipse(
        buffer.data,
        buffer.width,
        buffer.height,
        op.x,
        op.y,
        op.width,
        op.height,
        op.color ?? doc.fgColor,
        op.filled ?? false,
        op.brush,
        doc.selection,
        op.erase ?? false,
        cel.x,
        cel.y,
        doc.width,
        doc.height,
      );
      return { type: op.type, changed: count > 0, details: { pixelsAffected: count } };
    }

    case 'fill': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const { cel, buffer } = ensureCelBuffer(doc, layer.id, frameIdx, true, canvasRect(doc));
      const count = floodFill(
        buffer.data,
        buffer.width,
        buffer.height,
        op.x,
        op.y,
        op.color ?? doc.fgColor,
        op.tolerance ?? 0,
        op.contiguous ?? true,
        doc.selection,
        cel.x,
        cel.y,
        doc.width,
        doc.height,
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
      const targetLayers = resolveLayers(doc, op.layers, op.layer, true);
      const targetFrames = resolveFrameIndices(doc, op.frames, op.frame, false);
      let clearedAny = false;
      for (const layer of targetLayers) {
        if (layer.locked) continue;
        for (const fIdx of targetFrames) {
          const entry = getCelEntry(doc, layer.id, fIdx);
          if (!entry) continue;
          clearSelectedPixels(
            entry.buffer.data,
            entry.buffer.width,
            entry.buffer.height,
            doc.selection,
            entry.cel.x,
            entry.cel.y,
          );
          clearedAny = true;
        }
      }
      return { type: op.type, changed: clearedAny };
    }

    case 'paste-rgba': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const cover = unionRects(canvasRect(doc), {
        x: op.x,
        y: op.y,
        width: op.width,
        height: op.height,
      });
      const { cel, buffer } = ensureCelBuffer(doc, layer.id, frameIdx, true, cover);
      const raw = base64ToUint8(op.dataBase64);
      let count = 0;
      for (let sy = 0; sy < op.height; sy++) {
        for (let sx = 0; sx < op.width; sx++) {
          const sIdx = (sy * op.width + sx) * 4;
          if (sIdx + 3 >= raw.length) continue;
          const a = raw[sIdx + 3];
          if (a === 0) continue;
          blendPixelOver(
            buffer.data,
            buffer.width,
            buffer.height,
            op.x + sx - cel.x,
            op.y + sy - cel.y,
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
      const entries = collectScopedCelEntries(doc, op.scope ?? 'cel', op.layer, op.frame);
      for (const { cel, buffer } of entries) {
        adjustHSLBuffer(buffer.data, buffer.width, buffer.height, op, doc.selection, cel.x, cel.y);
      }
      return { type: op.type, changed: entries.length > 0, details: { buffersAffected: entries.length } };
    }

    case 'adjust-bc': {
      const entries = collectScopedCelEntries(doc, op.scope ?? 'cel', op.layer, op.frame);
      for (const { cel, buffer } of entries) {
        adjustBrightnessContrastBuffer(buffer.data, buffer.width, buffer.height, op, doc.selection, cel.x, cel.y);
      }
      return { type: op.type, changed: entries.length > 0, details: { buffersAffected: entries.length } };
    }

    case 'color-invert': {
      const entries = collectScopedCelEntries(doc, op.scope ?? 'cel', op.layer, op.frame);
      for (const { cel, buffer } of entries) {
        invertBufferColors(buffer.data, buffer.width, buffer.height, doc.selection, cel.x, cel.y);
      }
      return { type: op.type, changed: entries.length > 0, details: { buffersAffected: entries.length } };
    }

    case 'color-grayscale': {
      const entries = collectScopedCelEntries(doc, op.scope ?? 'cel', op.layer, op.frame);
      for (const { cel, buffer } of entries) {
        grayscaleBufferColors(buffer.data, buffer.width, buffer.height, doc.selection, cel.x, cel.y);
      }
      return { type: op.type, changed: entries.length > 0, details: { buffersAffected: entries.length } };
    }

    case 'color-replace': {
      const entries = collectScopedCelEntries(doc, op.scope ?? 'cel', op.layer, op.frame);
      let replaced = 0;
      for (const { cel, buffer } of entries) {
        replaced += replaceBufferColor(
          buffer.data,
          buffer.width,
          buffer.height,
          op.from,
          op.to,
          op.tolerance ?? 0,
          doc.selection,
          cel.x,
          cel.y,
        );
      }
      return { type: op.type, changed: replaced > 0, details: { pixelsReplaced: replaced } };
    }

    case 'auto-outline': {
      const entries = collectScopedCelEntries(doc, op.scope ?? 'cel', op.layer, op.frame);
      const mode = op.mode ?? '4-way';
      let total = 0;
      for (const { cel, buffer } of entries) {
        if (mode !== 'inside') {
          const b = getBufferBounds(buffer.data, buffer.width, buffer.height);
          if (b) {
            expandCelBufferToCover(
              cel,
              buffer,
              {
                x: cel.x + b.x - 1,
                y: cel.y + b.y - 1,
                width: b.width + 2,
                height: b.height + 2,
              },
              getLinkedCels(doc, cel.bufferId),
            );
          }
        }
        total += applyOutlineBuffer(
          buffer.data,
          buffer.width,
          buffer.height,
          op.color ?? doc.fgColor,
          mode,
          doc.selection,
          cel.x,
          cel.y,
        );
      }
      return { type: op.type, changed: total > 0, details: { pixelsAdded: total } };
    }

    // Transform & Sizing (non-destructive for oversized cels!)
    case 'resize-canvas': {
      const oldW = doc.width;
      const oldH = doc.height;
      const newW = Math.max(1, Math.min(2048, Math.round(op.width)));
      const newH = Math.max(1, Math.min(2048, Math.round(op.height)));
      const anchor = op.anchor ?? 'top-left';
      const { dx, dy } = computeAnchorOffset(oldW, oldH, newW, newH, anchor);

      // Shift all cel positions without truncating off-canvas pixels!
      for (const cel of Object.values(doc.cels)) {
        cel.x += dx;
        cel.y += dy;
      }

      if (op.fill && doc.layers.length > 0) {
        const fillCol = parseColor(op.fill);
        if (fillCol.a > 0) {
          const baseLayer = doc.layers[0];
          for (let f = 0; f < doc.frames.length; f++) {
            const { cel, buffer } = ensureCelBuffer(doc, baseLayer.id, f, false, {
              x: 0,
              y: 0,
              width: newW,
              height: newH,
            });
            for (let cy = 0; cy < newH; cy++) {
              for (let cx = 0; cx < newW; cx++) {
                const insideOld = cx >= dx && cx < dx + oldW && cy >= dy && cy < dy + oldH;
                if (insideOld) continue;
                const lx = cx - cel.x;
                const ly = cy - cel.y;
                const idx = (ly * buffer.width + lx) * 4;
                if (buffer.data[idx + 3] === 0) {
                  buffer.data[idx] = fillCol.r;
                  buffer.data[idx + 1] = fillCol.g;
                  buffer.data[idx + 2] = fillCol.b;
                  buffer.data[idx + 3] = fillCol.a;
                }
              }
            }
          }
        }
      }

      doc.width = newW;
      doc.height = newH;
      doc.selection = null;
      return { type: op.type, changed: true, details: { width: newW, height: newH, dx, dy } };
    }

    case 'resize-sprite': {
      const oldW = doc.width;
      const oldH = doc.height;
      const newW = Math.max(1, Math.min(2048, Math.round(op.width)));
      const newH = Math.max(1, Math.min(2048, Math.round(op.height)));
      const scaleX = newW / oldW;
      const scaleY = newH / oldH;

      for (const buf of Object.values(doc.buffers)) {
        const bw = Math.max(1, Math.round(buf.width * scaleX));
        const bh = Math.max(1, Math.round(buf.height * scaleY));
        buf.data = resizeBufferNearest(buf.data, buf.width, buf.height, bw, bh);
        buf.width = bw;
        buf.height = bh;
      }
      for (const cel of Object.values(doc.cels)) {
        cel.x = Math.round(cel.x * scaleX);
        cel.y = Math.round(cel.y * scaleY);
      }

      doc.width = newW;
      doc.height = newH;
      doc.selection = null;
      return { type: op.type, changed: true, details: { width: newW, height: newH } };
    }

    case 'crop': {
      const rect =
        op.x !== undefined && op.y !== undefined && op.width !== undefined && op.height !== undefined
          ? {
              x: Math.round(op.x),
              y: Math.round(op.y),
              width: Math.round(op.width),
              height: Math.round(op.height),
            }
          : getSelectionBounds(doc.selection);
      if (!rect) {
        throw new Error('Crop requires explicit rect (x, y, width, height) or an active selection');
      }
      if (rect.width <= 0 || rect.height <= 0) {
        throw new Error('Crop width and height must be positive');
      }
      // Non-destructive canvas crop: shift cel origins relative to new canvas origin
      for (const cel of Object.values(doc.cels)) {
        cel.x -= rect.x;
        cel.y -= rect.y;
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
      for (let f = 0; f < doc.frames.length; f++) {
        const comp = compositeFrame(doc, f, { ignoreVisibility: true });
        const b = getBufferBounds(comp, doc.width, doc.height);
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
      for (const cel of Object.values(doc.cels)) {
        cel.x -= rect.x;
        cel.y -= rect.y;
      }
      doc.width = rect.width;
      doc.height = rect.height;
      doc.selection = null;
      return { type: op.type, changed: true, details: { rect } };
    }

    case 'flip': {
      const scope = op.scope ?? 'cel';
      if (scope === 'document') {
        const oldSizes = new Map<string, { w: number; h: number }>();
        for (const [id, buf] of Object.entries(doc.buffers)) {
          oldSizes.set(id, { w: buf.width, h: buf.height });
          buf.data = flipBuffer(buf.data, buf.width, buf.height, op.direction, null);
        }
        for (const cel of Object.values(doc.cels)) {
          const sz = oldSizes.get(cel.bufferId);
          if (!sz) continue;
          if (op.direction === 'horizontal') cel.x = doc.width - (cel.x + sz.w);
          else cel.y = doc.height - (cel.y + sz.h);
        }
        return { type: op.type, changed: true };
      }

      const layer = resolveLayer(doc, op.layer);
      if (layer.locked) throw new Error(`Layer "${layer.name}" is locked`);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const entry = getCelEntry(doc, layer.id, frameIdx);
      if (!entry) return { type: op.type, changed: false };
      const { cel, buffer } = entry;

      if (!doc.selection) {
        buffer.data = flipBuffer(buffer.data, buffer.width, buffer.height, op.direction, null);
        if (op.direction === 'horizontal') cel.x = doc.width - (cel.x + buffer.width);
        else cel.y = doc.height - (cel.y + buffer.height);
        return { type: op.type, changed: true };
      }

      const selBounds = getSelectionBounds(doc.selection);
      if (!selBounds) return { type: op.type, changed: false };
      expandCelBufferToCover(cel, buffer, selBounds, getLinkedCels(doc, cel.bufferId));
      const srcCopy = cloneBuffer(buffer.data);
      for (let cy = selBounds.y; cy < selBounds.y + selBounds.height; cy++) {
        for (let cx = selBounds.x; cx < selBounds.x + selBounds.width; cx++) {
          if (!isSelected(doc.selection, cx, cy)) continue;
          const fx =
            op.direction === 'horizontal'
              ? selBounds.x + selBounds.width - 1 - (cx - selBounds.x)
              : cx;
          const fy =
            op.direction === 'vertical'
              ? selBounds.y + selBounds.height - 1 - (cy - selBounds.y)
              : cy;
          const sIdx = ((cy - cel.y) * buffer.width + (cx - cel.x)) * 4;
          const dIdx = ((fy - cel.y) * buffer.width + (fx - cel.x)) * 4;
          buffer.data[dIdx] = srcCopy[sIdx];
          buffer.data[dIdx + 1] = srcCopy[sIdx + 1];
          buffer.data[dIdx + 2] = srcCopy[sIdx + 2];
          buffer.data[dIdx + 3] = srcCopy[sIdx + 3];
        }
      }
      return { type: op.type, changed: true };
    }

    case 'rotate': {
      const oldW = doc.width;
      const oldH = doc.height;
      const oldSizes = new Map<string, { w: number; h: number }>();

      for (const [id, buf] of Object.entries(doc.buffers)) {
        oldSizes.set(id, { w: buf.width, h: buf.height });
        const res = rotateBuffer(buf.data, buf.width, buf.height, op.angle);
        buf.width = res.width;
        buf.height = res.height;
        buf.data = res.data;
      }

      for (const cel of Object.values(doc.cels)) {
        const sz = oldSizes.get(cel.bufferId);
        if (!sz) continue;
        const ox = cel.x;
        const oy = cel.y;
        if (op.angle === 90) {
          cel.x = oldH - (oy + sz.h);
          cel.y = ox;
        } else if (op.angle === 270) {
          cel.x = oy;
          cel.y = oldW - (ox + sz.w);
        } else {
          cel.x = oldW - (ox + sz.w);
          cel.y = oldH - (oy + sz.h);
        }
      }

      if (op.angle === 90 || op.angle === 270) {
        doc.width = oldH;
        doc.height = oldW;
      }
      doc.selection = null;
      return { type: op.type, changed: true, details: { width: doc.width, height: doc.height } };
    }

    case 'shift': {
      const ix = Math.round(op.dx);
      const iy = Math.round(op.dy);
      if (ix === 0 && iy === 0) return { type: op.type, changed: false };

      const targetLayers = resolveLayers(doc, op.layers, op.layer, true);
      const targetFrames = resolveFrameIndices(doc, op.frames, op.frame, true);

      let movedCount = 0;

      for (const layer of targetLayers) {
        if (layer.locked) {
          if (targetLayers.length === 1) throw new Error(`Layer "${layer.name}" is locked`);
          continue;
        }
        for (const fIdx of targetFrames) {
          const entry = getCelEntry(doc, layer.id, fIdx);
          if (!entry) continue;
          const { cel, buffer } = entry;

          // NON-DESTRUCTIVE MOVE: translate cel origin (x, y) without clipping pixels outside canvas!
          if (!doc.selection && !op.wrap) {
            cel.x += ix;
            cel.y += iy;
            movedCount++;
            continue;
          }

          if (op.wrap && !doc.selection) {
            // Wrap visible canvas area modulo canvas dimensions
            const canvasSnap = renderCelToCanvasBuffer(cel, buffer, doc.width, doc.height);
            const wrapped = shiftBuffer(canvasSnap, doc.width, doc.height, ix, iy, true, null);
            const newBufId = generateId('buf');
            doc.buffers[newBufId] = { width: doc.width, height: doc.height, data: wrapped };
            cel.bufferId = newBufId;
            cel.x = 0;
            cel.y = 0;
            movedCount++;
            continue;
          }

          if (doc.selection) {
            const selBounds = getSelectionBounds(doc.selection);
            if (!selBounds) continue;
            // Expand buffer to hold shifted selection even if pushed past canvas boundary!
            expandCelBufferToCover(
              cel,
              buffer,
              unionRects(selBounds, {
                x: selBounds.x + ix,
                y: selBounds.y + iy,
                width: selBounds.width,
                height: selBounds.height,
              }),
              getLinkedCels(doc, cel.bufferId),
            );
            const srcCopy = cloneBuffer(buffer.data);
            // Clear source selected pixels
            for (let cy = selBounds.y; cy < selBounds.y + selBounds.height; cy++) {
              for (let cx = selBounds.x; cx < selBounds.x + selBounds.width; cx++) {
                if (!isSelected(doc.selection, cx, cy)) continue;
                const idx = ((cy - cel.y) * buffer.width + (cx - cel.x)) * 4;
                buffer.data[idx] = 0;
                buffer.data[idx + 1] = 0;
                buffer.data[idx + 2] = 0;
                buffer.data[idx + 3] = 0;
              }
            }
            // Write shifted selected pixels
            for (let cy = selBounds.y; cy < selBounds.y + selBounds.height; cy++) {
              for (let cx = selBounds.x; cx < selBounds.x + selBounds.width; cx++) {
                if (!isSelected(doc.selection, cx, cy)) continue;
                let tx = cx + ix;
                let ty = cy + iy;
                if (op.wrap) {
                  tx = ((tx % doc.width) + doc.width) % doc.width;
                  ty = ((ty % doc.height) + doc.height) % doc.height;
                }
                const sIdx = ((cy - cel.y) * buffer.width + (cx - cel.x)) * 4;
                const dIdx = ((ty - cel.y) * buffer.width + (tx - cel.x)) * 4;
                if (dIdx >= 0 && dIdx + 3 < buffer.data.length) {
                  buffer.data[dIdx] = srcCopy[sIdx];
                  buffer.data[dIdx + 1] = srcCopy[sIdx + 1];
                  buffer.data[dIdx + 2] = srcCopy[sIdx + 2];
                  buffer.data[dIdx + 3] = srcCopy[sIdx + 3];
                }
              }
            }
            movedCount++;
          }
        }
      }
      gcUnusedBuffers(doc);
      return { type: op.type, changed: movedCount > 0, details: { celsMoved: movedCount, dx: ix, dy: iy } };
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
      doc.selectedLayerIds = [id];
      return { type: op.type, changed: true, details: { layer: newLayer } };
    }

    case 'layer-remove': {
      const targets = resolveLayers(doc, op.layers, op.layer, false);
      if (doc.layers.length - targets.length < 1) {
        throw new Error('Cannot remove all layers; at least one layer must remain');
      }
      const removeIds = new Set(targets.map((l) => l.id));
      const firstRemovedIdx = doc.layers.findIndex((l) => removeIds.has(l.id));
      doc.layers = doc.layers.filter((l) => !removeIds.has(l.id));
      for (const lid of removeIds) {
        for (const frame of doc.frames) {
          delete doc.cels[celKey(lid, frame.id)];
        }
      }
      gcUnusedBuffers(doc);
      if (removeIds.has(doc.activeLayerId)) {
        const nextIdx = Math.max(0, Math.min(doc.layers.length - 1, firstRemovedIdx - 1));
        doc.activeLayerId = doc.layers[nextIdx].id;
      }
      normalizeLayerSelection(doc);
      return {
        type: op.type,
        changed: true,
        details: { removedLayerIds: [...removeIds], removedLayerId: targets[0].id },
      };
    }

    case 'layer-rename': {
      const layer = resolveLayer(doc, op.layer);
      layer.name = op.name;
      return { type: op.type, changed: true, details: { layerId: layer.id, name: layer.name } };
    }

    case 'layer-visibility': {
      const targets = resolveLayers(doc, op.layers, op.layer, false);
      for (const l of targets) l.visible = op.visible;
      return {
        type: op.type,
        changed: targets.length > 0,
        details: { layerIds: targets.map((l) => l.id), visible: op.visible },
      };
    }

    case 'layer-lock': {
      const targets = resolveLayers(doc, op.layers, op.layer, false);
      for (const l of targets) l.locked = op.locked;
      return {
        type: op.type,
        changed: targets.length > 0,
        details: { layerIds: targets.map((l) => l.id), locked: op.locked },
      };
    }

    case 'layer-opacity': {
      const targets = resolveLayers(doc, op.layers, op.layer, false);
      const val = Math.max(0, Math.min(255, Math.round(op.opacity)));
      for (const l of targets) l.opacity = val;
      return {
        type: op.type,
        changed: targets.length > 0,
        details: { layerIds: targets.map((l) => l.id), opacity: val },
      };
    }

    case 'layer-blend': {
      const targets = resolveLayers(doc, op.layers, op.layer, false);
      for (const l of targets) l.blendMode = op.blendMode;
      return {
        type: op.type,
        changed: targets.length > 0,
        details: { layerIds: targets.map((l) => l.id), blendMode: op.blendMode },
      };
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

    case 'layer-reorder': {
      const targets = resolveLayers(doc, op.layers, undefined, true);
      const targetIds = new Set(targets.map((l) => l.id));
      const indices = doc.layers
        .map((l, idx) => (targetIds.has(l.id) ? idx : -1))
        .filter((idx) => idx >= 0);
      if (indices.length === 0) return { type: op.type, changed: false };

      const beforeOrder = doc.layers.map((l) => l.id).join(',');
      doc.layers = reorderArrayBlock(doc.layers, indices, op.toIndex);
      const afterOrder = doc.layers.map((l) => l.id).join(',');
      return {
        type: op.type,
        changed: beforeOrder !== afterOrder,
        details: { movedLayerIds: targets.map((l) => l.id), order: doc.layers.map((l) => l.name) },
      };
    }

    case 'layer-duplicate': {
      const targets = resolveLayers(doc, op.layers, op.layer, false);
      const idxMap = new Map(doc.layers.map((l, i) => [l.id, i]));
      const ordered = [...targets].sort((a, b) => (idxMap.get(a.id) ?? 0) - (idxMap.get(b.id) ?? 0));
      const highestIdx = idxMap.get(ordered[ordered.length - 1].id) ?? doc.layers.length - 1;
      const created: Layer[] = [];

      let insertPos = highestIdx + 1;
      for (const src of ordered) {
        const newLayer: Layer = {
          ...src,
          id: generateId('layer'),
          name: ordered.length === 1 && op.name ? op.name : `${src.name} Copy`,
        };
        doc.layers.splice(insertPos++, 0, newLayer);
        for (const frame of doc.frames) {
          const srcCel = doc.cels[celKey(src.id, frame.id)];
          const srcBuf = srcCel ? doc.buffers[srcCel.bufferId] : undefined;
          if (srcCel && srcBuf) {
            const newBufId = generateId('buf');
            doc.buffers[newBufId] = cloneCelBuffer(srcBuf);
            doc.cels[celKey(newLayer.id, frame.id)] = {
              layerId: newLayer.id,
              frameId: frame.id,
              bufferId: newBufId,
              x: srcCel.x,
              y: srcCel.y,
            };
          }
        }
        created.push(newLayer);
      }
      doc.activeLayerId = created[created.length - 1].id;
      doc.selectedLayerIds = created.map((l) => l.id);
      return {
        type: op.type,
        changed: created.length > 0,
        details: { layer: created[0], layers: created },
      };
    }

    case 'layer-merge-down': {
      const upper = resolveLayer(doc, op.layer);
      const upperIdx = doc.layers.findIndex((l) => l.id === upper.id);
      if (upperIdx <= 0) {
        throw new Error('Cannot merge down the bottom-most layer');
      }
      const lower = doc.layers[upperIdx - 1];
      const merged = mergeLayersInPlace(doc, [lower, upper]);
      return { type: op.type, changed: true, details: { mergedIntoLayerId: merged.id } };
    }

    case 'layer-merge': {
      const targets = resolveLayers(doc, op.layers, undefined, true);
      if (targets.length < 2) {
        throw new Error('Merging layers requires at least 2 layers');
      }
      const merged = mergeLayersInPlace(doc, targets);
      return {
        type: op.type,
        changed: true,
        details: { mergedIntoLayerId: merged.id, mergedCount: targets.length },
      };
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
          newBuffers[bufId] = { width: doc.width, height: doc.height, data: comp };
          newCels[celKey(flatLayer.id, doc.frames[f].id)] = {
            layerId: flatLayer.id,
            frameId: doc.frames[f].id,
            bufferId: bufId,
            x: 0,
            y: 0,
          };
        }
      }
      doc.layers = [flatLayer];
      doc.cels = newCels;
      doc.buffers = newBuffers;
      doc.activeLayerId = flatLayer.id;
      doc.selectedLayerIds = [flatLayer.id];
      return { type: op.type, changed: true, details: { layerId: flatLayer.id } };
    }

    case 'layer-select': {
      const mode: MultiSelectMode = op.mode ?? 'replace';
      const targets = resolveLayers(doc, op.layers, op.layer, false);
      const primary = targets[targets.length - 1];

      if (mode === 'replace') {
        doc.selectedLayerIds = targets.map((l) => l.id);
        doc.activeLayerId = primary.id;
      } else if (mode === 'add') {
        const set = new Set(doc.selectedLayerIds);
        for (const l of targets) set.add(l.id);
        doc.selectedLayerIds = doc.layers.filter((l) => set.has(l.id)).map((l) => l.id);
        doc.activeLayerId = primary.id;
      } else if (mode === 'toggle') {
        const set = new Set(doc.selectedLayerIds);
        for (const l of targets) {
          if (set.has(l.id)) {
            if (set.size > 1) set.delete(l.id);
          } else {
            set.add(l.id);
          }
        }
        doc.selectedLayerIds = doc.layers.filter((l) => set.has(l.id)).map((l) => l.id);
        if (set.has(primary.id)) {
          doc.activeLayerId = primary.id;
        } else if (!set.has(doc.activeLayerId)) {
          doc.activeLayerId = doc.selectedLayerIds[doc.selectedLayerIds.length - 1];
        }
      } else if (mode === 'range') {
        const anchor = op.anchorLayer !== undefined ? resolveLayer(doc, op.anchorLayer) : resolveLayer(doc);
        const aIdx = doc.layers.findIndex((l) => l.id === anchor.id);
        const bIdx = doc.layers.findIndex((l) => l.id === primary.id);
        const lo = Math.min(aIdx, bIdx);
        const hi = Math.max(aIdx, bIdx);
        doc.selectedLayerIds = doc.layers.slice(lo, hi + 1).map((l) => l.id);
        doc.activeLayerId = primary.id;
      }
      normalizeLayerSelection(doc);
      return {
        type: op.type,
        changed: true,
        details: { activeLayerId: doc.activeLayerId, selectedLayerIds: [...doc.selectedLayerIds] },
      };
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
          const prevBuf = prevCel ? doc.buffers[prevCel.bufferId] : undefined;
          if (prevCel && prevBuf) {
            const newBufId = generateId('buf');
            doc.buffers[newBufId] = cloneCelBuffer(prevBuf);
            doc.cels[celKey(layer.id, newFrame.id)] = {
              layerId: layer.id,
              frameId: newFrame.id,
              bufferId: newBufId,
              x: prevCel.x,
              y: prevCel.y,
            };
          }
        }
      }
      doc.activeFrameIndex = insertAt;
      doc.selectedFrameIndices = [insertAt];
      return { type: op.type, changed: true, details: { frameIndex: insertAt, frame: newFrame } };
    }

    case 'frame-duplicate': {
      const srcIndices = resolveFrameIndices(doc, op.frames, op.frame, false);
      const insertStart = srcIndices[srcIndices.length - 1] + 1;
      const newIndices: number[] = [];
      let offset = 0;

      for (const srcIdx of srcIndices) {
        const srcFrame = doc.frames[srcIdx];
        const newFrame = {
          id: generateId('frame'),
          durationMs: srcFrame.durationMs,
        };
        const at = insertStart + offset++;
        doc.frames.splice(at, 0, newFrame);
        for (const layer of doc.layers) {
          const srcCel = doc.cels[celKey(layer.id, srcFrame.id)];
          const srcBuf = srcCel ? doc.buffers[srcCel.bufferId] : undefined;
          if (srcCel && srcBuf) {
            const newBufId = generateId('buf');
            doc.buffers[newBufId] = cloneCelBuffer(srcBuf);
            doc.cels[celKey(layer.id, newFrame.id)] = {
              layerId: layer.id,
              frameId: newFrame.id,
              bufferId: newBufId,
              x: srcCel.x,
              y: srcCel.y,
            };
          }
        }
        newIndices.push(at);
      }

      doc.activeFrameIndex = newIndices[0];
      doc.selectedFrameIndices = newIndices;
      return {
        type: op.type,
        changed: newIndices.length > 0,
        details: { frameIndex: newIndices[0], frameIndices: newIndices },
      };
    }

    case 'frame-remove': {
      const removeIndices = resolveFrameIndices(doc, op.frames, op.frame, false);
      if (doc.frames.length - removeIndices.length < 1) {
        throw new Error('Cannot remove all frames; at least one frame must remain');
      }
      const removeSet = new Set(removeIndices);
      const removedFrames = doc.frames.filter((_, i) => removeSet.has(i));
      doc.frames = doc.frames.filter((_, i) => !removeSet.has(i));
      for (const rf of removedFrames) {
        for (const layer of doc.layers) {
          delete doc.cels[celKey(layer.id, rf.id)];
        }
      }
      gcUnusedBuffers(doc);
      doc.tags = doc.tags
        .map((t) => ({
          ...t,
          from: Math.min(t.from, doc.frames.length - 1),
          to: Math.min(t.to, doc.frames.length - 1),
        }))
        .filter((t) => t.from <= t.to);

      doc.activeFrameIndex = Math.min(removeIndices[0], doc.frames.length - 1);
      doc.selectedFrameIndices = [doc.activeFrameIndex];
      return {
        type: op.type,
        changed: true,
        details: { removedFrameIndex: removeIndices[0], removedFrameIndices: removeIndices },
      };
    }

    case 'frame-duration': {
      const targets = resolveFrameIndices(doc, op.frames, op.frame, false);
      const ms = Math.max(10, Math.round(op.durationMs));
      for (const idx of targets) {
        doc.frames[idx].durationMs = ms;
      }
      return {
        type: op.type,
        changed: targets.length > 0,
        details: { frameIndex: targets[0], frameIndices: targets, durationMs: ms },
      };
    }

    case 'frame-move': {
      const fromIdx = resolveFrameIndex(doc, op.frame);
      const toIdx = Math.max(0, Math.min(doc.frames.length - 1, op.toIndex));
      if (fromIdx === toIdx) return { type: op.type, changed: false };
      const [moved] = doc.frames.splice(fromIdx, 1);
      doc.frames.splice(toIdx, 0, moved);
      doc.activeFrameIndex = toIdx;
      doc.selectedFrameIndices = [toIdx];
      return { type: op.type, changed: true, details: { fromIdx, toIdx } };
    }

    case 'frame-reorder': {
      const indices = resolveFrameIndices(doc, op.frames, undefined, true);
      if (indices.length === 0) return { type: op.type, changed: false };

      const activeId = doc.frames[doc.activeFrameIndex]?.id;
      const selectedIds = new Set(indices.map((i) => doc.frames[i].id));
      const beforeOrder = doc.frames.map((f) => f.id).join(',');
      doc.frames = reorderArrayBlock(doc.frames, indices, op.toIndex);
      const afterOrder = doc.frames.map((f) => f.id).join(',');

      const newSelected = doc.frames
        .map((f, i) => (selectedIds.has(f.id) ? i : -1))
        .filter((i) => i >= 0);
      const newActive = doc.frames.findIndex((f) => f.id === activeId);
      doc.activeFrameIndex = newActive >= 0 ? newActive : newSelected[0] ?? 0;
      doc.selectedFrameIndices = newSelected.length > 0 ? newSelected : [doc.activeFrameIndex];
      normalizeFrameSelection(doc);

      return {
        type: op.type,
        changed: beforeOrder !== afterOrder,
        details: {
          activeFrameIndex: doc.activeFrameIndex,
          selectedFrameIndices: [...doc.selectedFrameIndices],
        },
      };
    }

    case 'frame-select': {
      const mode: MultiSelectMode = op.mode ?? 'replace';
      const targets = resolveFrameIndices(doc, op.frames, op.frame, false);
      const primary = targets[targets.length - 1];

      if (mode === 'replace') {
        doc.selectedFrameIndices = targets;
        doc.activeFrameIndex = primary;
      } else if (mode === 'add') {
        const set = new Set([...doc.selectedFrameIndices, ...targets]);
        doc.selectedFrameIndices = [...set].sort((a, b) => a - b);
        doc.activeFrameIndex = primary;
      } else if (mode === 'toggle') {
        const set = new Set(doc.selectedFrameIndices);
        for (const f of targets) {
          if (set.has(f)) {
            if (set.size > 1) set.delete(f);
          } else {
            set.add(f);
          }
        }
        doc.selectedFrameIndices = [...set].sort((a, b) => a - b);
        if (set.has(primary)) {
          doc.activeFrameIndex = primary;
        } else if (!set.has(doc.activeFrameIndex)) {
          doc.activeFrameIndex = doc.selectedFrameIndices[doc.selectedFrameIndices.length - 1];
        }
      } else if (mode === 'range') {
        const anchor = op.anchorFrame !== undefined ? resolveFrameIndex(doc, op.anchorFrame) : doc.activeFrameIndex;
        const lo = Math.min(anchor, primary);
        const hi = Math.max(anchor, primary);
        const range: number[] = [];
        for (let i = lo; i <= hi; i++) range.push(i);
        doc.selectedFrameIndices = range;
        doc.activeFrameIndex = primary;
      }
      normalizeFrameSelection(doc);
      return {
        type: op.type,
        changed: true,
        details: {
          activeFrameIndex: doc.activeFrameIndex,
          selectedFrameIndices: [...doc.selectedFrameIndices],
        },
      };
    }

    case 'cel-clear': {
      const targetLayers = resolveLayers(doc, op.layers, op.layer, false);
      const targetFrames = resolveFrameIndices(doc, op.frames, op.frame, false);
      let existed = false;
      for (const layer of targetLayers) {
        if (layer.locked) {
          if (targetLayers.length === 1) throw new Error(`Layer "${layer.name}" is locked`);
          continue;
        }
        for (const fIdx of targetFrames) {
          const key = celKey(layer.id, doc.frames[fIdx].id);
          if (doc.cels[key]) {
            delete doc.cels[key];
            existed = true;
          }
        }
      }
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
      const srcBuf = srcCel ? doc.buffers[srcCel.bufferId] : undefined;
      const dstKey = celKey(toLayer.id, doc.frames[toIdx].id);
      if (!srcCel || !srcBuf) {
        delete doc.cels[dstKey];
      } else {
        const newBufId = generateId('buf');
        doc.buffers[newBufId] = cloneCelBuffer(srcBuf);
        doc.cels[dstKey] = {
          layerId: toLayer.id,
          frameId: doc.frames[toIdx].id,
          bufferId: newBufId,
          x: srcCel.x,
          y: srcCel.y,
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
      const { cel: srcCel } = ensureCelBuffer(doc, fromLayer.id, fromIdx, false);
      doc.cels[celKey(toLayer.id, doc.frames[toIdx].id)] = {
        layerId: toLayer.id,
        frameId: doc.frames[toIdx].id,
        bufferId: srcCel.bufferId,
        x: srcCel.x,
        y: srcCel.y,
      };
      gcUnusedBuffers(doc);
      return { type: op.type, changed: true, details: { sharedBufferId: srcCel.bufferId } };
    }

    case 'cel-unlink': {
      const layer = resolveLayer(doc, op.layer);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const key = celKey(layer.id, doc.frames[frameIdx].id);
      const cel = doc.cels[key];
      const buf = cel ? doc.buffers[cel.bufferId] : undefined;
      if (!cel || !buf) return { type: op.type, changed: false };
      const newBufId = generateId('buf');
      doc.buffers[newBufId] = cloneCelBuffer(buf);
      doc.cels[key] = { ...cel, bufferId: newBufId };
      return { type: op.type, changed: true, details: { bufferId: newBufId } };
    }

    case 'cel-crop-to-canvas': {
      const layer = resolveLayer(doc, op.layer);
      if (layer.locked) throw new Error(`Layer "${layer.name}" is locked`);
      const frameIdx = resolveFrameIndex(doc, op.frame);
      const entry = getCelEntry(doc, layer.id, frameIdx);
      if (!entry) return { type: op.type, changed: false };
      const cropped = renderCelToCanvasBuffer(entry.cel, entry.buffer, doc.width, doc.height);
      const newBufId = generateId('buf');
      doc.buffers[newBufId] = { width: doc.width, height: doc.height, data: cropped };
      entry.cel.bufferId = newBufId;
      entry.cel.x = 0;
      entry.cel.y = 0;
      gcUnusedBuffers(doc);
      return { type: op.type, changed: true };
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
