import { celKey, type BlendMode, type PixelDocument } from './types.js';
import { clampByte } from './color.js';
import { createBuffer } from './pixel-buffer.js';

function blendChannel(mode: BlendMode, dst: number, src: number): number {
  switch (mode) {
    case 'normal':
      return src;
    case 'multiply':
      return dst * src;
    case 'screen':
      return 1 - (1 - dst) * (1 - src);
    case 'overlay':
      return dst < 0.5 ? 2 * dst * src : 1 - 2 * (1 - dst) * (1 - src);
    case 'darken':
      return Math.min(dst, src);
    case 'lighten':
      return Math.max(dst, src);
    case 'addition':
      return Math.min(1, dst + src);
    case 'difference':
      return Math.abs(dst - src);
    case 'soft-light':
      return src <= 0.5
        ? dst - (1 - 2 * src) * dst * (1 - dst)
        : dst + (2 * src - 1) * ((dst <= 0.25 ? ((16 * dst - 12) * dst + 4) * dst : Math.sqrt(dst)) - dst);
  }
}

function blendPixelIndices(
  dst: Uint8ClampedArray,
  dIdx: number,
  src: Uint8ClampedArray,
  sIdx: number,
  layerAlphaFactor: number,
  blendMode: BlendMode,
): void {
  const rawSa = src[sIdx + 3];
  if (rawSa === 0) return;

  const sa = (rawSa / 255) * layerAlphaFactor;
  if (sa <= 0) return;

  const da = dst[dIdx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;

  const sr = src[sIdx] / 255;
  const sg = src[sIdx + 1] / 255;
  const sb = src[sIdx + 2] / 255;

  if (da === 0) {
    dst[dIdx] = src[sIdx];
    dst[dIdx + 1] = src[sIdx + 1];
    dst[dIdx + 2] = src[sIdx + 2];
    dst[dIdx + 3] = clampByte(sa * 255);
    return;
  }

  const dr = dst[dIdx] / 255;
  const dg = dst[dIdx + 1] / 255;
  const db = dst[dIdx + 2] / 255;

  const br = blendMode === 'normal' ? sr : blendChannel(blendMode, dr, sr);
  const bg = blendMode === 'normal' ? sg : blendChannel(blendMode, dg, sg);
  const bb = blendMode === 'normal' ? sb : blendChannel(blendMode, db, sb);

  const cr = ((1 - da) * sr + da * br) * sa + dr * da * (1 - sa);
  const cg = ((1 - da) * sg + da * bg) * sa + dg * da * (1 - sa);
  const cb = ((1 - da) * sb + da * bb) * sa + db * da * (1 - sa);

  dst[dIdx] = clampByte((cr / outA) * 255);
  dst[dIdx + 1] = clampByte((cg / outA) * 255);
  dst[dIdx + 2] = clampByte((cb / outA) * 255);
  dst[dIdx + 3] = clampByte(outA * 255);
}

/**
 * Composites same-sized `src` buffer over `dst` buffer in-place.
 */
export function blendBufferOnto(
  dst: Uint8ClampedArray,
  src: Uint8ClampedArray,
  opacity: number,
  blendMode: BlendMode,
): void {
  if (opacity <= 0) return;
  const layerAlphaFactor = opacity / 255;
  for (let i = 0; i < dst.length; i += 4) {
    blendPixelIndices(dst, i, src, i, layerAlphaFactor, blendMode);
  }
}

/**
 * Composites a positioned `src` buffer `(srcX, srcY, srcW, srcH)` onto `dst` `(dstX, dstY, dstW, dstH)`.
 * Automatically clips to `dst` bounds without mutating `src`.
 */
export function blendPositionedBufferOnto(
  dst: Uint8ClampedArray,
  dstX: number,
  dstY: number,
  dstW: number,
  dstH: number,
  src: Uint8ClampedArray,
  srcX: number,
  srcY: number,
  srcW: number,
  srcH: number,
  opacity: number,
  blendMode: BlendMode,
): void {
  if (opacity <= 0) return;
  const layerAlphaFactor = opacity / 255;

  const x0 = Math.max(dstX, srcX);
  const y0 = Math.max(dstY, srcY);
  const x1 = Math.min(dstX + dstW, srcX + srcW);
  const y1 = Math.min(dstY + dstH, srcY + srcH);

  for (let cy = y0; cy < y1; cy++) {
    const sy = cy - srcY;
    const dy = cy - dstY;
    for (let cx = x0; cx < x1; cx++) {
      const sx = cx - srcX;
      const dx = cx - dstX;
      blendPixelIndices(
        dst,
        (dy * dstW + dx) * 4,
        src,
        (sy * srcW + sx) * 4,
        layerAlphaFactor,
        blendMode,
      );
    }
  }
}

export interface CompositeOptions {
  onlyLayerId?: string;
  ignoreVisibility?: boolean;
  overlayLayerId?: string;
  overlayBuffer?: Uint8ClampedArray;
  /** Optional live delta offsets (layerId -> {dx, dy}) for smooth move previews without mutating doc. */
  layerOffsetOverrides?: Record<string, { dx: number; dy: number }>;
}

export function compositeFrame(
  doc: PixelDocument,
  frameIndex: number,
  options: CompositeOptions = {},
): Uint8ClampedArray {
  const out = createBuffer(doc.width, doc.height);
  const frame = doc.frames[frameIndex];
  if (!frame) return out;

  for (const layer of doc.layers) {
    if (options.onlyLayerId && layer.id !== options.onlyLayerId) continue;
    if (!options.ignoreVisibility && !layer.visible) continue;

    const cel = doc.cels[celKey(layer.id, frame.id)];
    const baseBuf = cel ? doc.buffers[cel.bufferId] : undefined;
    const delta = options.layerOffsetOverrides?.[layer.id];
    const celX = (cel?.x ?? 0) + (delta?.dx ?? 0);
    const celY = (cel?.y ?? 0) + (delta?.dy ?? 0);

    if (options.overlayLayerId === layer.id && options.overlayBuffer) {
      const temp = createBuffer(doc.width, doc.height);
      if (baseBuf) {
        blendPositionedBufferOnto(
          temp,
          0,
          0,
          doc.width,
          doc.height,
          baseBuf.data,
          celX,
          celY,
          baseBuf.width,
          baseBuf.height,
          255,
          'normal',
        );
      }
      blendBufferOnto(temp, options.overlayBuffer, 255, 'normal');
      blendBufferOnto(out, temp, layer.opacity, layer.blendMode);
    } else if (baseBuf) {
      blendPositionedBufferOnto(
        out,
        0,
        0,
        doc.width,
        doc.height,
        baseBuf.data,
        celX,
        celY,
        baseBuf.width,
        baseBuf.height,
        layer.opacity,
        layer.blendMode,
      );
    }
  }

  return out;
}

export function compositeOnionSkin(
  doc: PixelDocument,
  frameIndex: number,
  prevFrames = 1,
  nextFrames = 1,
): Uint8ClampedArray {
  const out = createBuffer(doc.width, doc.height);
  const tintAndComposite = (
    targetIndex: number,
    tintR: number,
    tintG: number,
    tintB: number,
    alphaScale: number,
  ) => {
    if (targetIndex < 0 || targetIndex >= doc.frames.length) return;
    const frameBuf = compositeFrame(doc, targetIndex);
    const tinted = new Uint8ClampedArray(frameBuf.length);
    for (let i = 0; i < frameBuf.length; i += 4) {
      const a = frameBuf[i + 3];
      if (a === 0) continue;
      tinted[i] = clampByte(frameBuf[i] * 0.45 + tintR * 0.55);
      tinted[i + 1] = clampByte(frameBuf[i + 1] * 0.45 + tintG * 0.55);
      tinted[i + 2] = clampByte(frameBuf[i + 2] * 0.45 + tintB * 0.55);
      tinted[i + 3] = clampByte(a * alphaScale);
    }
    blendBufferOnto(out, tinted, 255, 'normal');
  };

  for (let d = prevFrames; d >= 1; d--) {
    tintAndComposite(frameIndex - d, 255, 70, 90, 0.32 / d);
  }
  for (let d = nextFrames; d >= 1; d--) {
    tintAndComposite(frameIndex + d, 70, 150, 255, 0.28 / d);
  }
  return out;
}
