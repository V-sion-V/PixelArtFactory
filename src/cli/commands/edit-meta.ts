import type { Command } from 'commander';
import {
  applyOperation,
  BLEND_MODES,
  PALETTE_PRESETS,
  type BlendMode,
  type TagDirection,
} from '../../core/index.js';
import {
  loadDocumentFile,
  parseBoolFlag,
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
    .action((file: string, hex: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'set-fg-color', color: hex });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `FG color = ${doc.fgColor}`);
    });

  color
    .command('bg <file> <hex>')
    .description('Set background color')
    .action((file: string, hex: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'set-bg-color', color: hex });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `BG color = ${doc.bgColor}`);
    });

  color
    .command('swap <file>')
    .description('Swap foreground and background colors')
    .action((file: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'swap-colors' });
      saveDocumentFile(file, doc);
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
    .action((file: string, opts: Record<string, string | undefined>) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'adjust-hsl',
        hue: Number(opts.hue ?? 0),
        saturation: Number(opts.sat ?? 0),
        lightness: Number(opts.light ?? 0),
        scope: (opts.scope as 'cel' | 'layer' | 'all') ?? 'cel',
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      saveDocumentFile(file, doc);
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
    .action((file: string, opts: Record<string, string | undefined>) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'adjust-bc',
        brightness: Number(opts.brightness ?? 0),
        contrast: Number(opts.contrast ?? 0),
        scope: (opts.scope as 'cel' | 'layer' | 'all') ?? 'cel',
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Adjusted Brightness=${opts.brightness}, Contrast=${opts.contrast}`);
    });

  color
    .command('invert <file>')
    .description('Invert RGB colors')
    .option('--scope <cel|layer|all>', 'Adjustment scope', 'cel')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action((file: string, opts: { scope: 'cel' | 'layer' | 'all'; layer?: string; frame?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'color-invert',
        scope: opts.scope,
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Inverted colors');
    });

  color
    .command('grayscale <file>')
    .description('Convert colors to grayscale')
    .option('--scope <cel|layer|all>', 'Adjustment scope', 'cel')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action((file: string, opts: { scope: 'cel' | 'layer' | 'all'; layer?: string; frame?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'color-grayscale',
        scope: opts.scope,
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Converted to grayscale');
    });

  color
    .command('replace <file> <from> <to>')
    .description('Replace one color with another')
    .option('--tolerance <0-255>', 'Color matching tolerance', '0')
    .option('--scope <cel|layer|all>', 'Scope', 'cel')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame index')
    .action((file: string, from: string, to: string, opts: Record<string, string | undefined>) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'color-replace',
        from,
        to,
        tolerance: Number(opts.tolerance ?? 0),
        scope: (opts.scope as 'cel' | 'layer' | 'all') ?? 'cel',
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Replaced ${res.details?.pixelsReplaced ?? 0} pixel(s) (${from} -> ${to})`);
    });

  // PALETTE
  const pal = program.command('palette').description('Manage project color palette');

  pal
    .command('presets')
    .description('List built-in palette presets')
    .action(() => {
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
    .action((file: string) => {
      const doc = loadDocumentFile(file);
      printOutput(
        isJson(),
        { palette: doc.palette },
        doc.palette.map((c, i) => `[${i}] ${c}`).join('\n'),
      );
    });

  pal
    .command('add <file> <color>')
    .description('Append color to palette')
    .action((file: string, hex: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'palette-add', color: hex });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Added ${String(res.details?.color)} at index ${String(res.details?.index)}`);
    });

  pal
    .command('set <file> <index> <color>')
    .description('Update palette color at index')
    .action((file: string, index: string, hex: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'palette-set', index: Number(index), color: hex });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set palette[${index}] = ${String(res.details?.color)}`);
    });

  pal
    .command('remove <file> <index>')
    .description('Remove palette entry at index')
    .action((file: string, index: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'palette-remove', index: Number(index) });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Removed palette[${index}]`);
    });

  pal
    .command('preset <file> <presetName>')
    .description('Load a built-in palette preset')
    .action((file: string, presetName: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'palette-load-preset', preset: presetName });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Loaded palette preset "${presetName}" (${doc.palette.length} colors)`);
    });

  pal
    .command('extract <file>')
    .description('Extract palette from colors currently used in the sprite')
    .option('--max <n>', 'Max colors', '64')
    .action((file: string, opts: { max: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'palette-extract', maxColors: Number(opts.max) });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Extracted ${doc.palette.length} colors into palette`);
    });

  // LAYER
  const layer = program.command('layer').description('Manage layers, opacity, visibility, and blend modes');

  layer
    .command('list <file>')
    .description('List all layers from bottom (0) to top')
    .action((file: string) => {
      const doc = loadDocumentFile(file);
      printOutput(
        isJson(),
        { activeLayerId: doc.activeLayerId, layers: doc.layers },
        doc.layers
          .map(
            (l, i) =>
              `${l.id === doc.activeLayerId ? '*' : ' '} [${i}] ${l.name} (${l.id}) vis=${l.visible} lock=${l.locked} opacity=${l.opacity} blend=${l.blendMode}`,
          )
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
    .action((file: string, opts: Record<string, string | undefined>) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'layer-add',
        name: opts.name,
        opacity: parseOptionalInt(opts.opacity),
        blendMode: (opts.blend as BlendMode) ?? 'normal',
        index: parseOptionalInt(opts.index),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Added layer "${(res.details?.layer as { name: string })?.name}"`);
    });

  layer
    .command('remove <file> [selector]')
    .description('Remove a layer (defaults to active layer)')
    .action((file: string, selector?: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-remove', layer: selector });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Removed layer ${String(res.details?.removedLayerId)}`);
    });

  layer
    .command('rename <file> <newName>')
    .description('Rename a layer')
    .option('--layer <selector>', 'Target layer')
    .action((file: string, newName: string, opts: { layer?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-rename', layer: opts.layer, name: newName });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Renamed layer to "${newName}"`);
    });

  layer
    .command('visibility <file> <state>')
    .description('Show/hide a layer (on|off)')
    .option('--layer <selector>', 'Target layer')
    .action((file: string, state: string, opts: { layer?: string }) => {
      const doc = loadDocumentFile(file);
      const visible = parseBoolFlag(state);
      const res = applyOperation(doc, { type: 'layer-visibility', layer: opts.layer, visible });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set layer visibility = ${visible}`);
    });

  layer
    .command('lock <file> <state>')
    .description('Lock/unlock a layer (on|off)')
    .option('--layer <selector>', 'Target layer')
    .action((file: string, state: string, opts: { layer?: string }) => {
      const doc = loadDocumentFile(file);
      const locked = parseBoolFlag(state);
      const res = applyOperation(doc, { type: 'layer-lock', layer: opts.layer, locked });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set layer lock = ${locked}`);
    });

  layer
    .command('opacity <file> <value>')
    .description('Set layer opacity (0..255)')
    .option('--layer <selector>', 'Target layer')
    .action((file: string, value: string, opts: { layer?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-opacity', layer: opts.layer, opacity: Number(value) });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set layer opacity = ${value}`);
    });

  layer
    .command('blend <file> <mode>')
    .description(`Set layer blend mode (${BLEND_MODES.join('|')})`)
    .option('--layer <selector>', 'Target layer')
    .action((file: string, mode: string, opts: { layer?: string }) => {
      if (!BLEND_MODES.includes(mode as BlendMode)) {
        throw new Error(`Invalid blend mode "${mode}". Allowed: ${BLEND_MODES.join(', ')}`);
      }
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-blend', layer: opts.layer, blendMode: mode as BlendMode });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set layer blendMode = ${mode}`);
    });

  layer
    .command('move <file> <toIndex>')
    .description('Move layer to stack index (0 = bottom)')
    .option('--layer <selector>', 'Target layer')
    .action((file: string, toIndex: string, opts: { layer?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-move', layer: opts.layer, toIndex: Number(toIndex) });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Moved layer to index ${toIndex}`);
    });

  layer
    .command('duplicate <file>')
    .description('Duplicate a layer and all of its cels')
    .option('--layer <selector>', 'Target layer')
    .option('--name <name>', 'Name for duplicated layer')
    .action((file: string, opts: { layer?: string; name?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-duplicate', layer: opts.layer, name: opts.name });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Duplicated layer`);
    });

  layer
    .command('merge-down <file>')
    .description('Merge layer into the layer immediately below it')
    .option('--layer <selector>', 'Target layer')
    .action((file: string, opts: { layer?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-merge-down', layer: opts.layer });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Merged layer down');
    });

  layer
    .command('flatten <file>')
    .description('Flatten all visible layers into one')
    .action((file: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-flatten' });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Flattened all layers');
    });

  layer
    .command('select <file> <selector>')
    .description('Set active layer (by id, name, or index)')
    .action((file: string, selector: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'layer-select', layer: selector });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Active layer = ${doc.activeLayerId}`);
    });

  // FRAME
  const frame = program.command('frame').description('Manage animation frames and timing');

  frame
    .command('list <file>')
    .description('List all frames and durations')
    .action((file: string) => {
      const doc = loadDocumentFile(file);
      printOutput(
        isJson(),
        { activeFrameIndex: doc.activeFrameIndex, frames: doc.frames },
        doc.frames
          .map((f, i) => `${i === doc.activeFrameIndex ? '*' : ' '} [${i}] ${f.id} duration=${f.durationMs}ms`)
          .join('\n'),
      );
    });

  frame
    .command('add <file>')
    .description('Add a new animation frame')
    .option('--duration <ms>', 'Frame duration in milliseconds')
    .option('--index <n>', 'Insert index')
    .option('--duplicate', 'Copy cels from previous frame')
    .action((file: string, opts: { duration?: string; index?: string; duplicate?: boolean }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'frame-add',
        durationMs: parseOptionalInt(opts.duration),
        index: parseOptionalInt(opts.index),
        duplicatePrevious: Boolean(opts.duplicate),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Added frame #${String(res.details?.frameIndex)}`);
    });

  frame
    .command('duplicate <file>')
    .description('Duplicate an existing frame')
    .option('--frame <n>', 'Source frame index')
    .action((file: string, opts: { frame?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'frame-duplicate', frame: parseOptionalInt(opts.frame) });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Duplicated frame -> #${String(res.details?.frameIndex)}`);
    });

  frame
    .command('remove <file>')
    .description('Remove a frame')
    .option('--frame <n>', 'Frame index to remove')
    .action((file: string, opts: { frame?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'frame-remove', frame: parseOptionalInt(opts.frame) });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Removed frame #${String(res.details?.removedFrameIndex)}`);
    });

  frame
    .command('duration <file> <ms>')
    .description('Set frame duration in milliseconds')
    .option('--frame <n>', 'Frame index')
    .action((file: string, ms: string, opts: { frame?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'frame-duration',
        frame: parseOptionalInt(opts.frame),
        durationMs: Number(ms),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Set frame duration = ${ms}ms`);
    });

  frame
    .command('move <file> <from> <to>')
    .description('Reorder a frame')
    .action((file: string, from: string, to: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'frame-move', frame: Number(from), toIndex: Number(to) });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Moved frame ${from} -> ${to}`);
    });

  frame
    .command('select <file> <index>')
    .description('Set active frame index')
    .action((file: string, index: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'frame-select', frame: Number(index) });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Active frame = ${doc.activeFrameIndex}`);
    });

  // CEL
  const cel = program.command('cel').description('Operate on layer x frame cels (copy, link, unlink, clear)');

  cel
    .command('clear <file>')
    .description('Remove cel content for a layer & frame')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame')
    .action((file: string, opts: { layer?: string; frame?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'cel-clear',
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Cleared cel');
    });

  cel
    .command('copy <file>')
    .description('Copy pixel data from one cel to another')
    .requiredOption('--from-frame <n>', 'Source frame index')
    .requiredOption('--to-frame <n>', 'Destination frame index')
    .option('--from-layer <selector>', 'Source layer')
    .option('--to-layer <selector>', 'Destination layer')
    .action((file: string, opts: Record<string, string | undefined>) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'cel-copy',
        fromLayer: opts.fromLayer,
        toLayer: opts.toLayer,
        fromFrame: Number(opts.fromFrame),
        toFrame: Number(opts.toFrame),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Copied cel frame ${opts.fromFrame} -> ${opts.toFrame}`);
    });

  cel
    .command('link <file>')
    .description('Link two cels so they share the same pixel buffer')
    .requiredOption('--from-frame <n>', 'Source frame index')
    .requiredOption('--to-frame <n>', 'Destination frame index')
    .option('--from-layer <selector>', 'Source layer')
    .option('--to-layer <selector>', 'Destination layer')
    .action((file: string, opts: Record<string, string | undefined>) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'cel-link',
        fromLayer: opts.fromLayer,
        toLayer: opts.toLayer,
        fromFrame: Number(opts.fromFrame),
        toFrame: Number(opts.toFrame),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Linked cel frame ${opts.fromFrame} <-> ${opts.toFrame}`);
    });

  cel
    .command('unlink <file>')
    .description('Unlink a shared cel into its own independent buffer')
    .option('--layer <selector>', 'Target layer')
    .option('--frame <n>', 'Target frame')
    .action((file: string, opts: { layer?: string; frame?: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'cel-unlink',
        layer: opts.layer,
        frame: parseOptionalInt(opts.frame),
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, 'Unlinked cel');
    });

  // TAG
  const tag = program.command('tag').description('Manage named animation tags');

  tag
    .command('list <file>')
    .description('List animation tags')
    .action((file: string) => {
      const doc = loadDocumentFile(file);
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
    .action((file: string, name: string, from: string, to: string, opts: { direction: TagDirection; color: string }) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, {
        type: 'tag-add',
        name,
        from: Number(from),
        to: Number(to),
        direction: opts.direction,
        color: opts.color,
      });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Added tag "${name}" [${from}..${to}]`);
    });

  tag
    .command('remove <file> <nameOrId>')
    .description('Remove an animation tag')
    .action((file: string, nameOrId: string) => {
      const doc = loadDocumentFile(file);
      const res = applyOperation(doc, { type: 'tag-remove', nameOrId });
      saveDocumentFile(file, doc);
      printOutput(isJson(), res, `Removed tag "${nameOrId}"`);
    });
}
