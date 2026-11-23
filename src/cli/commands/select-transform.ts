import type { Command } from 'commander';
import {
  applyOperation,
  type Anchor,
  type FlipDirection,
  type RotateAngle,
  type SelectionMode,
} from '../../core/index.js';
import {
  loadDocumentFile,
  parseCsvList,
  parseFrameList,
  parseOptionalInt,
  printOutput,
  saveDocumentFile,
} from '../fs-io.js';

export function registerSelectAndTransformCommands(program: Command, isJson: () => boolean): void {
  const sel = program.command('select').description('Marquee & magic wand selection tools');

  sel
    .command('rect <file> <x> <y> <width> <height>')
    .description('Select a rectangular region')
    .option('--mode <replace|add|subtract>', 'Selection combine mode', 'replace')
    .action((file: string, x: string, y: string, w: string, h: string, opts: { mode: SelectionMode }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'select-rect',
        x: Number(x),
        y: Number(y),
        width: Number(w),
        height: Number(h),
        mode: opts.mode,
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Selected rect (${x},${y} ${w}x${h})`);
    });

  sel
    .command('ellipse <file> <x> <y> <width> <height>')
    .description('Select an elliptical region')
    .option('--mode <replace|add|subtract>', 'Selection combine mode', 'replace')
    .action((file: string, x: string, y: string, w: string, h: string, opts: { mode: SelectionMode }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'select-ellipse',
        x: Number(x),
        y: Number(y),
        width: Number(w),
        height: Number(h),
        mode: opts.mode,
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Selected ellipse (${x},${y} ${w}x${h})`);
    });

  sel
    .command('wand <file> <x> <y>')
    .description('Magic wand color selection')
    .option('--tolerance <0-255>', 'Color tolerance', '0')
    .option('--global', 'Select non-contiguous matching pixels globally')
    .option('--composite', 'Sample composited frame instead of single layer')
    .option('--mode <replace|add|subtract>', 'Selection combine mode', 'replace')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action((file: string, x: string, y: string, opts: Record<string, string | boolean | undefined>) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'select-wand',
        x: Number(x),
        y: Number(y),
        tolerance: Number(opts.tolerance ?? 0),
        contiguous: !opts.global,
        sampleComposite: Boolean(opts.composite),
        mode: (opts.mode as SelectionMode) ?? 'replace',
        layer: opts.layer as string | undefined,
        frame: parseOptionalInt(opts.frame as string | undefined),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Magic wand selected from (${x},${y})`);
    });

  sel
    .command('all <file>')
    .description('Select entire canvas')
    .action((file: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'select-all' });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Selected all');
    });

  sel
    .command('none <file>')
    .description('Clear active selection')
    .action((file: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'select-none' });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Cleared selection');
    });

  sel
    .command('invert <file>')
    .description('Invert active selection')
    .action((file: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'select-invert' });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Inverted selection');
    });

  const tr = program.command('transform').description('Canvas/sprite sizing, crop, trim, flip, rotate, shift');

  tr.command('resize-canvas <file> <width> <height>')
    .description('Resize canvas bounds with anchor alignment (does not scale pixels)')
    .option(
      '--anchor <anchor>',
      'top-left|top|top-right|left|center|right|bottom-left|bottom|bottom-right',
      'center',
    )
    .option('--fill <color>', 'Optional fill color for newly expanded area')
    .action((file: string, w: string, h: string, opts: { anchor: Anchor; fill?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'resize-canvas',
        width: Number(w),
        height: Number(h),
        anchor: opts.anchor,
        fill: opts.fill,
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Resized canvas to ${doc.width}x${doc.height}`);
    });

  tr.command('resize-sprite <file> <width> <height>')
    .description('Scale entire sprite using crisp nearest-neighbor interpolation')
    .action((file: string, w: string, h: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'resize-sprite',
        width: Number(w),
        height: Number(h),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Scaled sprite to ${doc.width}x${doc.height}`);
    });

  tr.command('crop <file> [x] [y] [width] [height]')
    .description('Crop canvas to given rect or to active selection if omitted')
    .action((file: string, x?: string, y?: string, w?: string, h?: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'crop',
        x: parseOptionalInt(x),
        y: parseOptionalInt(y),
        width: parseOptionalInt(w),
        height: parseOptionalInt(h),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Cropped canvas to ${doc.width}x${doc.height}`);
    });

  tr.command('trim <file>')
    .description('Auto-trim transparent margins around sprite content across all frames')
    .action((file: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'trim' });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Trimmed canvas to ${doc.width}x${doc.height}`);
    });

  tr.command('flip <file> <direction>')
    .description('Flip cel or entire document (horizontal | vertical)')
    .option('--scope <cel|document>', 'Flip scope', 'cel')
    .option('--layer <selector>', 'Target layer (when scope=cel)')
    .option('--frame <n>', 'Target frame (when scope=cel)')
    .action((file: string, direction: FlipDirection, opts: { scope: 'cel' | 'document'; layer?: string; frame?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'flip',
        direction,
        scope: opts.scope,
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Flipped ${opts.scope} ${direction}`);
    });

  tr.command('rotate <file> <angle>')
    .description('Rotate entire sprite by 90, 180, or 270 degrees clockwise')
    .action((file: string, angle: string) => {
      const a = Number(angle);
      if (a !== 90 && a !== 180 && a !== 270) {
        throw new Error('Angle must be 90, 180, or 270');
      }
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'rotate', angle: a as RotateAngle });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Rotated sprite ${a} deg -> ${doc.width}x${doc.height}`);
    });

  tr.command('shift <file> [dx] [dy]')
    .description(
      'Move cel(s) or active selection by (dx, dy). Non-destructive by default: off-canvas pixels are preserved.',
    )
    .option('--dx <px>', 'Horizontal shift delta (supports negative values)')
    .option('--dy <px>', 'Vertical shift delta (supports negative values)')
    .option('--wrap', 'Wrap visible canvas pixels around edges (seamless tile mode)')
    .option('--layer <selector>', 'Single target layer')
    .option('--layers <csv>', 'Comma-separated layers (defaults to selected layers)')
    .option('--frame <n>', 'Single target frame index')
    .option('--frames <csv>', 'Comma-separated/range frame indices e.g. "0,2" or "0-3"')
    .action(
      (
        file: string,
        dxPos: string | undefined,
        dyPos: string | undefined,
        opts: {
          dx?: string;
          dy?: string;
          wrap?: boolean;
          layer?: string;
          layers?: string;
          frame?: string;
          frames?: string;
        },
      ) => {
        const dxVal = Number(opts.dx ?? dxPos ?? 0);
        const dyVal = Number(opts.dy ?? dyPos ?? 0);
        if (Number.isNaN(dxVal) || Number.isNaN(dyVal)) {
          throw new Error('shift requires numeric dx and dy');
        }
        const doc = loadDocumentFile(file);
        const res = applyOperation(doc, {
          type: 'shift',
          dx: dxVal,
          dy: dyVal,
          wrap: Boolean(opts.wrap),
          layer: opts.layer,
          layers: parseCsvList(opts.layers),
          frame: parseOptionalInt(opts.frame),
          frames: parseFrameList(opts.frames),
        });
        saveDocumentFile(file, doc);
        printOutput(
          isJson(),
          res,
          `Shifted ${String(res.details?.celsMoved ?? 0)} cel(s) by (${dxVal}, ${dyVal})`,
        );
      },
    );
}
