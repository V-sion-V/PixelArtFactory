import { describe, expect, it } from 'vitest';
import {
  applyOperation,
  compositeFrame,
  compositeOnionSkin,
  createDocument,
  decodePngToRgba,
  deserializeDocument,
  DocumentManager,
  encodeRgbaToPng,
  exportAnimatedGif,
  exportFramePng,
  exportSpritesheet,
  filterPixelPerfect,
  getBrushOffsets,
  getCelEntry,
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

  it('preserves off-canvas and oversized layer pixels across moves, edits, merges, and save/load', () => {
    const doc = createDocument({ width: 10, height: 10 });
    applyOperation(doc, { type: 'rect', x: 1, y: 2, width: 4, height: 4, color: '#e43b44', filled: true });

    // Move completely outside the 10x10 canvas!
    applyOperation(doc, { type: 'shift', dx: 15, dy: -12 });
    const compOff = compositeFrame(doc, 0);
    expect(getPixel(compOff, 10, 10, 1, 2).a).toBe(0);

    // Paint on the canvas while old pixels are still sitting off-canvas -> cel buffer expands without losing them!
    applyOperation(doc, { type: 'set-pixels', pixels: [{ x: 0, y: 0, color: '#2ce8f5' }] });
    expect(rgbaToHex(getPixel(compositeFrame(doc, 0), 10, 10, 0, 0))).toBe('#2ce8f5');

    // Serialize & deserialize: oversized cel buffer and negative/positive offsets survive losslessly!
    const saved = serializeDocument(doc);
    const reloaded = deserializeDocument(saved);
    const entry = getCelEntry(reloaded, reloaded.activeLayerId, 0)!;
    expect(entry.buffer.width).toBeGreaterThan(10);
    expect(entry.buffer.height).toBeGreaterThan(10);

    // Move back into canvas: original red rectangle reappears intact!
    applyOperation(reloaded, { type: 'shift', dx: -15, dy: 12 });
    const compBack = compositeFrame(reloaded, 0);
    expect(rgbaToHex(getPixel(compBack, 10, 10, 1, 2))).toBe('#e43b44');
    expect(rgbaToHex(getPixel(compBack, 10, 10, 4, 5))).toBe('#e43b44');

    // Importing a 16x16 PNG into a 10x10 canvas without resizing keeps full 16x16 layer
    const bigBuf = new Uint8ClampedArray(16 * 16 * 4);
    const cornerIdx = (15 * 16 + 15) * 4;
    bigBuf[cornerIdx] = 255;
    bigBuf[cornerIdx + 1] = 200;
    bigBuf[cornerIdx + 2] = 0;
    bigBuf[cornerIdx + 3] = 255;
    const bigPng = encodeRgbaToPng(bigBuf, 16, 16);

    applyOperation(reloaded, { type: 'layer-add', name: 'BigImport' });
    importPngIntoDocument(reloaded, bigPng, { resizeCanvas: false });
    expect(reloaded.width).toBe(10);
    expect(getPixel(compositeFrame(reloaded, 0), 10, 10, 9, 9).a).toBe(0);
    // Shift BigImport (-6, -6) so pixel (15,15) moves onto (9,9) inside canvas!
    applyOperation(reloaded, { type: 'shift', dx: -6, dy: -6, layer: 'BigImport' });
    expect(rgbaToHex(getPixel(compositeFrame(reloaded, 0), 10, 10, 9, 9))).toBe('#ffc800');
  });

  it('supports Ctrl/Shift multi-selection and block reordering for both layers and frames', () => {
    const doc = createDocument({ width: 8, height: 8 });
    applyOperation(doc, { type: 'layer-rename', name: 'L0' });
    applyOperation(doc, { type: 'layer-add', name: 'L1' });
    applyOperation(doc, { type: 'layer-add', name: 'L2' });
    applyOperation(doc, { type: 'layer-add', name: 'L3' });

    // Multi-select L0 and L2 (Ctrl-toggle semantics)
    applyOperation(doc, { type: 'layer-select', layer: 'L0', mode: 'replace' });
    applyOperation(doc, { type: 'layer-select', layer: 'L2', mode: 'toggle' });
    expect(doc.selectedLayerIds.length).toBe(2);

    // Block reorder [L0, L2] to the very top (gap index = 4)
    applyOperation(doc, { type: 'layer-reorder', layers: doc.selectedLayerIds, toIndex: 4 });
    expect(doc.layers.map((l) => l.name)).toEqual(['L1', 'L3', 'L0', 'L2']);

    // Shift-range select from L3 to L2 -> selects [L3, L0, L2]
    applyOperation(doc, { type: 'layer-select', layer: 'L2', mode: 'range', anchorLayer: 'L3' });
    expect(doc.selectedLayerIds.length).toBe(3);

    // Batch visibility toggle on selected layers
    applyOperation(doc, { type: 'layer-visibility', layers: doc.selectedLayerIds, visible: false });
    expect(doc.layers.find((l) => l.name === 'L1')?.visible).toBe(true);
    expect(doc.layers.find((l) => l.name === 'L3')?.visible).toBe(false);
    expect(doc.layers.find((l) => l.name === 'L2')?.visible).toBe(false);

    // Frames: create 4 frames with distinct durations [100, 200, 300, 400]
    applyOperation(doc, { type: 'frame-duration', frame: 0, durationMs: 100 });
    applyOperation(doc, { type: 'frame-add', durationMs: 200 });
    applyOperation(doc, { type: 'frame-add', durationMs: 300 });
    applyOperation(doc, { type: 'frame-add', durationMs: 400 });

    // Select frames 0 and 2, then reorder as block to end (gap = 4)
    applyOperation(doc, { type: 'frame-select', frame: 0, mode: 'replace' });
    applyOperation(doc, { type: 'frame-select', frame: 2, mode: 'toggle' });
    expect(doc.selectedFrameIndices).toEqual([0, 2]);

    applyOperation(doc, { type: 'frame-reorder', frames: doc.selectedFrameIndices, toIndex: 4 });
    expect(doc.frames.map((f) => f.durationMs)).toEqual([200, 400, 100, 300]);
    // Selection follows moved frames!
    expect(doc.selectedFrameIndices).toEqual([2, 3]);

    // Batch duration update on selected frames
    applyOperation(doc, { type: 'frame-duration', frames: doc.selectedFrameIndices, durationMs: 250 });
    expect(doc.frames.map((f) => f.durationMs)).toEqual([200, 400, 250, 250]);
  });
});
