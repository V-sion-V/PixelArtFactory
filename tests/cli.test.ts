import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const CLI_BIN = path.resolve('dist/cli/index.js');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paf-cli-test-'));

function runCli(args: string[], input?: string): { stdout: string; json?: Record<string, unknown> } {
  const stdout = execFileSync(process.execPath, [CLI_BIN, ...args], {
    encoding: 'utf-8',
    input,
  });
  const isJson = args.includes('--json');
  return {
    stdout,
    json: isJson ? (JSON.parse(stdout) as Record<string, unknown>) : undefined,
  };
}

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('paf CLI Agent E2E Workflow', () => {
  it('allows an agent to create, draw, animate, inspect, adjust, and export a sprite', () => {
    const projectFile = path.join(tmpDir, 'slime.paf.json');
    const pngOut = path.join(tmpDir, 'slime_preview.png');
    const sheetOut = path.join(tmpDir, 'slime_sheet.png');
    const sheetMeta = path.join(tmpDir, 'slime_sheet.json');
    const gifOut = path.join(tmpDir, 'slime.gif');
    const importedFile = path.join(tmpDir, 'reimported.paf.json');

    // 1. Create project
    const created = runCli(['new', projectFile, '-W', '16', '-H', '16', '--palette', 'endesga32', '--json']);
    expect(created.json?.ok).toBe(true);
    expect(created.json?.width).toBe(16);

    // 2. Batch operations via stdin (agent fast path!)
    const ops = [
      { type: 'layer-rename', name: 'Body' },
      { type: 'ellipse', x: 3, y: 5, width: 10, height: 9, color: '#63c74d', filled: true },
      { type: 'ellipse', x: 5, y: 6, width: 4, height: 3, color: '#fee761', filled: true },
      { type: 'auto-outline', color: '#181425', mode: '4-way' },
      { type: 'layer-add', name: 'Face', blendMode: 'normal' },
      {
        type: 'set-pixels',
        pixels: [
          { x: 6, y: 9, color: '#181425' },
          { x: 10, y: 9, color: '#181425' },
          { x: 6, y: 8, color: '#ffffff' },
          { x: 10, y: 8, color: '#ffffff' },
        ],
      },
      { type: 'frame-duplicate' },
      { type: 'shift', dx: 0, dy: -1, layer: 'Body', frame: 1 },
      { type: 'shift', dx: 0, dy: -1, layer: 'Face', frame: 1 },
      { type: 'frame-duration', frame: 1, durationMs: 160 },
      { type: 'tag-add', name: 'idle', from: 0, to: 1, direction: 'forward' },
    ];
    const execRes = runCli(['exec', projectFile, '--stdin', '--json'], JSON.stringify(ops));
    expect(execRes.json?.ok).toBe(true);
    expect(execRes.json?.count).toBe(ops.length);

    // 3. Individual CLI subcommands (brush stroke, info, inspect)
    const strokeRes = runCli([
      'draw',
      'stroke',
      projectFile,
      '--points',
      '1,1;2,2',
      '--color',
      '#2ce8f5',
      '--shape',
      'diamond',
      '--size',
      '3',
      '--json',
    ]);
    expect(strokeRes.json?.ok).toBe(true);

    const infoRes = runCli(['info', projectFile, '--json']);
    const info = infoRes.json?.info as { layers: unknown[]; frames: unknown[]; tags: unknown[] };
    expect(info.layers.length).toBe(2);
    expect(info.frames.length).toBe(2);
    expect(info.tags.length).toBe(1);

    const inspectRes = runCli(['inspect', projectFile, '--frame', '0', '--json']);
    expect(inspectRes.json?.ok).toBe(true);
    expect(Number(inspectRes.json?.nonEmptyPixels)).toBeGreaterThan(40);

    // 4. Exports (PNG with grid, Spritesheet + metadata, Animated GIF)
    const expPng = runCli(['export', 'png', projectFile, '--out', pngOut, '--scale', '8', '--grid', '--json']);
    expect(expPng.json?.ok).toBe(true);
    expect(fs.existsSync(pngOut)).toBe(true);

    const expSheet = runCli([
      'export',
      'spritesheet',
      projectFile,
      '--out',
      sheetOut,
      '--meta',
      sheetMeta,
      '--layout',
      'horizontal',
      '--scale',
      '2',
      '--json',
    ]);
    expect(expSheet.json?.ok).toBe(true);
    expect(fs.existsSync(sheetOut)).toBe(true);
    expect(fs.existsSync(sheetMeta)).toBe(true);

    const expGif = runCli(['export', 'gif', projectFile, '--out', gifOut, '--scale', '4', '--tag', 'idle', '--json']);
    expect(expGif.json?.ok).toBe(true);
    expect(fs.existsSync(gifOut)).toBe(true);

    // 5. Re-import PNG into a new project
    const impRes = runCli(['import', 'png', importedFile, '--in', pngOut, '--create', '--json']);
    expect(impRes.json?.ok).toBe(true);
    expect(impRes.json?.canvasWidth).toBe(128);

    // 6. CLI parity for multi-select, block reorder, and non-destructive off-canvas shift
    runCli(['layer', 'add', projectFile, '--name', 'TopLayer', '--json']);
    const selL = runCli(['layer', 'select', projectFile, 'Body', 'TopLayer', '--mode', 'replace', '--json']);
    expect((selL.json?.details as { selectedLayerIds: string[] }).selectedLayerIds.length).toBe(2);

    const reordL = runCli(['layer', 'reorder', projectFile, '0', '--json']);
    expect((reordL.json?.details as { order: string[] }).order.slice(0, 2)).toEqual(['Body', 'TopLayer']);

    // Frame multi-select & reorder
    runCli(['frame', 'add', projectFile, '--duration', '220', '--json']);
    runCli(['frame', 'select', projectFile, '0', '2', '--mode', 'replace', '--json']);
    const reordF = runCli(['frame', 'reorder', projectFile, '0', '--json']);
    expect((reordF.json?.details as { selectedFrameIndices: number[] }).selectedFrameIndices).toEqual([0, 1]);

    // Move Body far outside 16x16 canvas -> cel info confirms off-canvas preservation -> move back!
    runCli(['transform', 'shift', projectFile, '25', '-20', '--layer', 'Body', '--frame', '0', '--json']);
    const celInfoOff = runCli(['cel', 'info', projectFile, '--layer', 'Body', '--frame', '0', '--json']);
    expect((celInfoOff.json?.cel as { extendsOutsideCanvas: boolean; x: number }).extendsOutsideCanvas).toBe(true);
    expect((celInfoOff.json?.cel as { x: number }).x).toBe(25);

    runCli(['transform', 'shift', projectFile, '-25', '20', '--layer', 'Body', '--frame', '0', '--json']);
    const inspBack = runCli(['inspect', projectFile, '--layer', 'Body', '--frame', '0', '--json']);
    expect(Number(inspBack.json?.nonEmptyPixels)).toBeGreaterThan(40);
  });
});
