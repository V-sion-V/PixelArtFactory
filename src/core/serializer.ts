import type { AnimationTag, CelRef, Frame, Layer, PixelDocument, SelectionMask } from './types.js';
import { base64ToUint8, decodeBufferRLE, encodeBufferRLE, uint8ToBase64 } from './pixel-buffer.js';

export interface SerializedPafV1 {
  format: 'pixel-art-factory';
  version: 1;
  name: string;
  width: number;
  height: number;
  layers: Layer[];
  frames: Frame[];
  cels: Record<string, CelRef>;
  buffers: Record<string, { encoding: 'rle-rgba-b64'; data: string }>;
  palette: string[];
  tags: AnimationTag[];
  activeLayerId: string;
  activeFrameIndex: number;
  fgColor: string;
  bgColor: string;
  selection: { width: number; height: number; maskBase64: string } | null;
}

export function serializeDocument(doc: PixelDocument, pretty = true): string {
  // Garbage collect unreferenced buffers on save
  const referenced = new Set<string>();
  for (const cel of Object.values(doc.cels)) {
    referenced.add(cel.bufferId);
  }

  const buffers: SerializedPafV1['buffers'] = {};
  for (const bufId of referenced) {
    const raw = doc.buffers[bufId];
    if (!raw) continue;
    buffers[bufId] = {
      encoding: 'rle-rgba-b64',
      data: encodeBufferRLE(raw),
    };
  }

  const payload: SerializedPafV1 = {
    format: 'pixel-art-factory',
    version: 1,
    name: doc.name,
    width: doc.width,
    height: doc.height,
    layers: doc.layers,
    frames: doc.frames,
    cels: doc.cels,
    buffers,
    palette: doc.palette,
    tags: doc.tags,
    activeLayerId: doc.activeLayerId,
    activeFrameIndex: doc.activeFrameIndex,
    fgColor: doc.fgColor,
    bgColor: doc.bgColor,
    selection: doc.selection
      ? {
          width: doc.selection.width,
          height: doc.selection.height,
          maskBase64: uint8ToBase64(doc.selection.mask),
        }
      : null,
  };

  return pretty ? JSON.stringify(payload, null, 2) : JSON.stringify(payload);
}

export function deserializeDocument(json: string): PixelDocument {
  const parsed = JSON.parse(json) as Partial<SerializedPafV1>;
  if (parsed.format !== 'pixel-art-factory' || parsed.version !== 1) {
    throw new Error(`Unsupported .paf.json format or version: ${String(parsed.format)} v${String(parsed.version)}`);
  }
  if (!parsed.width || !parsed.height || !Array.isArray(parsed.layers) || !Array.isArray(parsed.frames)) {
    throw new Error('Malformed .paf.json document: missing dimensions, layers, or frames');
  }

  const expectedBytes = parsed.width * parsed.height * 4;
  const buffers: Record<string, Uint8ClampedArray> = {};
  for (const [id, entry] of Object.entries(parsed.buffers ?? {})) {
    if (entry.encoding === 'rle-rgba-b64') {
      buffers[id] = decodeBufferRLE(entry.data, expectedBytes);
    } else {
      throw new Error(`Unsupported buffer encoding: ${String(entry.encoding)}`);
    }
  }

  let selection: SelectionMask | null = null;
  if (parsed.selection) {
    const rawMask = base64ToUint8(parsed.selection.maskBase64);
    const mask = new Uint8Array(parsed.selection.width * parsed.selection.height);
    mask.set(rawMask.subarray(0, mask.length));
    selection = {
      width: parsed.selection.width,
      height: parsed.selection.height,
      mask,
    };
  }

  return {
    version: 1,
    name: parsed.name ?? 'Untitled',
    width: parsed.width,
    height: parsed.height,
    layers: parsed.layers,
    frames: parsed.frames,
    cels: parsed.cels ?? {},
    buffers,
    palette: parsed.palette ?? [],
    tags: parsed.tags ?? [],
    activeLayerId: parsed.activeLayerId ?? parsed.layers[0]?.id ?? '',
    activeFrameIndex: Math.max(0, Math.min(parsed.frames.length - 1, parsed.activeFrameIndex ?? 0)),
    fgColor: parsed.fgColor ?? '#ffffff',
    bgColor: parsed.bgColor ?? '#000000',
    selection,
  };
}
