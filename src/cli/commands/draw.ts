import fs from 'node:fs';
import type { Command } from 'commander';
import {
  applyOperation,
  type BrushConfig,
  type BrushShape,
  type OutlineMode,
} from '../../core/index.js';
import {
  loadDocumentFile,
  parseOptionalInt,
  parsePointsString,
  printOutput,
  saveDocumentFile,
} from '../fs-io.js';

function parseBrushOpts(opts: Record<string, unknown>): Partial<BrushConfig> {
  const brush: Partial<BrushConfig> = {};
  if (opts.shape) brush.shape = String(opts.shape) as BrushShape;
  if (opts.size !== undefined) brush.size = Number(opts.size);
  if (opts.opacity !== undefined) brush.opacity = Number(opts.opacity);
  if (opts.pixelPerfect) brush.pixelPerfect = true;
  if (opts.symX) brush.symmetryX = true;
  if (opts.symY) brush.symmetryY = true;
  return brush;
}

export function registerDrawCommands(program: Command, isJson: () => boolean): void {
  const draw = program.command('draw').description('Drawing, painting, filling, erasing, and shape tools');

  draw
    .command('pixel <file> <x> <y> <color>')
    .description('Set a single pixel color')
    .option('--layer <selector>', 'Target layer (id, name, or index)')
    .option('--frame <n>', 'Target frame index')
    .option('--blend', 'Alpha-blend over existing pixel instead of replacing')
    .action(async (file: string, x: string, y: string, color: string, opts: Record<string, string | boolean | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'set-pixels',
        pixels: [{ x: Number(x), y: Number(y), color }],
        blend: Boolean(opts.blend),
        layer: opts.layer as string | undefined,
        frame: parseOptionalInt(opts.frame as string | undefined),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set pixel (${x},${y}) = ${color}`);
    });

  draw
    .command('pixels <file>')
    .description('Batch-set pixels from JSON array [{x,y,color}, ...] or @file.json')
    .requiredOption('--data <jsonOrAtFile>', 'JSON array or @path/to/pixels.json')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .option('--blend', 'Alpha-blend over existing pixels')
    .action(async (file: string, opts: { data: string; layer?: string; frame?: string; blend?: boolean }) => {
      const doc = await loadDocumentFile(file);
      const raw = opts.data.startsWith('@') ? fs.readFileSync(opts.data.slice(1), 'utf-8') : opts.data;
      const pixels = JSON.parse(raw) as Array<{ x: number; y: number; color: string }>;
      const res = applyOperation(doc, {
        type: 'set-pixels',
        pixels,
        blend: Boolean(opts.blend),
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Painted ${res.details?.pixelsAffected ?? 0} pixel(s)`);
    });

  draw
    .command('stroke <file>')
    .description('Paint a freehand brush stroke along points ("x0,y0;x1,y1;..." or JSON)')
    .requiredOption('--points <pts>', 'Polyline points e.g. "1,1;5,3;8,8" or JSON')
    .option('--color <hex>', 'Stroke color (defaults to document fgColor)')
    .option('--shape <shape>', 'Brush shape: square|circle|diamond|hline|vline|diag-right|diag-left', 'square')
    .option('--size <px>', 'Brush size in pixels', '1')
    .option('--opacity <0-255>', 'Brush opacity 0-255', '255')
    .option('--pixel-perfect', 'Enable Aseprite-style pixel-perfect 1px stroke filter')
    .option('--sym-x', 'Horizontal symmetry mirror')
    .option('--sym-y', 'Vertical symmetry mirror')
    .option('--erase', 'Erase instead of paint')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, opts: Record<string, string | boolean | undefined>) => {
      const doc = await loadDocumentFile(file);
      const points = parsePointsString(String(opts.points));
      const res = applyOperation(doc, {
        type: 'stroke',
        points,
        color: opts.color as string | undefined,
        brush: parseBrushOpts(opts),
        erase: Boolean(opts.erase),
        layer: opts.layer as string | undefined,
        frame: parseOptionalInt(opts.frame as string | undefined),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Painted stroke (${res.details?.pixelsAffected ?? 0} px affected)`);
    });

  draw
    .command('erase <file>')
    .description('Erase along points with a brush shape and size')
    .requiredOption('--points <pts>', 'Polyline points e.g. "2,2;6,6"')
    .option('--shape <shape>', 'Brush shape', 'square')
    .option('--size <px>', 'Brush size', '1')
    .option('--opacity <0-255>', 'Eraser strength 0-255', '255')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, opts: Record<string, string | undefined>) => {
      const doc = await loadDocumentFile(file);
      const points = parsePointsString(String(opts.points));
      const res = applyOperation(doc, {
        type: 'stroke',
        points,
        brush: parseBrushOpts(opts),
        erase: true,
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Erased ${res.details?.pixelsAffected ?? 0} pixel(s)`);
    });

  draw
    .command('line <file> <x0> <y0> <x1> <y1>')
    .description('Draw a Bresenham pixel line')
    .option('--color <hex>', 'Line color')
    .option('--shape <shape>', 'Brush shape', 'square')
    .option('--size <px>', 'Brush size', '1')
    .option('--opacity <0-255>', 'Opacity 0-255', '255')
    .option('--sym-x', 'Horizontal symmetry')
    .option('--sym-y', 'Vertical symmetry')
    .option('--erase', 'Erase line')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, x0: string, y0: string, x1: string, y1: string, opts: Record<string, string | boolean | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'line',
        x0: Number(x0),
        y0: Number(y0),
        x1: Number(x1),
        y1: Number(y1),
        color: opts.color as string | undefined,
        brush: parseBrushOpts(opts),
        erase: Boolean(opts.erase),
        layer: opts.layer as string | undefined,
        frame: parseOptionalInt(opts.frame as string | undefined),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Drew line (${x0},${y0})->(${x1},${y1})`);
    });

  draw
    .command('rect <file> <x> <y> <width> <height>')
    .description('Draw an outlined or filled rectangle')
    .option('--color <hex>', 'Color')
    .option('--filled', 'Fill interior')
    .option('--shape <shape>', 'Outline brush shape', 'square')
    .option('--size <px>', 'Outline thickness', '1')
    .option('--opacity <0-255>', 'Opacity 0-255', '255')
    .option('--erase', 'Erase rectangle')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, x: string, y: string, w: string, h: string, opts: Record<string, string | boolean | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'rect',
        x: Number(x),
        y: Number(y),
        width: Number(w),
        height: Number(h),
        color: opts.color as string | undefined,
        filled: Boolean(opts.filled),
        brush: parseBrushOpts(opts),
        erase: Boolean(opts.erase),
        layer: opts.layer as string | undefined,
        frame: parseOptionalInt(opts.frame as string | undefined),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Drew rect (${x},${y} ${w}x${h}) filled=${Boolean(opts.filled)}`);
    });

  draw
    .command('ellipse <file> <x> <y> <width> <height>')
    .description('Draw an outlined or filled ellipse inside bounding box')
    .option('--color <hex>', 'Color')
    .option('--filled', 'Fill interior')
    .option('--shape <shape>', 'Outline brush shape', 'square')
    .option('--size <px>', 'Outline thickness', '1')
    .option('--opacity <0-255>', 'Opacity 0-255', '255')
    .option('--erase', 'Erase ellipse')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, x: string, y: string, w: string, h: string, opts: Record<string, string | boolean | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'ellipse',
        x: Number(x),
        y: Number(y),
        width: Number(w),
        height: Number(h),
        color: opts.color as string | undefined,
        filled: Boolean(opts.filled),
        brush: parseBrushOpts(opts),
        erase: Boolean(opts.erase),
        layer: opts.layer as string | undefined,
        frame: parseOptionalInt(opts.frame as string | undefined),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Drew ellipse (${x},${y} ${w}x${h}) filled=${Boolean(opts.filled)}`);
    });

  draw
    .command('fill <file> <x> <y>')
    .description('Paint bucket flood fill')
    .option('--color <hex>', 'Fill color')
    .option('--tolerance <0-255>', 'Color matching tolerance', '0')
    .option('--global', 'Non-contiguous global fill across entire canvas')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, x: string, y: string, opts: Record<string, string | boolean | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'fill',
        x: Number(x),
        y: Number(y),
        color: opts.color as string | undefined,
        tolerance: Number(opts.tolerance ?? 0),
        contiguous: !opts.global,
        layer: opts.layer as string | undefined,
        frame: parseOptionalInt(opts.frame as string | undefined),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Flood-filled ${res.details?.pixelsAffected ?? 0} pixel(s)`);
    });

  draw
    .command('eyedrop <file> <x> <y>')
    .description('Pick color at (x, y) and optionally update document fg/bg color')
    .option('--target <fg|bg|none>', 'Store picked color into fg, bg, or none', 'fg')
    .option('--layer-only', 'Sample only active/specified layer instead of composited frame')
    .option('--layer <selector>', 'Target layer when --layer-only is set')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, x: string, y: string, opts: Record<string, string | boolean | undefined>) => {
      const doc = await loadDocumentFile(file);
      const target = (opts.target as 'fg' | 'bg' | 'none') ?? 'fg';
      const res = applyOperation(doc, {
        type: 'eyedrop',
        x: Number(x),
        y: Number(y),
        sampleComposite: !opts.layerOnly,
        target,
        layer: opts.layer as string | undefined,
        frame: parseOptionalInt(opts.frame as string | undefined),
      });
      if (target !== 'none') await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Picked color at (${x},${y}): ${String(res.details?.color)}`);
    });

  draw
    .command('clear <file>')
    .description('Clear active selection (or entire cel if no selection)')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, opts: { layer?: string; frame?: string }) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'clear',
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Cleared pixels');
    });

  draw
    .command('outline <file>')
    .description('Add Aseprite-style auto-outline around opaque pixels')
    .option('--color <hex>', 'Outline color (defaults to fgColor)')
    .option('--mode <4-way|8-way|inside>', 'Outline mode', '4-way')
    .option('--scope <cel|layer|all>', 'Target scope', 'cel')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, opts: Record<string, string | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'auto-outline',
        color: opts.color,
        mode: (opts.mode as OutlineMode) ?? '4-way',
        scope: (opts.scope as 'cel' | 'layer' | 'all') ?? 'cel',
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Applied outline (${res.details?.pixelsAdded ?? 0} px added)`);
    });
}
