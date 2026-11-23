import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const CLI_BIN = path.resolve('dist/cli/index.js');
const externalWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), 'paf-external-game-'));
const TEST_PORT = 4397;
const TEST_URL = `http://127.0.0.1:${TEST_PORT}`;

function runFromExternal(args: string[], input?: string): Record<string, unknown> {
  const stdout = execFileSync(process.execPath, [CLI_BIN, ...args], {
    cwd: externalWorkspace, // Completely OUTSIDE PixelArtFactory repo!
    encoding: 'utf-8',
    input,
  });
  return JSON.parse(stdout) as Record<string, unknown>;
}

afterAll(() => {
  try {
    runFromExternal(['studio', 'stop', '--port', String(TEST_PORT), '--json']);
  } catch {
    // already stopped
  }
  fs.rmSync(externalWorkspace, { recursive: true, force: true });
});

describe('Cross-Workspace Live Studio & Agent Remote Control', () => {
  it('starts Studio from an external workspace, operates live via paf live & @live, saves/exports into external cwd, and stops cleanly', () => {
    // 1. Start detached Studio from an external workspace directory
    const started = runFromExternal([
      'studio',
      'start',
      '--port',
      String(TEST_PORT),
      '--detach',
      '--json',
    ]);
    expect(started.ok).toBe(true);
    expect(started.url).toBe(TEST_URL);

    // 2. Discover running Studio via registry / probe
    const listed = runFromExternal(['studio', 'list', '--json']);
    const instances = listed.instances as Array<{ url: string; mode: string }>;
    expect(instances.some((i) => i.url === TEST_URL && i.mode === 'studio')).toBe(true);

    // 3. Create new sprite & batch-draw live inside Studio
    const created = runFromExternal([
      'live',
      'new',
      '--url',
      TEST_URL,
      '-W',
      '16',
      '-H',
      '16',
      '--name',
      'potion',
      '--palette',
      'endesga32',
      '--json',
    ]);
    expect(created.ok).toBe(true);

    const ops = [
      { type: 'ellipse', x: 4, y: 6, width: 8, height: 8, color: '#e43b44', filled: true },
      { type: 'auto-outline', color: '#181425', mode: '4-way' },
    ];
    const execRes = runFromExternal(
      ['live', 'exec', '--url', TEST_URL, '--stdin', '--json'],
      JSON.stringify(ops),
    );
    expect(execRes.ok).toBe(true);
    expect(execRes.count).toBe(2);

    // 4. Universal `@live:<port>` target works with regular paf subcommands!
    const drawRes = runFromExternal([
      'draw',
      'pixel',
      `@live:${TEST_PORT}`,
      '0',
      '0',
      '#2ce8f5',
      '--json',
    ]);
    expect(drawRes.ok).toBe(true);

    const addLayerRes = runFromExternal([
      'layer',
      'add',
      `@live:${TEST_PORT}`,
      '--name',
      'Sparkle',
      '--json',
    ]);
    expect(addLayerRes.ok).toBe(true);

    // 5. Inspect live pixels & verify undo/redo
    const insp = runFromExternal(['live', 'inspect', '--url', TEST_URL, '--json']);
    expect(Number(insp.nonEmptyPixels)).toBeGreaterThan(40);
    const legend = insp.legend as Array<{ color: string }>;
    expect(legend.some((l) => l.color === '#2ce8f5')).toBe(true);

    const undoRes = runFromExternal(['live', 'undo', '--url', TEST_URL, '--json']);
    expect(undoRes.undone).toBe(true);
    const redoRes = runFromExternal(['live', 'redo', '--url', TEST_URL, '--json']);
    expect(redoRes.redone).toBe(true);

    // 6. Save .paf.json and export PNG directly into externalWorkspace (relative paths!)
    const saveRes = runFromExternal(['live', 'save', './assets/potion.paf.json', '--url', TEST_URL, '--json']);
    expect(saveRes.ok).toBe(true);
    expect(fs.existsSync(path.join(externalWorkspace, 'assets', 'potion.paf.json'))).toBe(true);

    const expRes = runFromExternal([
      'live',
      'export',
      'png',
      '--out',
      './assets/potion.png',
      '--scale',
      '4',
      '--url',
      TEST_URL,
      '--json',
    ]);
    expect(expRes.ok).toBe(true);
    expect(fs.existsSync(path.join(externalWorkspace, 'assets', 'potion.png'))).toBe(true);

    // 7. Stop Studio cleanly
    const stopRes = runFromExternal(['studio', 'stop', '--port', String(TEST_PORT), '--json']);
    expect(stopRes.ok).toBe(true);
  });
});
