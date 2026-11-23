import type { Command } from 'commander';
import {
  applyOperation,
  BLEND_MODES,
  getBufferBounds,
  getCelEntry,
  PALETTE_PRESETS,
  resolveFrameIndex,
  resolveLayer,
  type BlendMode,
  type MultiSelectMode,
  type TagDirection,
} from '../../core/index.js';
import {
  loadDocumentFile,
  parseBoolFlag,
  parseCsvList,
  parseFrameList,
  parseOptionalInt,
  printOutput,
  saveDocumentFile,
} from '../fs-io.js';

export function registerColorPaletteLayerAnimationCommands(
  program: Command,
  isJson: () => boolean,
): void {
  // COLOR
  const color = program.command('color').description('Foreground/background colors and color adjustments');

  color
    .command('fg <file> <hex>')
    .description('Set foreground color')
    .action(async (file: string, hex: string) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'set-fg-color', color: hex });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `FG color = ${doc.fgColor}`);
    });

  color
    .command('bg <file> <hex>')
    .description('Set background color')
    .action(async (file: string, hex: string) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'set-bg-color', color: hex });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `BG color = ${doc.bgColor}`);
    });

  color
    .command('swap <file>')
    .description('Swap foreground and background colors')
    .action(async (file: string) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'swap-colors' });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Swapped FG=${doc.fgColor}, BG=${doc.bgColor}`);
    });

  color
    .command('hsl <file>')
    .description('Adjust Hue (-180..180), Saturation (-100..100), Lightness (-100..100)')
    .option('--hue <deg>', 'Hue shift', '0')
    .option('--sat <delta>', 'Saturation shift', '0')
    .option('--light <delta>', 'Lightness shift', '0')
    .option('--scope <cel|layer|all>', 'Adjustment scope', 'cel')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, opts: Record<string, string | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'adjust-hsl',
        hue: Number(opts.hue ?? 0),
        saturation: Number(opts.sat ?? 0),
        lightness: Number(opts.light ?? 0),
        scope: (opts.scope as 'cel' | 'layer' | 'all') ?? 'cel',
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Adjusted HSL (H:${opts.hue} S:${opts.sat} L:${opts.light})`);
    });

  color
    .command('bc <file>')
    .description('Adjust Brightness (-100..100) and Contrast (-100..100)')
    .option('--brightness <n>', 'Brightness shift', '0')
    .option('--contrast <n>', 'Contrast shift', '0')
    .option('--scope <cel|layer|all>', 'Adjustment scope', 'cel')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, opts: Record<string, string | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'adjust-bc',
        brightness: Number(opts.brightness ?? 0),
        contrast: Number(opts.contrast ?? 0),
        scope: (opts.scope as 'cel' | 'layer' | 'all') ?? 'cel',
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Adjusted Brightness=${opts.brightness}, Contrast=${opts.contrast}`);
    });

  color
    .command('invert <file>')
    .description('Invert RGB colors')
    .option('--scope <cel|layer|all>', 'Adjustment scope', 'cel')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, opts: { scope: 'cel' | 'layer' | 'all'; layer?: string; frame?: string }) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'color-invert',
        scope: opts.scope,
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Inverted colors');
    });

  color
    .command('grayscale <file>')
    .description('Convert colors to grayscale')
    .option('--scope <cel|layer|all>', 'Adjustment scope', 'cel')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, opts: { scope: 'cel' | 'layer' | 'all'; layer?: string; frame?: string }) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'color-grayscale',
        scope: opts.scope,
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Converted to grayscale');
    });

  color
    .command('replace <file> <from> <to>')
    .description('Replace one color with another')
    .option('--tolerance <0-255>', 'Color matching tolerance', '0')
    .option('--scope <cel|layer|all>', 'Scope', 'cel')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action(async (file: string, from: string, to: string, opts: Record<string, string | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'color-replace',
        from,
        to,
        tolerance: Number(opts.tolerance ?? 0),
        scope: (opts.scope as 'cel' | 'layer' | 'all') ?? 'cel',
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Replaced ${res.details?.pixelsReplaced ?? 0} pixel(s) (${from} -> ${to})`);
    });

  // PALETTE
  const pal = program.command('palette').description('Manage project color palette');

  pal
    .command('presets')
    .description('List built-in palette presets')
    .action(async () => {
      const names = Object.keys(PALETTE_PRESETS);
      printOutput(
        isJson(),
        { presets: PALETTE_PRESETS },
        names.map((n) => `${n} (${PALETTE_PRESETS[n].length} colors)`).join('\n'),
      );
    });

  pal
    .command('list <file>')
    .description('List colors in project palette')
    .action(async (file: string) => {
      const doc = await loadDocumentFile(file);
      printOutput(
        isJson(),
        { palette: doc.palette },
        doc.palette.map((c, i) => `[${i}] ${c}`).join('\n'),
      );
    });

  pal
    .command('add <file> <color>')
    .description('Append color to palette')
    .action(async (file: string, hex: string) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'palette-add', color: hex });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Added ${String(res.details?.color)} at index ${String(res.details?.index)}`);
    });

  pal
    .command('set <file> <index> <color>')
    .description('Update palette color at index')
    .action(async (file: string, index: string, hex: string) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'palette-set', index: Number(index), color: hex });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set palette[${index}] = ${String(res.details?.color)}`);
    });

  pal
    .command('remove <file> <index>')
    .description('Remove palette entry at index')
    .action(async (file: string, index: string) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'palette-remove', index: Number(index) });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Removed palette[${index}]`);
    });

  pal
    .command('preset <file> <presetName>')
    .description('Load a built-in palette preset')
    .action(async (file: string, presetName: string) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'palette-load-preset', preset: presetName });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Loaded palette preset "${presetName}" (${doc.palette.length} colors)`);
    });

  pal
    .command('extract <file>')
    .description('Extract palette from colors currently used in the sprite')
    .option('--max <n>', 'Max colors', '64')
    .action(async (file: string, opts: { max: string }) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'palette-extract', maxColors: Number(opts.max) });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Extracted ${doc.palette.length} colors into palette`);
    });

  // LAYER
  const layer = program
    .command('layer')
    .description('Manage layers, multi-selection, block reorder, opacity, visibility, and blend modes');

  layer
    .command('list <file>')
    .description('List all layers from bottom (0) to top (* active, + multi-selected)')
    .action(async (file: string) => {
      const doc = await loadDocumentFile(file);
      const selSet = new Set(doc.selectedLayerIds);
      printOutput(
        isJson(),
        { activeLayerId: doc.activeLayerId, selectedLayerIds: doc.selectedLayerIds, layers: doc.layers },
        doc.layers
          .map((l, i) => {
            const mark = l.id === doc.activeLayerId ? '*' : selSet.has(l.id) ? '+' : ' ';
            return `${mark} [${i}] ${l.name} (${l.id}) vis=${l.visible} lock=${l.locked} opacity=${l.opacity} blend=${l.blendMode}`;
          })
          .join('\n'),
      );
    });

  layer
    .command('add <file>')
    .description('Add a new layer and select it')
    .option('--name <name>', 'Layer name')
    .option('--opacity <0-255>', 'Layer opacity', '255')
    .option('--blend <mode>', `Blend mode (${BLEND_MODES.join('|')})`, 'normal')
    .option('--index <n>', 'Insert position (0 = bottom)')
    .action(async (file: string, opts: Record<string, string | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'layer-add',
        name: opts.name,
        opacity: parseOptionalInt(opts.opacity),
        blendMode: (opts.blend as BlendMode) ?? 'normal',
        index: parseOptionalInt(opts.index),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Added layer "${(res.details?.layer as { name: string })?.name}"`);
    });

  layer
    .command('remove <file> [selector]')
    .description('Remove one or more layers (supports --layers csv or --selected)')
    .option('--layers <csv>', 'Comma-separated layer selectors')
    .option('--selected', 'Remove all currently selected layers')
    .action(async (file: string, selector: string | undefined, opts: { layers?: string; selected?: boolean }) => {
      const doc = await loadDocumentFile(file);
      const layersArg = parseCsvList(opts.layers) ?? (opts.selected ? doc.selectedLayerIds : undefined);
      const res = applyOperation(doc, { type: 'layer-remove', layer: selector, layers: layersArg });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Removed layer(s): ${JSON.stringify(res.details?.removedLayerIds)}`);
    });

  layer
    .command('rename <file> <newName>')
    .description('Rename a layer')
    .option('--layer <selector>', 'Target layer')
    .action(async (file: string, newName: string, opts: { layer?: string }) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-rename', layer: opts.layer, name: newName });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Renamed layer to "${newName}"`);
    });

  layer
    .command('visibility <file> <state>')
    .description('Show/hide layer(s) (on|off)')
    .option('--layer <selector>', 'Target layer')
    .option('--layers <csv>', 'Comma-separated target layers')
    .option('--selected', 'Apply to all currently selected layers')
    .action(async (file: string, state: string, opts: { layer?: string; layers?: string; selected?: boolean }) => {
      const doc = await loadDocumentFile(file);
      const visible = parseBoolFlag(state);
      const layersArg = parseCsvList(opts.layers) ?? (opts.selected ? doc.selectedLayerIds : undefined);
      const res = applyOperation(doc, { type: 'layer-visibility', layer: opts.layer, layers: layersArg, visible });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set layer visibility = ${visible}`);
    });

  layer
    .command('lock <file> <state>')
    .description('Lock/unlock layer(s) (on|off)')
    .option('--layer <selector>', 'Target layer')
    .option('--layers <csv>', 'Comma-separated target layers')
    .option('--selected', 'Apply to all currently selected layers')
    .action(async (file: string, state: string, opts: { layer?: string; layers?: string; selected?: boolean }) => {
      const doc = await loadDocumentFile(file);
      const locked = parseBoolFlag(state);
      const layersArg = parseCsvList(opts.layers) ?? (opts.selected ? doc.selectedLayerIds : undefined);
      const res = applyOperation(doc, { type: 'layer-lock', layer: opts.layer, layers: layersArg, locked });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set layer lock = ${locked}`);
    });

  layer
    .command('opacity <file> <value>')
    .description('Set layer opacity (0..255)')
    .option('--layer <selector>', 'Target layer')
    .option('--layers <csv>', 'Comma-separated target layers')
    .option('--selected', 'Apply to all currently selected layers')
    .action(async (file: string, value: string, opts: { layer?: string; layers?: string; selected?: boolean }) => {
      const doc = await loadDocumentFile(file);
      const layersArg = parseCsvList(opts.layers) ?? (opts.selected ? doc.selectedLayerIds : undefined);
      const res = applyOperation(doc, {
        type: 'layer-opacity',
        layer: opts.layer,
        layers: layersArg,
        opacity: Number(value),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set layer opacity = ${value}`);
    });

  layer
    .command('blend <file> <mode>')
    .description(`Set layer blend mode (${BLEND_MODES.join('|')})`)
    .option('--layer <selector>', 'Target layer')
    .option('--layers <csv>', 'Comma-separated target layers')
    .option('--selected', 'Apply to all currently selected layers')
    .action(async (file: string, mode: string, opts: { layer?: string; layers?: string; selected?: boolean }) => {
      if (!BLEND_MODES.includes(mode as BlendMode)) {
        throw new Error(`Invalid blend mode "${mode}". Allowed: ${BLEND_MODES.join(', ')}`);
      }
      const doc = await loadDocumentFile(file);
      const layersArg = parseCsvList(opts.layers) ?? (opts.selected ? doc.selectedLayerIds : undefined);
      const res = applyOperation(doc, {
        type: 'layer-blend',
        layer: opts.layer,
        layers: layersArg,
        blendMode: mode as BlendMode,
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set layer blendMode = ${mode}`);
    });

  layer
    .command('move <file> <toIndex>')
    .description('Move a single layer to stack index (0 = bottom)')
    .option('--layer <selector>', 'Target layer')
    .action(async (file: string, toIndex: string, opts: { layer?: string }) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-move', layer: opts.layer, toIndex: Number(toIndex) });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Moved layer to index ${toIndex}`);
    });

  layer
    .command('reorder <file> <toIndex>')
    .description('Move one or more layers as a block before stack gap index (0..layerCount)')
    .option('--layers <csv>', 'Comma-separated layers (defaults to selected layers)')
    .action(async (file: string, toIndex: string, opts: { layers?: string }) => {
      const doc = await loadDocumentFile(file);
      const layersArg = parseCsvList(opts.layers) ?? doc.selectedLayerIds;
      const res = applyOperation(doc, {
        type: 'layer-reorder',
        layers: layersArg,
        toIndex: Number(toIndex),
      });
      await saveDocumentFile(file, doc);
      printOutput(
        isJson(),
        res,
        `Reordered layers -> [${(res.details?.order as string[] | undefined)?.join(', ') ?? ''}]`,
      );
    });

  layer
    .command('duplicate <file>')
    .description('Duplicate layer(s) and all cels')
    .option('--layer <selector>', 'Target layer')
    .option('--layers <csv>', 'Comma-separated target layers')
    .option('--selected', 'Duplicate all currently selected layers')
    .option('--name <name>', 'Name for duplicated layer (single layer only)')
    .action(async (file: string, opts: { layer?: string; layers?: string; selected?: boolean; name?: string }) => {
      const doc = await loadDocumentFile(file);
      const layersArg = parseCsvList(opts.layers) ?? (opts.selected ? doc.selectedLayerIds : undefined);
      const res = applyOperation(doc, {
        type: 'layer-duplicate',
        layer: opts.layer,
        layers: layersArg,
        name: opts.name,
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Duplicated layer(s)');
    });

  layer
    .command('merge-down <file>')
    .description('Merge layer into the layer immediately below it (preserves off-canvas bounds)')
    .option('--layer <selector>', 'Target layer')
    .action(async (file: string, opts: { layer?: string }) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-merge-down', layer: opts.layer });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Merged layer down');
    });

  layer
    .command('merge <file>')
    .description('Merge multiple specified or selected layers into one (preserves off-canvas bounds)')
    .option('--layers <csv>', 'Comma-separated layers (defaults to selected layers)')
    .action(async (file: string, opts: { layers?: string }) => {
      const doc = await loadDocumentFile(file);
      const layersArg = parseCsvList(opts.layers) ?? doc.selectedLayerIds;
      const res = applyOperation(doc, { type: 'layer-merge', layers: layersArg });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Merged ${String(res.details?.mergedCount ?? 0)} layer(s)`);
    });

  layer
    .command('flatten <file>')
    .description('Flatten all visible layers into one')
    .action(async (file: string) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-flatten' });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Flattened all layers');
    });

  layer
    .command('select <file> <selectors...>')
    .description('Select one or more layers (supports --mode replace|add|toggle|range)')
    .option('--mode <replace|add|toggle|range>', 'Selection mode', 'replace')
    .option('--anchor <selector>', 'Range anchor layer for --mode range')
    .action(async (
        file: string,
        selectors: string[],
        opts: { mode: MultiSelectMode; anchor?: string },
      ) => {
        const doc = await loadDocumentFile(file);
        const res = applyOperation(doc, {
          type: 'layer-select',
          layers: selectors,
          mode: opts.mode,
          anchorLayer: opts.anchor,
        });
        await saveDocumentFile(file, doc);
        printOutput(
          isJson(),
          res,
          `Selected ${doc.selectedLayerIds.length} layer(s), active=${doc.activeLayerId}`,
        );
      },
    );

  // FRAME
  const frame = program
    .command('frame')
    .description('Manage animation frames, multi-selection, block reorder, and timing');

  frame
    .command('list <file>')
    .description('List all frames and durations (* active, + multi-selected)')
    .action(async (file: string) => {
      const doc = await loadDocumentFile(file);
      const selSet = new Set(doc.selectedFrameIndices);
      printOutput(
        isJson(),
        {
          activeFrameIndex: doc.activeFrameIndex,
          selectedFrameIndices: doc.selectedFrameIndices,
          frames: doc.frames,
        },
        doc.frames
          .map((f, i) => {
            const mark = i === doc.activeFrameIndex ? '*' : selSet.has(i) ? '+' : ' ';
            return `${mark} [${i}] ${f.id} duration=${f.durationMs}ms`;
          })
          .join('\n'),
      );
    });

  frame
    .command('add <file>')
    .description('Add a new animation frame')
    .option('--duration <ms>', 'Frame duration in milliseconds')
    .option('--index <n>', 'Insert index')
    .option('--duplicate', 'Copy cels from previous frame')
    .action(async (file: string, opts: { duration?: string; index?: string; duplicate?: boolean }) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'frame-add',
        durationMs: parseOptionalInt(opts.duration),
        index: parseOptionalInt(opts.index),
        duplicatePrevious: Boolean(opts.duplicate),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Added frame #${String(res.details?.frameIndex)}`);
    });

  frame
    .command('duplicate <file>')
    .description('Duplicate frame(s)')
    .option('--frame <n>', 'Single source frame index')
    .option('--frames <csv>', 'Comma-separated/range frame indices e.g. "0,2" or "0-2"')
    .option('--selected', 'Duplicate all currently selected frames')
    .action(async (file: string, opts: { frame?: string; frames?: string; selected?: boolean }) => {
      const doc = await loadDocumentFile(file);
      const framesArg = parseFrameList(opts.frames) ?? (opts.selected ? doc.selectedFrameIndices : undefined);
      const res = applyOperation(doc, {
        type: 'frame-duplicate',
        frame: parseOptionalInt(opts.frame),
        frames: framesArg,
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Duplicated frame(s) -> ${JSON.stringify(res.details?.frameIndices)}`);
    });

  frame
    .command('remove <file>')
    .description('Remove frame(s)')
    .option('--frame <n>', 'Single frame index')
    .option('--frames <csv>', 'Comma-separated/range frame indices')
    .option('--selected', 'Remove all currently selected frames')
    .action(async (file: string, opts: { frame?: string; frames?: string; selected?: boolean }) => {
      const doc = await loadDocumentFile(file);
      const framesArg = parseFrameList(opts.frames) ?? (opts.selected ? doc.selectedFrameIndices : undefined);
      const res = applyOperation(doc, {
        type: 'frame-remove',
        frame: parseOptionalInt(opts.frame),
        frames: framesArg,
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Removed frame(s): ${JSON.stringify(res.details?.removedFrameIndices)}`);
    });

  frame
    .command('duration <file> <ms>')
    .description('Set frame duration in milliseconds (single or multiple frames)')
    .option('--frame <n>', 'Single frame index')
    .option('--frames <csv>', 'Comma-separated/range frame indices')
    .option('--selected', 'Apply to all currently selected frames')
    .action(async (file: string, ms: string, opts: { frame?: string; frames?: string; selected?: boolean }) => {
      const doc = await loadDocumentFile(file);
      const framesArg = parseFrameList(opts.frames) ?? (opts.selected ? doc.selectedFrameIndices : undefined);
      const res = applyOperation(doc, {
        type: 'frame-duration',
        frame: parseOptionalInt(opts.frame),
        frames: framesArg,
        durationMs: Number(ms),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set duration=${ms}ms on frame(s) ${JSON.stringify(res.details?.frameIndices)}`);
    });

  frame
    .command('move <file> <from> <to>')
    .description('Move a single frame to index')
    .action(async (file: string, from: string, to: string) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'frame-move', frame: Number(from), toIndex: Number(to) });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Moved frame ${from} -> ${to}`);
    });

  frame
    .command('reorder <file> <toIndex>')
    .description('Move one or more frames as a block before gap index (0..frameCount)')
    .option('--frames <csv>', 'Comma-separated/range frame indices (defaults to selected frames)')
    .action(async (file: string, toIndex: string, opts: { frames?: string }) => {
      const doc = await loadDocumentFile(file);
      const framesArg = parseFrameList(opts.frames) ?? doc.selectedFrameIndices;
      const res = applyOperation(doc, {
        type: 'frame-reorder',
        frames: framesArg,
        toIndex: Number(toIndex),
      });
      await saveDocumentFile(file, doc);
      printOutput(
        isJson(),
        res,
        `Reordered frames -> active=${doc.activeFrameIndex}, selected=[${doc.selectedFrameIndices.join(',')}]`,
      );
    });

  frame
    .command('select <file> <indices...>')
    .description('Select one or more frames (supports --mode replace|add|toggle|range)')
    .option('--mode <replace|add|toggle|range>', 'Selection mode', 'replace')
    .option('--anchor <n>', 'Range anchor frame for --mode range')
    .action(async (
        file: string,
        indices: string[],
        opts: { mode: MultiSelectMode; anchor?: string },
      ) => {
        const doc = await loadDocumentFile(file);
        const parsed = parseFrameList(indices.join(',')) ?? [];
        const res = applyOperation(doc, {
          type: 'frame-select',
          frames: parsed,
          mode: opts.mode,
          anchorFrame: parseOptionalInt(opts.anchor),
        });
        await saveDocumentFile(file, doc);
        printOutput(
          isJson(),
          res,
          `Selected frames=[${doc.selectedFrameIndices.join(',')}], active=${doc.activeFrameIndex}`,
        );
      },
    );

  // CEL
  const cel = program.command('cel').description('Operate on layer x frame cels (info, copy, link, unlink, clear, crop-canvas)');

  cel
    .command('info <file>')
    .description('Inspect cel position (x,y), full buffer dimensions, and off-canvas extent')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame')
    .action(async (file: string, opts: { layer?: string; frame?: string }) => {
      const doc = await loadDocumentFile(file);
      const l = resolveLayer(doc, opts.layer);
      const fIdx = resolveFrameIndex(doc, parseOptionalInt(opts.frame));
      const entry = getCelEntry(doc, l.id, fIdx);
      if (!entry) {
        printOutput(isJson(), { empty: true, layer: l.name, frame: fIdx }, `Cel (${l.name}, frame ${fIdx}) is empty`);
        return;
      }
      const localBounds = getBufferBounds(entry.buffer.data, entry.buffer.width, entry.buffer.height);
      const contentBounds = localBounds
        ? {
            x: entry.cel.x + localBounds.x,
            y: entry.cel.y + localBounds.y,
            width: localBounds.width,
            height: localBounds.height,
          }
        : null;
      const extendsOutsideCanvas = contentBounds
        ? contentBounds.x < 0 ||
          contentBounds.y < 0 ||
          contentBounds.x + contentBounds.width > doc.width ||
          contentBounds.y + contentBounds.height > doc.height
        : false;
      const info = {
        layer: l.name,
        frame: fIdx,
        x: entry.cel.x,
        y: entry.cel.y,
        width: entry.buffer.width,
        height: entry.buffer.height,
        contentBounds,
        extendsOutsideCanvas,
      };
      printOutput(
        isJson(),
        { cel: info },
        `Cel (${l.name}, F${fIdx}): pos=(${info.x},${info.y}) buf=${info.width}x${info.height} content=${JSON.stringify(contentBounds)} offCanvas=${extendsOutsideCanvas}`,
      );
    });

  cel
    .command('clear <file>')
    .description('Remove cel content for target layer(s) & frame(s)')
    .option('--layer <selector>', 'Target layer')
    .option('--layers <csv>', 'Comma-separated target layers')
    .option('--frame <n>', 'Target frame')
    .option('--frames <csv>', 'Comma-separated/range target frames')
    .option('--selected', 'Clear all currently selected layer x frame cels')
    .action(async (
        file: string,
        opts: { layer?: string; layers?: string; frame?: string; frames?: string; selected?: boolean },
      ) => {
        const doc = await loadDocumentFile(file);
        const layersArg = parseCsvList(opts.layers) ?? (opts.selected ? doc.selectedLayerIds : undefined);
        const framesArg = parseFrameList(opts.frames) ?? (opts.selected ? doc.selectedFrameIndices : undefined);
        const res = applyOperation(doc, {
          type: 'cel-clear',
          layer: opts.layer,
          layers: layersArg,
          frame: parseOptionalInt(opts.frame),
          frames: framesArg,
        });
        await saveDocumentFile(file, doc);
        printOutput(isJson(), res, 'Cleared cel(s)');
      },
    );

  cel
    .command('copy <file>')
    .description('Copy pixel data and position from one cel to another')
    .requiredOption('--from-frame <n>', 'Source frame index')
    .requiredOption('--to-frame <n>', 'Destination frame index')
    .option('--from-layer <selector>', 'Source layer')
    .option('--to-layer <selector>', 'Destination layer')
    .action(async (file: string, opts: Record<string, string | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'cel-copy',
        fromLayer: opts.fromLayer,
        toLayer: opts.toLayer,
        fromFrame: Number(opts.fromFrame),
        toFrame: Number(opts.toFrame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Copied cel frame ${opts.fromFrame} -> ${opts.toFrame}`);
    });

  cel
    .command('link <file>')
    .description('Link two cels so they share the same pixel buffer')
    .requiredOption('--from-frame <n>', 'Source frame index')
    .requiredOption('--to-frame <n>', 'Destination frame index')
    .option('--from-layer <selector>', 'Source layer')
    .option('--to-layer <selector>', 'Destination layer')
    .action(async (file: string, opts: Record<string, string | undefined>) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'cel-link',
        fromLayer: opts.fromLayer,
        toLayer: opts.toLayer,
        fromFrame: Number(opts.fromFrame),
        toFrame: Number(opts.toFrame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Linked cel frame ${opts.fromFrame} <-> ${opts.toFrame}`);
    });

  cel
    .command('unlink <file>')
    .description('Unlink a shared cel into its own independent buffer')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame')
    .action(async (file: string, opts: { layer?: string; frame?: string }) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'cel-unlink',
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Unlinked cel');
    });

  cel
    .command('crop-canvas <file>')
    .description('Explicitly discard off-canvas pixels on a cel, cropping its buffer to canvas bounds')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame')
    .action(async (file: string, opts: { layer?: string; frame?: string }) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'cel-crop-to-canvas',
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Cropped cel buffer to canvas bounds');
    });

  // TAG
  const tag = program.command('tag').description('Manage named animation tags');

  tag
    .command('list <file>')
    .description('List animation tags')
    .action(async (file: string) => {
      const doc = await loadDocumentFile(file);
      printOutput(
        isJson(),
        { tags: doc.tags },
        doc.tags.length === 0
          ? 'No tags'
          : doc.tags.map((t) => `${t.name} [${t.from}..${t.to}] (${t.direction}) ${t.color}`).join('\n'),
      );
    });

  tag
    .command('add <file> <name> <from> <to>')
    .description('Add a named animation tag over a frame range')
    .option('--direction <forward|reverse|pingpong>', 'Playback direction', 'forward')
    .option('--color <hex>', 'Tag color', '#5fcde4')
    .action(async (file: string, name: string, from: string, to: string, opts: { direction: TagDirection; color: string }) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'tag-add',
        name,
        from: Number(from),
        to: Number(to),
        direction: opts.direction,
        color: opts.color,
      });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Added tag "${name}" [${from}..${to}]`);
    });

  tag
    .command('remove <file> <nameOrId>')
    .description('Remove an animation tag')
    .action(async (file: string, nameOrId: string) => {
      const doc = await loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'tag-remove', nameOrId });
      await saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Removed tag "${nameOrId}"`);
    });
}
