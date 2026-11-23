import fs from 'node:fs';
import type { Command } from 'commander';
import {
  applyOperations,
  createDocument,
  inspectDocumentInfo,
  inspectFrameCanvas,
  type Operation,
} from '../../core/index.js';
import {
  isLiveTarget,
  loadDocumentFile,
  parseOptionalInt,
  parseRegionString,
  printOutput,
  readStdinUtf8,
  resolveTargetLiveUrl,
  saveDocumentFile,
} from '../fs-io.js';

export function registerProjectCommands(program: Command, isJson: () => boolean): void {
  program
    .command('new <file>')
    .description('Create a new .paf.json pixel art project (or pass @live to reset running Studio)')
    .option('-W, --width <px>', 'Canvas width in pixels', '32')
    .option('-H, --height <px>', 'Canvas height in pixels', '32')
    .option('--name <name>', 'Document display name')
    .option('--palette <preset>', 'Palette preset (endesga32, db32, pico8, sweetie16, gameboy, grayscale16)', 'endesga32')
    .option('--duration <ms>', 'Default frame duration in ms', '120')
    .action(async (file: string, opts: Record<string, string>) => {
      const width = Number(opts.width);
      const height = Number(opts.height);
      const durationMs = Number(opts.duration);
      const doc = createDocument({
        name:
          opts.name ??
          (isLiveTarget(file)
            ? 'sprite'
            : file.replace(/^.*[\\/]/, '').replace(/\.paf(\.json)?$/i, '')),
        width,
        height,
        palette: opts.palette,
        frameDurationMs: durationMs,
      });
      const savedPath = await saveDocumentFile(file, doc);
      printOutput(
        isJson(),
        { file: savedPath, width: doc.width, height: doc.height, palette: opts.palette, info: inspectDocumentInfo(doc) },
        `Created ${file} (${doc.width}x${doc.height}, palette=${opts.palette})`,
      );
    });

  program
    .command('info <file>')
    .description('Show project metadata: dimensions, layers, frames, tags, palette, selection (supports @live)')
    .action(async (file: string) => {
      const doc = await loadDocumentFile(file);
      const info = inspectDocumentInfo(doc);
      const lines = [
        `Project: ${info.name} (${info.width}x${info.height})`,
        `Active: layer=${info.activeLayerId} (selected=${info.selectedLayerIds.length}), frame=${info.activeFrameIndex} (selected=[${info.selectedFrameIndices.join(',')}]), fg=${info.fgColor}, bg=${info.bgColor}`,
        `Selection: ${info.selectionBounds ? JSON.stringify(info.selectionBounds) : 'none'}`,
        `Layers (${info.layers.length}, bottom->top):`,
        ...info.layers.map((l) => {
          const offCount = l.cels.filter((c) => c.extendsOutsideCanvas).length;
          return `  [${l.index}] ${l.name} (${l.id}) vis=${l.visible} lock=${l.locked} opacity=${l.opacity} blend=${l.blendMode} frames=[${l.populatedFrames.join(',')}]${offCount > 0 ? ` offCanvasCels=${offCount}` : ''}`;
        }),
        `Frames (${info.frames.length}): ${info.frames.map((f) => `#${f.index}(${f.durationMs}ms)`).join(', ')}`,
        `Tags (${info.tags.length}): ${info.tags.map((t) => `${t.name}[${t.from}-${t.to}:${t.direction}]`).join(', ') || 'none'}`,
        `Palette (${info.paletteCount}): ${info.palette.slice(0, 16).join(' ')}${info.paletteCount > 16 ? ' ...' : ''}`,
      ];
      printOutput(isJson(), { info }, lines.join('\n'));
    });

  program
    .command('inspect <file>')
    .description('Inspect canvas pixels as ASCII grid, ANSI truecolor preview, or JSON (supports @live)')
    .option('--frame <n>', 'Frame index (defaults to active frame)')
    .option('--layer <selector>', 'Inspect only a single layer (id, name, or index)')
    .option('--region <x,y,w,h>', 'Sub-region to inspect')
    .option('--format <fmt>', 'Output format: ascii | ansi', 'ascii')
    .action(async (file: string, opts: Record<string, string | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = inspectFrameCanvas(doc, {
        frame: parseOptionalInt(opts.frame),
        layer: opts.layer,
        region: opts.region ? parseRegionString(opts.region) : undefined,
        format: opts.format === 'ansi' ? 'ansi' : 'ascii',
      });
      printOutput(isJson(), res, res.text);
    });

  program
    .command('exec <file>')
    .description('Execute a batch of JSON Operation objects atomically on a project (supports @live)')
    .option('--ops <path>', 'Path to a JSON file containing an Operation[] array (or { operations: [...] })')
    .option('--inline <json>', 'Inline JSON array of Operation objects')
    .option('--stdin', 'Read JSON Operation[] array from stdin')
    .action(async (file: string, opts: { ops?: string; inline?: string; stdin?: boolean }) => {
      let raw = '';
      if (opts.ops) {
        raw = fs.readFileSync(opts.ops, 'utf-8');
      } else if (opts.inline) {
        raw = opts.inline;
      } else if (opts.stdin) {
        raw = await readStdinUtf8();
      } else {
        throw new Error('Provide one of --ops <file>, --inline <json>, or --stdin');
      }
      const parsed = JSON.parse(raw) as Operation[] | { operations: Operation[] };
      const ops = Array.isArray(parsed) ? parsed : parsed.operations;
      if (!Array.isArray(ops)) {
        throw new Error('Operations payload must be a JSON array or { operations: [...] }');
      }

      if (isLiveTarget(file)) {
        const url = await resolveTargetLiveUrl(file);
        const resp = await fetch(`${url}/api/live/exec`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ operations: ops }),
        });
        const json = (await resp.json()) as {
          ok: boolean;
          count?: number;
          results?: unknown[];
          revision?: number;
          error?: string;
        };
        if (!resp.ok || !json.ok) {
          throw new Error(json.error ?? `Live exec failed on ${url}`);
        }
        printOutput(
          isJson(),
          { file: url, count: json.count, revision: json.revision, results: json.results },
          `Executed ${json.count} live operation(s) on ${url} (rev=${json.revision})`,
        );
        return;
      }

      const doc = await loadDocumentFile(file);
      const results = applyOperations(doc, ops);
      await saveDocumentFile(file, doc);
      printOutput(
        isJson(),
        { file, count: results.length, results },
        `Executed ${results.length} operation(s) on ${file}`,
      );
    });

  program
    .command('ops')
    .description('List all supported JSON Operation types for `paf exec`')
    .action(() => {
      const opsCatalog = {
        drawing: [
          'set-pixels { pixels: [{x,y,color}], blend?, layer?, frame? }',
          'stroke { points: [{x,y}], color?, brush?: {shape,size,opacity,pixelPerfect,symmetryX,symmetryY}, erase?, layer?, frame? }',
          'line { x0, y0, x1, y1, color?, brush?, erase?, layer?, frame? }',
          'rect { x, y, width, height, color?, filled?, brush?, erase?, layer?, frame? }',
          'ellipse { x, y, width, height, color?, filled?, brush?, erase?, layer?, frame? }',
          'fill { x, y, color?, tolerance?, contiguous?, layer?, frame? }',
          'eyedrop { x, y, sampleComposite?, target?: "fg"|"bg"|"none", layer?, frame? }',
          'clear { layer?, frame? }',
        ],
        selection: [
          'select-rect { x, y, width, height, mode?: "replace"|"add"|"subtract" }',
          'select-ellipse { x, y, width, height, mode? }',
          'select-wand { x, y, tolerance?, contiguous?, sampleComposite?, mode?, layer?, frame? }',
          'select-all {} | select-none {} | select-invert {}',
        ],
        colorAndPalette: [
          'set-fg-color { color } | set-bg-color { color } | swap-colors {}',
          'palette-add { color } | palette-set { index, color } | palette-remove { index } | palette-load-preset { preset } | palette-extract { maxColors? }',
          'adjust-hsl { hue?, saturation?, lightness?, scope?: "cel"|"layer"|"all", layer?, frame? }',
          'adjust-bc { brightness?, contrast?, scope?, layer?, frame? }',
          'color-invert { scope?, layer?, frame? } | color-grayscale { scope?, layer?, frame? }',
          'color-replace { from, to, tolerance?, scope?, layer?, frame? }',
          'auto-outline { color?, mode?: "4-way"|"8-way"|"inside", scope?, layer?, frame? }',
        ],
        transform: [
          'resize-canvas { width, height, anchor?, fill? }',
          'resize-sprite { width, height }',
          'crop { x?, y?, width?, height? } | trim {}',
          'flip { direction: "horizontal"|"vertical", scope?: "cel"|"document", layer?, frame? }',
          'rotate { angle: 90|180|270 }',
          'shift { dx, dy, wrap?, layer?, layers?, frame?, frames? } (non-destructive off-canvas move by default)',
        ],
        layers: [
          'layer-add { name?, opacity?, blendMode?, index? } | layer-remove { layer?, layers? } | layer-rename { layer?, name }',
          'layer-visibility { layer?, layers?, visible } | layer-lock { layer?, layers?, locked } | layer-opacity { layer?, layers?, opacity } | layer-blend { layer?, layers?, blendMode }',
          'layer-move { layer?, toIndex } | layer-reorder { layers, toIndex } | layer-duplicate { layer?, layers?, name? } | layer-merge-down { layer? } | layer-merge { layers? } | layer-flatten {}',
          'layer-select { layer?, layers?, mode?: "replace"|"add"|"toggle"|"range", anchorLayer? }',
        ],
        animation: [
          'frame-add { durationMs?, index?, duplicatePrevious? } | frame-duplicate { frame?, frames? } | frame-remove { frame?, frames? }',
          'frame-duration { frame?, frames?, durationMs } | frame-move { frame, toIndex } | frame-reorder { frames, toIndex }',
          'frame-select { frame?, frames?, mode?: "replace"|"add"|"toggle"|"range", anchorFrame? }',
          'cel-clear { layer?, layers?, frame?, frames? } | cel-copy { fromLayer?, fromFrame, toLayer?, toFrame } | cel-link { fromLayer?, fromFrame, toLayer?, toFrame } | cel-unlink { layer?, frame? } | cel-crop-to-canvas { layer?, frame? }',
          'tag-add { name, from, to, direction?: "forward"|"reverse"|"pingpong", color? } | tag-remove { nameOrId }',
        ],
      };
      const text = Object.entries(opsCatalog)
        .map(([cat, items]) => `[${cat}]\n${items.map((i) => `  - ${i}`).join('\n')}`)
        .join('\n\n');
      printOutput(isJson(), { operations: opsCatalog }, text);
    });
}
