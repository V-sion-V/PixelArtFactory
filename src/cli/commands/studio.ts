import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Command } from 'commander';
import type { Operation, SpritesheetLayout } from '../../core/index.js';
import {
  discoverLiveInstances,
  resolveLiveUrl,
  type LiveStatusResponse,
} from '../instance-registry.js';
import { startStandaloneStudioServer } from '../live-hub.js';
import { parseOptionalInt, printOutput, readStdinUtf8 } from '../fs-io.js';

function resolveWebDistDir(): string {
  const thisFile = fileURLToPath(import.meta.url);
  const thisDir = path.dirname(thisFile);
  const candidates = [
    path.resolve(thisDir, '../web'),        // dist/cli/index.js -> dist/web
    path.resolve(thisDir, '../../dist/web'), // src/cli/commands/studio.ts -> dist/web
    path.resolve(thisDir, '../../../dist/web'),
    path.resolve(process.cwd(), 'dist/web'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  throw new Error(
    `Cannot find built PixelArtFactory web studio (dist/web/index.html). Checked:\n${candidates.join('\n')}\nRun \`npm run build\` inside the PixelArtFactory repository first.`,
  );
}

function openBrowserUrl(url: string): void {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // non-fatal
  }
}

async function waitForServerReady(port: number, timeoutMs = 8000): Promise<LiveStatusResponse> {
  const url = `http://127.0.0.1:${port}/api/live/status`;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const json = (await res.json()) as LiveStatusResponse;
        if (json.ok && json.app === 'pixel-art-factory') {
          return json;
        }
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Timed out waiting for PixelArtFactory Studio on port ${port}`);
}

async function liveFetchJson<T = Record<string, unknown>>(
  url: string,
  subPath: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(`${url}${subPath}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const json = (await res.json()) as { ok?: boolean; error?: string } & T;
  if (!res.ok || json.ok === false) {
    throw new Error(json.error ?? `Live request ${subPath} failed with HTTP ${res.status}`);
  }
  return json;
}

export function registerStudioAndLiveCommands(program: Command, isJson: () => boolean): void {
  // STUDIO LIFECYCLE COMMANDS (can be run from ANY directory on the machine!)
  const studio = program
    .command('studio')
    .description('Start, discover, or stop a live PixelArtFactory GUI Studio from any workspace');

  studio
    .command('start')
    .description('Start the PixelArtFactory GUI Studio + Live Agent API server (works from any directory)')
    .option('-p, --port <port>', 'Localhost port (default 4173)', '4173')
    .option('-f, --file <path>', 'Optional .paf.json project file to open on startup')
    .option('--cwd <dir>', 'Workspace root exposed to the GUI Workspace panel (defaults to current directory)')
    .option('--open', 'Open the Studio URL in the system browser')
    .option('--detach', 'Start in the background and exit once Studio is ready (recommended for agents)')
    .action(
      async (opts: {
        port: string;
        file?: string;
        cwd?: string;
        open?: boolean;
        detach?: boolean;
      }) => {
        const port = Number(opts.port);
        const workspaceRoot = path.resolve(opts.cwd ?? process.cwd());
        const initialFile = opts.file ? path.resolve(workspaceRoot, opts.file) : null;

        if (opts.detach) {
          // Check if already running on that port
          if (port > 0) {
            try {
              const existingRes = await fetch(`http://127.0.0.1:${port}/api/live/status`);
              if (existingRes.ok) {
                const existing = (await existingRes.json()) as LiveStatusResponse;
                if (existing.ok && existing.app === 'pixel-art-factory') {
                  if (initialFile) {
                    await liveFetchJson(`http://127.0.0.1:${port}`, '/api/live/open', {
                      method: 'POST',
                      body: JSON.stringify({ path: initialFile }),
                    });
                  }
                  if (opts.open) openBrowserUrl(`http://127.0.0.1:${port}`);
                  printOutput(
                    isJson(),
                    { alreadyRunning: true, ...existing, url: `http://127.0.0.1:${port}` },
                    `PixelArtFactory Studio already running at http://127.0.0.1:${port}`,
                  );
                  return;
                }
              }
            } catch {
              // not running yet -> spawn detached
            }
          }

          const entryScript = process.argv[1];
          const childArgs = [
            entryScript,
            'studio',
            'start',
            '--port',
            String(port),
            '--cwd',
            workspaceRoot,
          ];
          if (initialFile) childArgs.push('--file', initialFile);

          const child = spawn(process.execPath, childArgs, {
            detached: true,
            stdio: 'ignore',
            windowsHide: true,
          });
          child.unref();

          const status = await waitForServerReady(port);
          if (opts.open) openBrowserUrl(status.url ?? `http://127.0.0.1:${port}`);
          printOutput(
            isJson(),
            { started: true, detached: true, ...status },
            `Started PixelArtFactory Studio (detached, pid=${status.pid}) at ${status.url}`,
          );
          return;
        }

        const webDistDir = resolveWebDistDir();
        const started = await startStandaloneStudioServer({
          port,
          webDistDir,
          workspaceRoot,
          initialFile,
        });

        if (opts.open) openBrowserUrl(started.url);
        printOutput(
          isJson(),
          started.hub.getStatus(),
          `PixelArtFactory Studio running at ${started.url} (workspace=${workspaceRoot}${
            initialFile ? `, file=${initialFile}` : ''
          })\nAgents can connect from ANY directory via \`paf live info\` or \`@live\`. Press Ctrl+C to stop.`,
        );
      },
    );

  studio
    .command('list')
    .alias('status')
    .description('Discover all running PixelArtFactory Studio instances (including Vite dev & standalone)')
    .action(async () => {
      const instances = await discoverLiveInstances();
      const lines =
        instances.length === 0
          ? 'No running PixelArtFactory Studio instances found. Start one with `paf studio start --detach`.'
          : instances
              .map(
                (i) =>
                  `● ${i.url} [${i.mode}] pid=${i.pid} rev=${i.revision} doc="${i.docSummary?.name}" (${i.docSummary?.width}x${i.docSummary?.height}, ${i.docSummary?.layerCount}L/${i.docSummary?.frameCount}F)${
                    i.openFile ? ` file=${i.openFile}` : ''
                  }`,
              )
              .join('\n');
      printOutput(isJson(), { count: instances.length, instances }, lines);
    });

  studio
    .command('stop')
    .description('Stop a running standalone PixelArtFactory Studio instance')
    .option('--url <url>', 'Studio URL (e.g. http://127.0.0.1:4173)')
    .option('-p, --port <port>', 'Studio port')
    .option('--all', 'Stop all running standalone Studio instances')
    .action(async (opts: { url?: string; port?: string; all?: boolean }) => {
      if (opts.all) {
        const instances = await discoverLiveInstances();
        const stopped: string[] = [];
        for (const inst of instances) {
          if (inst.url && inst.mode === 'studio') {
            try {
              await liveFetchJson(inst.url, '/api/live/shutdown', { method: 'POST', body: '{}' });
              stopped.push(inst.url);
            } catch {
              // ignore
            }
          }
        }
        printOutput(isJson(), { stopped }, `Stopped ${stopped.length} Studio instance(s)`);
        return;
      }
      const targetUrl = await resolveLiveUrl(
        opts.url ?? (opts.port ? `http://127.0.0.1:${opts.port}` : undefined),
      );
      await liveFetchJson(targetUrl, '/api/live/shutdown', { method: 'POST', body: '{}' });
      printOutput(isJson(), { stopped: targetUrl }, `Stopped Studio at ${targetUrl}`);
    });

  // LIVE SESSION REMOTE CONTROL COMMANDS (operate directly inside running GUI!)
  const live = program
    .command('live')
    .description('Connect to and operate directly inside a running PixelArtFactory GUI Studio in real time');

  live
    .command('status')
    .description('Check status of connected live Studio')
    .option('--url <url>', 'Studio URL (auto-discovers running Studio if omitted)')
    .action(async (opts: { url?: string }) => {
      const url = await resolveLiveUrl(opts.url);
      const status = await liveFetchJson<LiveStatusResponse>(url, '/api/live/status');
      printOutput(
        isJson(),
        status,
        `Connected to ${status.url} (rev=${status.revision}, doc="${status.docSummary?.name}" ${status.docSummary?.width}x${status.docSummary?.height}, openFile=${status.openFile ?? 'unsaved'})`,
      );
    });

  live
    .command('info')
    .description('Inspect full metadata of the document open in the running Studio')
    .option('--url <url>', 'Studio URL')
    .action(async (opts: { url?: string }) => {
      const url = await resolveLiveUrl(opts.url);
      const data = await liveFetchJson<{ revision: number; openFile: string | null; info: Record<string, unknown> }>(
        url,
        '/api/live/info',
      );
      printOutput(isJson(), data, JSON.stringify(data.info, null, 2));
    });

  live
    .command('inspect')
    .description('Inspect pixels currently displayed in the running Studio (ASCII/ANSI/JSON)')
    .option('--url <url>', 'Studio URL')
    .option('--frame <n>', 'Frame index')
    .option('--layer <selector>', 'Single layer selector')
    .option('--region <x,y,w,h>', 'Sub-region')
    .option('--format <ascii|ansi>', 'Display format', 'ascii')
    .action(async (opts: Record<string, string | undefined>) => {
      const url = await resolveLiveUrl(opts.url);
      const params = new URLSearchParams();
      if (opts.frame !== undefined) params.set('frame', opts.frame);
      if (opts.layer !== undefined) params.set('layer', opts.layer);
      if (opts.region !== undefined) params.set('region', opts.region);
      if (opts.format) params.set('format', opts.format);
      const data = await liveFetchJson<{ text: string }>(url, `/api/live/inspect?${params.toString()}`);
      printOutput(isJson(), data, data.text);
    });

  live
    .command('exec')
    .description('Execute a batch of JSON Operation objects LIVE inside the running Studio')
    .option('--url <url>', 'Studio URL')
    .option('--ops <path>', 'Path to JSON file containing Operation[]')
    .option('--inline <json>', 'Inline JSON array of Operation objects')
    .option('--stdin', 'Read JSON Operation[] from stdin')
    .option('--save', 'Also save to openFile on disk after executing')
    .action(
      async (opts: { url?: string; ops?: string; inline?: string; stdin?: boolean; save?: boolean }) => {
        const url = await resolveLiveUrl(opts.url);
        let raw = '';
        if (opts.ops) {
          raw = fs.readFileSync(path.resolve(opts.ops), 'utf-8');
        } else if (opts.inline) {
          raw = opts.inline;
        } else if (opts.stdin) {
          raw = await readStdinUtf8();
        } else {
          throw new Error('Provide one of --ops <file>, --inline <json>, or --stdin');
        }
        const parsed = JSON.parse(raw) as Operation[] | { operations: Operation[] };
        const operations = Array.isArray(parsed) ? parsed : parsed.operations;
        if (!Array.isArray(operations)) {
          throw new Error('Operations payload must be a JSON array or { operations: [...] }');
        }
        const res = await liveFetchJson<{ revision: number; count: number; results: unknown[] }>(
          url,
          '/api/live/exec',
          {
            method: 'POST',
            body: JSON.stringify({ operations, save: Boolean(opts.save) }),
          },
        );
        printOutput(
          isJson(),
          { url, ...res },
          `Executed ${res.count} live operation(s) on ${url} (rev=${res.revision})`,
        );
      },
    );

  live
    .command('new')
    .description('Create a new sprite directly inside the running Studio')
    .option('--url <url>', 'Studio URL')
    .option('-W, --width <px>', 'Canvas width', '32')
    .option('-H, --height <px>', 'Canvas height', '32')
    .option('--name <name>', 'Sprite name', 'sprite')
    .option('--palette <preset>', 'Palette preset', 'endesga32')
    .option('--duration <ms>', 'Default frame duration in ms', '120')
    .option('--file <path>', 'Optional target .paf.json path to bind for Save')
    .action(async (opts: Record<string, string | undefined>) => {
      const url = await resolveLiveUrl(opts.url);
      const res = await liveFetchJson(url, '/api/live/new', {
        method: 'POST',
        body: JSON.stringify({
          name: opts.name,
          width: Number(opts.width),
          height: Number(opts.height),
          palette: opts.palette,
          durationMs: Number(opts.duration),
          openFile: opts.file ? path.resolve(opts.file) : null,
        }),
      });
      printOutput(
        isJson(),
        { url, ...res },
        `Created new ${opts.width}x${opts.height} sprite "${opts.name}" in live Studio (${url})`,
      );
    });

  live
    .command('open <file>')
    .description('Open any .paf.json file (relative to current directory or absolute) inside the running Studio')
    .option('--url <url>', 'Studio URL')
    .action(async (file: string, opts: { url?: string }) => {
      const url = await resolveLiveUrl(opts.url);
      const absPath = path.resolve(file);
      const res = await liveFetchJson(url, '/api/live/open', {
        method: 'POST',
        body: JSON.stringify({ path: absPath }),
      });
      printOutput(isJson(), { url, ...res }, `Opened ${absPath} in live Studio (${url})`);
    });

  live
    .command('save [file]')
    .description('Save the running Studio document to disk (current openFile or specified path)')
    .option('--url <url>', 'Studio URL')
    .action(async (file: string | undefined, opts: { url?: string }) => {
      const url = await resolveLiveUrl(opts.url);
      const res = await liveFetchJson<{ path: string }>(url, '/api/live/save', {
        method: 'POST',
        body: JSON.stringify({ path: file ? path.resolve(file) : undefined }),
      });
      printOutput(isJson(), { url, ...res }, `Saved live Studio document -> ${res.path}`);
    });

  live
    .command('undo')
    .description('Undo the last live operation inside the running Studio')
    .option('--url <url>', 'Studio URL')
    .action(async (opts: { url?: string }) => {
      const url = await resolveLiveUrl(opts.url);
      const res = await liveFetchJson<{ undone: boolean; revision: number }>(url, '/api/live/undo', {
        method: 'POST',
        body: '{}',
      });
      printOutput(isJson(), { url, ...res }, res.undone ? `Undid on ${url}` : 'Nothing to undo');
    });

  live
    .command('redo')
    .description('Redo inside the running Studio')
    .option('--url <url>', 'Studio URL')
    .action(async (opts: { url?: string }) => {
      const url = await resolveLiveUrl(opts.url);
      const res = await liveFetchJson<{ redone: boolean; revision: number }>(url, '/api/live/redo', {
        method: 'POST',
        body: '{}',
      });
      printOutput(isJson(), { url, ...res }, res.redone ? `Redid on ${url}` : 'Nothing to redo');
    });

  const liveExp = live.command('export').description('Export directly from the running Studio to disk');

  liveExp
    .command('png')
    .description('Export current/specified frame from live Studio as PNG')
    .requiredOption('-o, --out <path>', 'Output PNG path (relative to current directory or absolute)')
    .option('--url <url>', 'Studio URL')
    .option('--frame <n>', 'Frame index')
    .option('--layer <selector>', 'Single layer')
    .option('--scale <n>', 'Integer scale factor', '1')
    .option('--grid', 'Overlay pixel grid')
    .option('--grid-color <hex>', 'Grid color', '#80808088')
    .option('--bg <hex>', 'Background color')
    .action(async (opts: Record<string, string | boolean | undefined>) => {
      const url = await resolveLiveUrl(opts.url as string | undefined);
      const res = await liveFetchJson<{ out: string; width: number; height: number; bytes: number }>(
        url,
        '/api/live/export',
        {
          method: 'POST',
          body: JSON.stringify({
            format: 'png',
            out: path.resolve(String(opts.out)),
            frame: parseOptionalInt(opts.frame as string | undefined),
            layer: opts.layer,
            scale: Number(opts.scale ?? 1),
            grid: Boolean(opts.grid),
            gridColor: opts.gridColor,
            background: opts.bg,
          }),
        },
      );
      printOutput(
        isJson(),
        { url, ...res },
        `Exported live PNG -> ${res.out} (${res.width}x${res.height}, ${res.bytes} bytes)`,
      );
    });

  liveExp
    .command('spritesheet')
    .description('Export spritesheet PNG + optional JSON metadata from live Studio')
    .requiredOption('-o, --out <path>', 'Output spritesheet PNG path')
    .option('--meta <path>', 'Optional JSON metadata path')
    .option('--url <url>', 'Studio URL')
    .option('--layout <horizontal|vertical|grid>', 'Layout', 'horizontal')
    .option('--columns <n>', 'Columns for grid layout')
    .option('--padding <px>', 'Padding', '0')
    .option('--scale <n>', 'Scale factor', '1')
    .option('--bg <hex>', 'Background color')
    .action(async (opts: Record<string, string | undefined>) => {
      const url = await resolveLiveUrl(opts.url);
      const res = await liveFetchJson<{ out: string; width: number; height: number; frames: number }>(
        url,
        '/api/live/export',
        {
          method: 'POST',
          body: JSON.stringify({
            format: 'spritesheet',
            out: path.resolve(String(opts.out)),
            meta: opts.meta ? path.resolve(opts.meta) : undefined,
            layout: (opts.layout as SpritesheetLayout) ?? 'horizontal',
            columns: parseOptionalInt(opts.columns),
            padding: parseOptionalInt(opts.padding),
            scale: parseOptionalInt(opts.scale),
            background: opts.bg,
          }),
        },
      );
      printOutput(
        isJson(),
        { url, ...res },
        `Exported live spritesheet -> ${res.out} (${res.width}x${res.height}, ${res.frames} frames)`,
      );
    });

  liveExp
    .command('gif')
    .description('Export animated GIF from live Studio')
    .requiredOption('-o, --out <path>', 'Output GIF path')
    .option('--url <url>', 'Studio URL')
    .option('--scale <n>', 'Scale factor', '1')
    .option('--repeat <n>', '0=forever, -1=once', '0')
    .option('--bg <hex>', 'Background color')
    .option('--tag <name>', 'Animation tag')
    .action(async (opts: Record<string, string | undefined>) => {
      const url = await resolveLiveUrl(opts.url);
      const res = await liveFetchJson<{ out: string; width: number; height: number; bytes: number }>(
        url,
        '/api/live/export',
        {
          method: 'POST',
          body: JSON.stringify({
            format: 'gif',
            out: path.resolve(String(opts.out)),
            scale: Number(opts.scale ?? 1),
            repeat: Number(opts.repeat ?? 0),
            background: opts.bg,
            tag: opts.tag,
          }),
        },
      );
      printOutput(
        isJson(),
        { url, ...res },
        `Exported live GIF -> ${res.out} (${res.width}x${res.height}, ${res.bytes} bytes)`,
      );
    });

  const liveImp = live.command('import').description('Import external images into the running Studio');

  liveImp
    .command('png')
    .description('Import a PNG from disk into the active/specified cel of the running Studio')
    .requiredOption('-i, --in <path>', 'Input PNG path')
    .option('--url <url>', 'Studio URL')
    .option('--layer <selector>', 'Destination layer')
    .option('--frame <n>', 'Destination frame')
    .option('--x <px>', 'Horizontal paste offset', '0')
    .option('--y <px>', 'Vertical paste offset', '0')
    .option('--resize-canvas', 'Resize Studio canvas to PNG dimensions')
    .action(async (opts: Record<string, string | boolean | undefined>) => {
      const url = await resolveLiveUrl(opts.url as string | undefined);
      const res = await liveFetchJson<{ importedWidth: number; importedHeight: number }>(
        url,
        '/api/live/import',
        {
          method: 'POST',
          body: JSON.stringify({
            inPath: path.resolve(String(opts.in)),
            layer: opts.layer,
            frame: parseOptionalInt(opts.frame as string | undefined),
            resizeCanvas: Boolean(opts.resizeCanvas),
            x: parseOptionalInt(opts.x as string | undefined),
            y: parseOptionalInt(opts.y as string | undefined),
          }),
        },
      );
      printOutput(
        isJson(),
        { url, ...res },
        `Imported PNG (${res.importedWidth}x${res.importedHeight}) into live Studio (${url})`,
      );
    });
}
