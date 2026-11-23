import type {
  AnimationTag,
  CelBuffer,
  CelRef,
  Frame,
  Layer,
  PixelDocument,
  SelectionMask,
} from './types.js';
import { base64ToUint8, decodeBufferRLE, encodeBufferRLE, uint8ToBase64 } from './pixel-buffer.js';

export interface SerializedCelRef {
  layerId: string;
  frameId: string;
  bufferId: string;
  x?: number;
  y?: number;
}

export interface SerializedBufferEntry {
  encoding: 'rle-rgba-b64';
  width?: number;
  height?: number;
  data: string;
}

export interface SerializedPafV1 {
  format: 'pixel-art-factory';
  version: 1;
  name: string;
  width: number;
  height: number;
  layers: Layer[];
  frames: Frame[];
  cels: Record<string, SerializedCelRef>;
  buffers: Record<string, SerializedBufferEntry>;
  palette: string[];
  tags: AnimationTag[];
  activeLayerId: string;
  selectedLayerIds?: string[];
  activeFrameIndex: number;
  selectedFrameIndices?: number[];
  fgColor: string;
  bgColor: string;
  selection: { width: number; height: number; maskBase64: string } | null;
}

export function serializeDocument(doc: PixelDocument, pretty = true): string {
  const referenced = new Set<string>();
  const cels: Record<string, SerializedCelRef> = {};
  for (const [k, cel] of Object.entries(doc.cels)) {
    referenced.add(cel.bufferId);
    cels[k] = {
      layerId: cel.layerId,
      frameId: cel.frameId,
      bufferId: cel.bufferId,
      x: cel.x,
      y: cel.y,
    };
  }

  const buffers: Record<string, SerializedBufferEntry> = {};
  for (const bufId of referenced) {
    const buf = doc.buffers[bufId];
    if (!buf) continue;
    buffers[bufId] = {
      encoding: 'rle-rgba-b64',
      width: buf.width,
      height: buf.height,
      data: encodeBufferRLE(buf.data),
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
    cels,
    buffers,
    palette: doc.palette,
    tags: doc.tags,
    activeLayerId: doc.activeLayerId,
    selectedLayerIds: doc.selectedLayerIds,
    activeFrameIndex: doc.activeFrameIndex,
    selectedFrameIndices: doc.selectedFrameIndices,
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
    throw new Error(
      `Unsupported .paf.json format or version: ${String(parsed.format)} v${String(parsed.version)}`,
    );
  }
  if (!parsed.width || !parsed.height || !Array.isArray(parsed.layers) || !Array.isArray(parsed.frames)) {
    throw new Error('Malformed .paf.json document: missing dimensions, layers, or frames');
  }

  const buffers: Record<string, CelBuffer> = {};
  for (const [id, entry] of Object.entries(parsed.buffers ?? {})) {
    if (entry.encoding === 'rle-rgba-b64') {
      const bw = entry.width ?? parsed.width;
      const bh = entry.height ?? parsed.height;
      buffers[id] = {
        width: bw,
        height: bh,
        data: decodeBufferRLE(entry.data, bw * bh * 4),
      };
    } else {
      throw new Error(`Unsupported buffer encoding: ${String(entry.encoding)}`);
    }
  }

  const cels: Record<string, CelRef> = {};
  for (const [k, rawCel] of Object.entries(parsed.cels ?? {})) {
    cels[k] = {
      layerId: rawCel.layerId,
      frameId: rawCel.frameId,
      bufferId: rawCel.bufferId,
      x: rawCel.x ?? 0,
      y: rawCel.y ?? 0,
    };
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

  const validLayerIds = new Set(parsed.layers.map((l) => l.id));
  const activeLayerId =
    parsed.activeLayerId && validLayerIds.has(parsed.activeLayerId)
      ? parsed.activeLayerId
      : parsed.layers[0]?.id ?? '';

  const rawSelLayers = (parsed.selectedLayerIds ?? []).filter((id) => validLayerIds.has(id));
  const selectedLayerIds = rawSelLayers.length > 0 ? [...new Set(rawSelLayers)] : activeLayerId ? [activeLayerId] : [];
  if (activeLayerId && !selectedLayerIds.includes(activeLayerId)) {
    selectedLayerIds.push(activeLayerId);
  }

  const activeFrameIndex = Math.max(0, Math.min(parsed.frames.length - 1, parsed.activeFrameIndex ?? 0));
  const rawSelFrames = (parsed.selectedFrameIndices ?? [])
    .filter((i) => Number.isInteger(i) && i >= 0 && i < parsed.frames!.length);
  const selectedFrameSet = new Set(rawSelFrames.length > 0 ? rawSelFrames : [activeFrameIndex]);
  selectedFrameSet.add(activeFrameIndex);
  const selectedFrameIndices = [...selectedFrameSet].sort((a, b) => a - b);

  return {
    version: 1,
    name: parsed.name ?? 'Untitled',
    width: parsed.width,
    height: parsed.height,
    layers: parsed.layers,
    frames: parsed.frames,
    cels,
    buffers,
    palette: parsed.palette ?? [],
    tags: parsed.tags ?? [],
    activeLayerId,
    selectedLayerIds,
    activeFrameIndex,
    selectedFrameIndices,
    fgColor: parsed.fgColor ?? '#ffffff',
    bgColor: parsed.bgColor ?? '#000000',
    selection,
  };
}
