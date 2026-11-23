import fs from 'node:fs';
import type { Command } from 'commander';
import {
  createDocument,
  decodePngToRgba,
  exportAnimatedGif,
  exportFramePng,
  exportSpritesheet,
  importPngIntoDocument,
  type SpritesheetLayout,
} from '../../core/index.js';
import {
  isLiveTarget,
  loadDocumentFile,
  parseOptionalInt,
  printOutput,
  saveDocumentFile,
  writeBinaryFile,
  writeJsonFile,
} from '../fs-io.js';

export function registerIoCommands(program: Command, isJson: () => boolean): void {
  const exp = program.command('export').description('Export pixel art to PNG, Spritesheet, or Animated GIF (supports @live)');

  exp
    .command('png <file>')
    .description('Export a frame as PNG (supports integer upscaling & pixel grid for agent inspection)')
    .requiredOption('-o, --out <path>', 'Output PNG path')
    .option('--frame <n>', 'Frame index (defaults to active frame)')
    .option('--layer <selector>', 'Export only a single layer')
    .option('--scale <n>', 'Integer pixel scale factor (1..32)', '1')
    .option('--grid', 'Overlay pixel gridlines (requires --scale >= 4)')
    .option('--grid-color <hex>', 'Gridline color', '#80808088')
    .option('--bg <hex>', 'Optional opaque background color')
    .action(async (file: string, opts: Record<string, string | boolean | undefined>) => {
      const doc = await loadDocumentFile(file);
      const frame = parseOptionalInt(opts.frame as string | undefined) ?? doc.activeFrameIndex;
      const scale = Number(opts.scale ?? 1);
      const png = exportFramePng(doc, frame, {
        scale,
        grid: Boolean(opts.grid),
        gridColor: opts.gridColor as string | undefined,
        background: opts.bg as string | undefined,
        onlyLayer: opts.layer as string | undefined,
      });
      const outPath = writeBinaryFile(String(opts.out), png);
      printOutput(
        isJson(),
        { out: outPath, bytes: png.length, width: doc.width * scale, height: doc.height * scale, frame },
        `Exported PNG -> ${opts.out} (${doc.width * scale}x${doc.height * scale}, ${png.length} bytes)`,
      );
    });

  exp
    .command('spritesheet <file>')
    .description('Export all animation frames as a spritesheet PNG + optional Aseprite-style JSON metadata')
    .requiredOption('-o, --out <path>', 'Output spritesheet PNG path')
    .option('--meta <path>', 'Optional JSON metadata output path')
    .option('--layout <horizontal|vertical|grid>', 'Sheet layout', 'horizontal')
    .option('--columns <n>', 'Columns count for grid layout')
    .option('--padding <px>', 'Padding between cells', '0')
    .option('--scale <n>', 'Integer scale factor', '1')
    .option('--bg <hex>', 'Optional background color')
    .action(async (file: string, opts: Record<string, string | undefined>) => {
      const doc = await loadDocumentFile(file);
      const sheet = exportSpritesheet(doc, {
        layout: (opts.layout as SpritesheetLayout) ?? 'horizontal',
        columns: parseOptionalInt(opts.columns),
        padding: parseOptionalInt(opts.padding),
        scale: parseOptionalInt(opts.scale),
        background: opts.bg,
      });
      const outPath = writeBinaryFile(String(opts.out), sheet.png);
      let metaPath: string | undefined;
      if (opts.meta) {
        metaPath = writeJsonFile(opts.meta, sheet.metadata);
      }
      printOutput(
        isJson(),
        { out: outPath, meta: metaPath, width: sheet.width, height: sheet.height, frames: doc.frames.length, bytes: sheet.png.length },
        `Exported spritesheet -> ${opts.out} (${sheet.width}x${sheet.height}, ${doc.frames.length} frames)${opts.meta ? ` + ${opts.meta}` : ''}`,
      );
    });

  exp
    .command('gif <file>')
    .description('Export animation as an animated GIF honoring frame durations & transparency')
    .requiredOption('-o, --out <path>', 'Output GIF path')
    .option('--scale <n>', 'Integer scale factor', '1')
    .option('--repeat <n>', '0=forever, -1=once, N=repeat N times', '0')
    .option('--bg <hex>', 'Optional solid background color')
    .option('--tag <name>', 'Export only frames inside an animation tag')
    .action(async (file: string, opts: Record<string, string | undefined>) => {
      const doc = await loadDocumentFile(file);
      const scale = Number(opts.scale ?? 1);
      const gif = exportAnimatedGif(doc, {
        scale,
        repeat: Number(opts.repeat ?? 0),
        background: opts.bg,
        tag: opts.tag,
      });
      const outPath = writeBinaryFile(String(opts.out), gif);
      printOutput(
        isJson(),
        { out: outPath, bytes: gif.length, width: doc.width * scale, height: doc.height * scale, frames: doc.frames.length },
        `Exported GIF -> ${opts.out} (${doc.width * scale}x${doc.height * scale}, ${gif.length} bytes)`,
      );
    });

  const imp = program.command('import').description('Import external images into a PixelArtFactory project (supports @live)');

  imp
    .command('png <file>')
    .description('Import a PNG into an existing project cel (or @live), or create a new project from PNG')
    .requiredOption('-i, --in <path>', 'Input PNG path')
    .option('--layer <selector>', 'Destination layer')
    .option('--frame <n>', 'Destination frame')
    .option('--x <px>', 'Horizontal paste offset', '0')
    .option('--y <px>', 'Vertical paste offset', '0')
    .option('--resize-canvas', 'Resize project canvas to match PNG dimensions')
    .option('--create', 'Create new .paf.json sized to the imported PNG')
    .action(async (file: string, opts: Record<string, string | boolean | undefined>) => {
      const pngBytes = new Uint8Array(fs.readFileSync(String(opts.in)));
      let doc;
      if (!isLiveTarget(file) && (opts.create || !fs.existsSync(file))) {
        const decoded = decodePngToRgba(pngBytes);
        doc = createDocument({
          name: file.replace(/^.*[\\/]/, '').replace(/\.paf(\.json)?$/i, ''),
          width: decoded.width,
          height: decoded.height,
        });
      } else {
        doc = await loadDocumentFile(file);
      }
      const res = importPngIntoDocument(doc, pngBytes, {
        layer: opts.layer as string | undefined,
        frame: parseOptionalInt(opts.frame as string | undefined),
        resizeCanvas: Boolean(opts.resizeCanvas),
        offsetX: parseOptionalInt(opts.x as string | undefined),
        offsetY: parseOptionalInt(opts.y as string | undefined),
      });
      const savedPath = await saveDocumentFile(file, doc);
      printOutput(
        isJson(),
        { file: savedPath, importedWidth: res.width, importedHeight: res.height, canvasWidth: doc.width, canvasHeight: doc.height },
        `Imported ${opts.in} (${res.width}x${res.height}) into ${file}`,
      );
    });
}
