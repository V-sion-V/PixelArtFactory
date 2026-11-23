import { describe, expect, it } from 'vitest';
import {
  applyOperation,
  compositeFrame,
  compositeOnionSkin,
  createDocument,
  decodePngToRgba,
  deserializeDocument,
  DocumentManager,
  exportAnimatedGif,
  exportFramePng,
  exportSpritesheet,
  filterPixelPerfect,
  getBrushOffsets,
  getPixel,
  importPngIntoDocument,
  inspectFrameCanvas,
  rgbaToHex,
  serializeDocument,
} from '../src/core/index.js';

describe('Core Pixel Art Engine', () => {
  it('supports distinct brush shapes and pixel-perfect filtering', () => {
    const sq = getBrushOffsets('square', 3);
    const ci = getBrushOffsets('circle', 3);
    const di = getBrushOffsets('diamond', 3);
    const hl = getBrushOffsets('hline', 5);
    const vl = getBrushOffsets('vline', 5);
    const dr = getBrushOffsets('diag-right', 4);
    const dl = getBrushOffsets('diag-left', 4);

    expect(sq.length).toBe(9);
    expect(ci.length).toBeLessThan(sq.length);
    expect(di.length).toBe(5);
    expect(hl.length).toBe(5);
    expect(hl.every((p) => p.y === 0)).toBe(true);
    expect(vl.every((p) => p.x === 0)).toBe(true);
    expect(dr.length).toBe(4);
    expect(dl.length).toBe(4);

    // L-corner removal in pixel-perfect mode
    const raw = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ];
    const filtered = filterPixelPerfect(raw);
    expect(filtered.length).toBeLessThan(raw.length);
  });

  it('draws shapes, fills, erases, eyedrops, and respects active selection', () => {
    const mgr = new DocumentManager(createDocument({ width: 16, height: 16 }));

    // Draw filled rect and flood fill around it
    mgr.execute({ type: 'rect', x: 2, y: 2, width: 6, height: 6, color: '#ff0000', filled: false });
    mgr.execute({ type: 'fill', x: 4, y: 4, color: '#00ff00' });

    const comp1 = compositeFrame(mgr.doc, 0);
    expect(rgbaToHex(getPixel(comp1, 16, 16, 2, 2))).toBe('#ff0000');
    expect(rgbaToHex(getPixel(comp1, 16, 16, 4, 4))).toBe('#00ff00');
    expect(getPixel(comp1, 16, 16, 0, 0).a).toBe(0);

    // Eyedropper updates FG color
    const drop = mgr.execute({ type: 'eyedrop', x: 4, y: 4, target: 'fg' });
    expect(drop.details?.color).toBe('#00ff00');
    expect(mgr.doc.fgColor).toBe('#00ff00');

    // Selection clips drawing
    mgr.execute({ type: 'select-rect', x: 4, y: 4, width: 2, height: 2 });
    mgr.execute({ type: 'rect', x: 0, y: 0, width: 16, height: 16, color: '#0000ff', filled: true });
    const comp2 = compositeFrame(mgr.doc, 0);
    expect(rgbaToHex(getPixel(comp2, 16, 16, 4, 4))).toBe('#0000ff');
    expect(rgbaToHex(getPixel(comp2, 16, 16, 3, 3))).toBe('#00ff00'); // untouched outside selection

    // Undo restores previous state
    expect(mgr.canUndo()).toBe(true);
    mgr.undo();
    const compUndo = compositeFrame(mgr.doc, 0);
    expect(rgbaToHex(getPixel(compUndo, 16, 16, 4, 4))).toBe('#00ff00');
    mgr.redo();
    expect(rgbaToHex(getPixel(compositeFrame(mgr.doc, 0), 16, 16, 4, 4))).toBe('#0000ff');
  });

  it('supports layers, blend modes, opacity, merge-down, and flatten', () => {
    const doc = createDocument({ width: 8, height: 8 });
    applyOperation(doc, { type: 'rect', x: 0, y: 0, width: 8, height: 8, color: '#808080', filled: true });
    applyOperation(doc, { type: 'layer-add', name: 'Highlight', blendMode: 'addition', opacity: 255 });
    applyOperation(doc, { type: 'rect', x: 0, y: 0, width: 8, height: 8, color: '#402010', filled: true });

    const blended = compositeFrame(doc, 0);
    const px = getPixel(blended, 8, 8, 2, 2);
    // 0x80 + 0x40 = 0xc0 (192), 0x80 + 0x20 = 0xa0 (160), 0x80 + 0x10 = 0x90 (144)
    expect(px.r).toBeGreaterThanOrEqual(190);
    expect(px.g).toBeGreaterThanOrEqual(158);
    expect(px.b).toBeGreaterThanOrEqual(142);

    applyOperation(doc, { type: 'layer-merge-down' });
    expect(doc.layers.length).toBe(1);
    const mergedPx = getPixel(compositeFrame(doc, 0), 8, 8, 2, 2);
    expect(mergedPx.r).toBe(px.r);
  });

  it('supports color adjustments, auto-outline, sizing, crop, trim, flip, rotate', () => {
    const doc = createDocument({ width: 12, height: 12 });
    applyOperation(doc, { type: 'rect', x: 4, y: 4, width: 4, height: 4, color: '#ff0000', filled: true });
    applyOperation(doc, { type: 'auto-outline', color: '#000000', mode: '4-way' });

    const outlined = compositeFrame(doc, 0);
    expect(rgbaToHex(getPixel(outlined, 12, 12, 3, 4))).toBe('#000000');
    expect(rgbaToHex(getPixel(outlined, 12, 12, 4, 4))).toBe('#ff0000');

    applyOperation(doc, { type: 'color-replace', from: '#ff0000', to: '#00ffff' });
    expect(rgbaToHex(getPixel(compositeFrame(doc, 0), 12, 12, 4, 4))).toBe('#00ffff');

    applyOperation(doc, { type: 'trim' });
    expect(doc.width).toBe(6);
    expect(doc.height).toBe(6);

    applyOperation(doc, { type: 'resize-sprite', width: 12, height: 12 });
    expect(doc.width).toBe(12);
    expect(doc.height).toBe(12);

    applyOperation(doc, { type: 'resize-canvas', width: 16, height: 10, anchor: 'center' });
    expect(doc.width).toBe(16);
    expect(doc.height).toBe(10);

    applyOperation(doc, { type: 'rotate', angle: 90 });
    expect(doc.width).toBe(10);
    expect(doc.height).toBe(16);
  });

  it('supports animation frames, linked cels, onion skin, serialization, and PNG/Spritesheet/GIF codecs', () => {
    const doc = createDocument({ name: 'anim', width: 10, height: 10 });
    applyOperation(doc, { type: 'ellipse', x: 2, y: 2, width: 6, height: 6, color: '#feae34', filled: true });
    applyOperation(doc, { type: 'frame-add', durationMs: 150 });
    applyOperation(doc, { type: 'cel-link', fromFrame: 0, toFrame: 1 });
    // Editing linked cel on frame 1 updates frame 0 as well
    applyOperation(doc, { type: 'set-pixels', pixels: [{ x: 0, y: 0, color: '#ff0044' }], frame: 1 });
    expect(rgbaToHex(getPixel(compositeFrame(doc, 0), 10, 10, 0, 0))).toBe('#ff0044');

    // Unlink frame 1 and shift it
    applyOperation(doc, { type: 'cel-unlink', frame: 1 });
    applyOperation(doc, { type: 'shift', dx: 1, dy: 0, frame: 1 });
    expect(getPixel(compositeFrame(doc, 1), 10, 10, 0, 0).a).toBe(0);
    expect(rgbaToHex(getPixel(compositeFrame(doc, 0), 10, 10, 0, 0))).toBe('#ff0044');

    // Onion skin has non-transparent tint on frame 1 from frame 0
    const onion = compositeOnionSkin(doc, 1, 1, 0);
    expect(getPixel(onion, 10, 10, 0, 0).a).toBeGreaterThan(0);

    applyOperation(doc, { type: 'tag-add', name: 'bounce', from: 0, to: 1, direction: 'pingpong' });

    // Round-trip .paf.json serialization
    const serialized = serializeDocument(doc);
    const restored = deserializeDocument(serialized);
    expect(restored.width).toBe(10);
    expect(restored.frames.length).toBe(2);
    expect(restored.tags[0].name).toBe('bounce');
    expect(rgbaToHex(getPixel(compositeFrame(restored, 0), 10, 10, 0, 0))).toBe('#ff0044');

    // Inspector produces ASCII grid + legend
    const insp = inspectFrameCanvas(restored, { frame: 0 });
    expect(insp.nonEmptyPixels).toBeGreaterThan(10);
    expect(insp.legend.some((l) => l.color === '#ff0044')).toBe(true);

    // PNG export + decode round-trip
    const png1x = exportFramePng(restored, 0, { scale: 1 });
    const decoded = decodePngToRgba(png1x);
    expect(decoded.width).toBe(10);
    expect(decoded.height).toBe(10);
    expect(rgbaToHex(getPixel(decoded.data, 10, 10, 0, 0))).toBe('#ff0044');

    // PNG import into a fresh doc
    const fresh = createDocument({ width: 4, height: 4 });
    importPngIntoDocument(fresh, png1x, { resizeCanvas: true });
    expect(fresh.width).toBe(10);
    expect(rgbaToHex(getPixel(compositeFrame(fresh, 0), 10, 10, 0, 0))).toBe('#ff0044');

    // Spritesheet export
    const sheet = exportSpritesheet(restored, { layout: 'horizontal', scale: 2, padding: 2 });
    expect(sheet.width).toBe(10 * 2 * 2 + 2);
    expect(sheet.height).toBe(10 * 2);
    expect(Object.keys(sheet.metadata.frames).length).toBe(2);

    // Animated GIF export (GIF89a header)
    const gif = exportAnimatedGif(restored, { scale: 2, tag: 'bounce' });
    const header = String.fromCharCode(gif[0], gif[1], gif[2], gif[3], gif[4], gif[5]);
    expect(header).toBe('GIF89a');
    expect(gif.length).toBeGreaterThan(50);
  });
});
