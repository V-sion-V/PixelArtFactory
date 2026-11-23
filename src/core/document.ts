import type { PixelDocument, Rect } from './types.js';
import { getPalettePreset } from './color.js';
import { cloneCelBuffer, uint8ToBase64 } from './pixel-buffer.js';
import { cloneSelectionMask, extractSelectedBuffer } from './selection.js';
import {
  applyOperation,
  applyOperations,
  generateId,
  getCelEntry,
  resolveLayer,
  type Operation,
  type OperationResult,
} from './operations.js';

export interface CreateDocumentOptions {
  name?: string;
  width?: number;
  height?: number;
  palette?: string | string[];
  frameDurationMs?: number;
}

export function createDocument(options: CreateDocumentOptions = {}): PixelDocument {
  const width = Math.max(1, Math.min(2048, Math.round(options.width ?? 32)));
  const height = Math.max(1, Math.min(2048, Math.round(options.height ?? 32)));
  const palette = Array.isArray(options.palette)
    ? [...options.palette]
    : getPalettePreset(options.palette ?? 'endesga32');

  const layerId = generateId('layer');
  const frameId = generateId('frame');

  return {
    version: 1,
    name: options.name ?? 'Untitled',
    width,
    height,
    layers: [
      {
        id: layerId,
        name: 'Layer 1',
        visible: true,
        locked: false,
        opacity: 255,
        blendMode: 'normal',
      },
    ],
    frames: [
      {
        id: frameId,
        durationMs: Math.max(10, Math.round(options.frameDurationMs ?? 120)),
      },
    ],
    cels: {},
    buffers: {},
    palette,
    tags: [],
    activeLayerId: layerId,
    selectedLayerIds: [layerId],
    activeFrameIndex: 0,
    selectedFrameIndices: [0],
    fgColor: palette[0] ?? '#ffffff',
    bgColor: palette[palette.length - 1] ?? '#000000',
    selection: null,
  };
}

export function cloneDocument(doc: PixelDocument): PixelDocument {
  const buffers: PixelDocument['buffers'] = {};
  for (const [id, buf] of Object.entries(doc.buffers)) {
    buffers[id] = cloneCelBuffer(buf);
  }
  const cels: PixelDocument['cels'] = {};
  for (const [k, v] of Object.entries(doc.cels)) {
    cels[k] = { ...v };
  }
  return {
    ...doc,
    layers: doc.layers.map((l) => ({ ...l })),
    frames: doc.frames.map((f) => ({ ...f })),
    cels,
    buffers,
    palette: [...doc.palette],
    tags: doc.tags.map((t) => ({ ...t })),
    selectedLayerIds: [...doc.selectedLayerIds],
    selectedFrameIndices: [...doc.selectedFrameIndices],
    selection: cloneSelectionMask(doc.selection),
  };
}

export interface ClipboardData {
  rect: Rect;
  data: Uint8ClampedArray;
}

const NON_HISTORY_OPS = new Set<Operation['type']>([
  'layer-select',
  'frame-select',
  'set-fg-color',
  'set-bg-color',
  'swap-colors',
]);

export class DocumentManager {
  public doc: PixelDocument;
  private undoStack: PixelDocument[] = [];
  private redoStack: PixelDocument[] = [];
  private maxHistory: number;
  public clipboard: ClipboardData | null = null;
  private pendingUndoSnapshot: PixelDocument | null = null;

  constructor(initialDoc?: PixelDocument, maxHistory = 80) {
    this.doc = initialDoc ?? createDocument();
    this.maxHistory = maxHistory;
  }

  public loadDocument(doc: PixelDocument): void {
    this.doc = doc;
    this.undoStack = [];
    this.redoStack = [];
    this.pendingUndoSnapshot = null;
  }

  public pushSnapshot(snapshot?: PixelDocument): void {
    this.undoStack.push(snapshot ?? cloneDocument(this.doc));
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  public beginTransaction(): void {
    if (!this.pendingUndoSnapshot) {
      this.pendingUndoSnapshot = cloneDocument(this.doc);
    }
  }

  public commitTransaction(): void {
    if (this.pendingUndoSnapshot) {
      this.pushSnapshot(this.pendingUndoSnapshot);
      this.pendingUndoSnapshot = null;
    }
  }

  public cancelTransaction(): void {
    if (this.pendingUndoSnapshot) {
      this.doc = this.pendingUndoSnapshot;
      this.pendingUndoSnapshot = null;
    }
  }

  public execute(op: Operation, recordHistory = true): OperationResult {
    const shouldRecord = recordHistory && !this.pendingUndoSnapshot && !NON_HISTORY_OPS.has(op.type);
    const snapshot = shouldRecord ? cloneDocument(this.doc) : null;
    const result = applyOperation(this.doc, op);
    if (snapshot && result.changed) {
      this.pushSnapshot(snapshot);
    }
    return result;
  }

  public executeBatch(ops: Operation[], recordHistory = true): OperationResult[] {
    if (ops.length === 0) return [];
    const snapshot = recordHistory && !this.pendingUndoSnapshot ? cloneDocument(this.doc) : null;
    const results = applyOperations(this.doc, ops);
    if (snapshot && results.some((r) => r.changed)) {
      this.pushSnapshot(snapshot);
    }
    return results;
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(cloneDocument(this.doc));
    this.doc = prev;
    return true;
  }

  public redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(cloneDocument(this.doc));
    this.doc = next;
    return true;
  }

  public copySelection(): ClipboardData | null {
    const layer = resolveLayer(this.doc);
    const entry = getCelEntry(this.doc, layer.id, this.doc.activeFrameIndex);
    if (!entry) return null;
    const extracted = extractSelectedBuffer(
      entry.buffer.data,
      entry.buffer.width,
      entry.buffer.height,
      this.doc.selection,
      entry.cel.x,
      entry.cel.y,
    );
    if (!extracted) return null;
    this.clipboard = extracted;
    return extracted;
  }

  public cutSelection(): ClipboardData | null {
    const copied = this.copySelection();
    if (!copied) return null;
    this.execute({ type: 'clear' });
    return copied;
  }

  public pasteClipboard(x?: number, y?: number): OperationResult | null {
    if (!this.clipboard) return null;
    const px = x ?? this.clipboard.rect.x;
    const py = y ?? this.clipboard.rect.y;
    return this.execute({
      type: 'paste-rgba',
      x: px,
      y: py,
      width: this.clipboard.rect.width,
      height: this.clipboard.rect.height,
      dataBase64: uint8ToBase64(
        new Uint8Array(
          this.clipboard.data.buffer,
          this.clipboard.data.byteOffset,
          this.clipboard.data.byteLength,
        ),
      ),
    });
  }
}
