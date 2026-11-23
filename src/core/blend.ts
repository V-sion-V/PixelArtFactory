import { celKey, type BlendMode, type PixelDocument } from './types.js';
import { clampByte } from './color.js';
import { createBuffer } from './pixel-buffer.js';

function blendChannel(mode: BlendMode, dst: number, src: number): number {
  // dst and src are normalized [0, 1]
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

/**
 * Composites `src` buffer over `dst` buffer in-place using SVG/Photoshop/Aseprite blend math.
 */
export function blendBufferOnto(
  dst: Uint8ClampedArray,
  src: Uint8ClampedArray,
  opacity: number, // 0..255
  blendMode: BlendMode,
): void {
  if (opacity <= 0) return;
  const layerAlphaFactor = opacity / 255;

  for (let i = 0; i < dst.length; i += 4) {
    const rawSa = src[i + 3];
    if (rawSa === 0) continue;

    const sa = (rawSa / 255) * layerAlphaFactor;
    if (sa <= 0) continue;

    const da = dst[i + 3] / 255;
    const outA = sa + da * (1 - sa);
    if (outA <= 0) continue;

    const sr = src[i] / 255;
    const sg = src[i + 1] / 255;
    const sb = src[i + 2] / 255;

    if (da === 0) {
      dst[i] = src[i];
      dst[i + 1] = src[i + 1];
      dst[i + 2] = src[i + 2];
      dst[i + 3] = clampByte(sa * 255);
      continue;
    }

    const dr = dst[i] / 255;
    const dg = dst[i + 1] / 255;
    const db = dst[i + 2] / 255;

    const br = blendMode === 'normal' ? sr : blendChannel(blendMode, dr, sr);
    const bg = blendMode === 'normal' ? sg : blendChannel(blendMode, dg, sg);
    const bb = blendMode === 'normal' ? sb : blendChannel(blendMode, db, sb);

    // W3C Compositing & Blending formula:
    // Cs' = (1 - da)*Cs + da*B(Cd, Cs)
    // Co = (sa * Cs' + da * (1 - sa) * Cd) / outA
    const cr = ((1 - da) * sr + da * br) * sa + dr * da * (1 - sa);
    const cg = ((1 - da) * sg + da * bg) * sa + dg * da * (1 - sa);
    const cb = ((1 - da) * sb + da * bb) * sa + db * da * (1 - sa);

    dst[i] = clampByte((cr / outA) * 255);
    dst[i + 1] = clampByte((cg / outA) * 255);
    dst[i + 2] = clampByte((cb / outA) * 255);
    dst[i + 3] = clampByte(outA * 255);
  }
}

export interface CompositeOptions {
  onlyLayerId?: string;
  ignoreVisibility?: boolean;
  overlayLayerId?: string;
  overlayBuffer?: Uint8ClampedArray;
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

    if (options.overlayLayerId === layer.id && options.overlayBuffer) {
      // Blend base cel first, then live preview overlay in active layer's opacity/blend mode
      const temp = baseBuf ? new Uint8ClampedArray(baseBuf) : createBuffer(doc.width, doc.height);
      blendBufferOnto(temp, options.overlayBuffer, 255, 'normal');
      blendBufferOnto(out, temp, layer.opacity, layer.blendMode);
    } else if (baseBuf) {
      blendBufferOnto(out, baseBuf, layer.opacity, layer.blendMode);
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
    tintAndComposite(frameIndex - d, 255, 70, 90, 0.32 / d); // Red/rose tint for previous frames
  }
  for (let d = nextFrames; d >= 1; d--) {
    tintAndComposite(frameIndex + d, 70, 150, 255, 0.28 / d); // Blue/cyan tint for next frames
  }
  return out;
}
