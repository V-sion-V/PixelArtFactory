import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import {
  createDocument,
  decodePngToRgba,
  deserializeDocument,
  DocumentManager,
  exportAnimatedGif,
  exportFramePng,
  exportSpritesheet,
  importPngIntoDocument,
  inspectDocumentInfo,
  inspectFrameCanvas,
  serializeDocument,
  type Operation,
  type PixelDocument,
  type Rect,
  type SpritesheetLayout,
} from '../core/index.js';
import {
  registerStudioInstance,
  unregisterStudioInstance,
  updateStudioInstanceOpenFile,
} from './instance-registry.js';

export interface LiveHubOptions {
  mode: 'studio' | 'vite-dev';
  workspaceRoot: string;
  initialFile?: string | null;
  onShutdownRequest?: () => void;
}

interface SseClient {
  id: string;
  res: ServerResponse;
}

function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8').trim();
        resolve((text ? JSON.parse(text) : {}) as T);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.end(JSON.stringify(payload));
}

export class LiveStudioHub {
  public readonly id: string;
  public readonly mode: 'studio' | 'vite-dev';
  public readonly workspaceRoot: string;
  public port = 0;
  public url = '';
  public openFile: string | null = null;
  public revision = 0;
  public readonly manager: DocumentManager;
  private readonly clients = new Set<SseClient>();
  private readonly onShutdownRequest?: () => void;
  private keepAliveTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: LiveHubOptions) {
    this.id = `paf_${process.pid}_${Date.now().toString(36)}`;
    this.mode = options.mode;
    this.workspaceRoot = path.resolve(options.workspaceRoot);
    this.onShutdownRequest = options.onShutdownRequest;

    let initialDoc: PixelDocument = createDocument({
      name: 'sprite',
      width: 32,
      height: 32,
      palette: 'endesga32',
    });

    if (options.initialFile) {
      const abs = path.resolve(this.workspaceRoot, options.initialFile);
      if (fs.existsSync(abs)) {
        initialDoc = deserializeDocument(fs.readFileSync(abs, 'utf-8'));
        this.openFile = abs;
        this.revision = 1;
      } else {
        this.openFile = abs;
      }
    }

    this.manager = new DocumentManager(initialDoc);
    this.keepAliveTimer = setInterval(() => {
      for (const client of this.clients) {
        try {
          client.res.write(': ping\n\n');
        } catch {
          this.clients.delete(client);
        }
      }
    }, 15000);
    if (typeof this.keepAliveTimer.unref === 'function') {
      this.keepAliveTimer.unref();
    }
  }

  public attachListeningPort(port: number): void {
    this.port = port;
    this.url = `http://127.0.0.1:${port}`;
    registerStudioInstance({
      id: this.id,
      pid: process.pid,
      port,
      url: this.url,
      mode: this.mode,
      workspaceRoot: this.workspaceRoot,
      openFile: this.openFile,
      startedAt: new Date().toISOString(),
    });
  }

  public dispose(): void {
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
    for (const client of this.clients) {
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
    this.clients.clear();
    unregisterStudioInstance(this.id);
  }

  public broadcastUpdate(sourceClientId: string, reason: string): void {
    const payload = JSON.stringify({
      type: 'doc-updated',
      revision: this.revision,
      openFile: this.openFile,
      sourceClientId,
      reason,
    });
    for (const client of this.clients) {
      try {
        client.res.write(`event: doc-updated\ndata: ${payload}\n\n`);
      } catch {
        this.clients.delete(client);
      }
    }
  }

  public getStatus() {
    const doc = this.manager.doc;
    const activeLayer = doc.layers.find((l) => l.id === doc.activeLayerId);
    return {
      ok: true,
      app: 'pixel-art-factory',
      id: this.id,
      pid: process.pid,
      port: this.port,
      url: this.url,
      mode: this.mode,
      workspaceRoot: this.workspaceRoot,
      openFile: this.openFile,
      revision: this.revision,
      clientsCount: this.clients.size,
      canUndo: this.manager.canUndo(),
      canRedo: this.manager.canRedo(),
      docSummary: {
        name: doc.name,
        width: doc.width,
        height: doc.height,
        layerCount: doc.layers.length,
        frameCount: doc.frames.length,
        activeLayerName: activeLayer?.name ?? '',
        activeFrameIndex: doc.activeFrameIndex,
      },
    };
  }

  /**
   * Handles requests under `/api/live/*`. Returns true if handled.
   */
  public async handleLiveRequest(
    req: IncomingMessage,
    res: ServerResponse,
    subPath: string,
    searchParams: URLSearchParams,
  ): Promise<boolean> {
    if (req.method === 'OPTIONS') {
      sendJson(res, 204, {});
      return true;
    }

    try {
      if (req.method === 'GET' && subPath === '/status') {
        sendJson(res, 200, this.getStatus());
        return true;
      }

      if (req.method === 'GET' && subPath === '/events') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('Access-Control-Allow-Origin', '*');
        if (typeof res.flushHeaders === 'function') res.flushHeaders();

        const client: SseClient = {
          id: `sse_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          res,
        };
        this.clients.add(client);

        res.write(
          `event: connected\ndata: ${JSON.stringify({
            clientId: client.id,
            revision: this.revision,
            openFile: this.openFile,
            port: this.port,
            url: this.url,
          })}\n\n`,
        );

        req.on('close', () => {
          this.clients.delete(client);
        });
        return true;
      }

      if (req.method === 'GET' && subPath === '/doc') {
        sendJson(res, 200, {
          ok: true,
          revision: this.revision,
          openFile: this.openFile,
          canUndo: this.manager.canUndo(),
          canRedo: this.manager.canRedo(),
          content: serializeDocument(this.manager.doc, false),
        });
        return true;
      }

      if (req.method === 'PUT' && subPath === '/doc') {
        const body = await readJsonBody<{
          content: string;
          openFile?: string | null;
          sourceClientId?: string;
          reason?: string;
          recordUndo?: boolean;
        }>(req);
        if (typeof body.content !== 'string') {
          sendJson(res, 400, { ok: false, error: 'Missing content string' });
          return true;
        }
        const nextDoc = deserializeDocument(body.content);
        if (body.recordUndo) {
          this.manager.pushSnapshot();
          this.manager.doc = nextDoc;
        } else {
          this.manager.doc = nextDoc;
        }
        if (body.openFile !== undefined) {
          this.openFile = body.openFile;
          updateStudioInstanceOpenFile(this.id, this.openFile);
        }
        this.revision += 1;
        this.broadcastUpdate(body.sourceClientId ?? 'external', body.reason ?? 'sync');
        sendJson(res, 200, { ok: true, revision: this.revision, openFile: this.openFile });
        return true;
      }

      if (req.method === 'POST' && subPath === '/exec') {
        const body = await readJsonBody<{
          operations: Operation[];
          sourceClientId?: string;
          save?: boolean;
        }>(req);
        if (!Array.isArray(body.operations)) {
          sendJson(res, 400, { ok: false, error: 'Expected { operations: Operation[] }' });
          return true;
        }
        const results = this.manager.executeBatch(body.operations, true);
        this.revision += 1;
        if (body.save && this.openFile) {
          fs.mkdirSync(path.dirname(this.openFile), { recursive: true });
          fs.writeFileSync(this.openFile, serializeDocument(this.manager.doc, true), 'utf-8');
        }
        this.broadcastUpdate(body.sourceClientId ?? 'agent', `exec:${results.length}`);
        sendJson(res, 200, {
          ok: true,
          revision: this.revision,
          count: results.length,
          results,
          openFile: this.openFile,
        });
        return true;
      }

      if (req.method === 'POST' && subPath === '/new') {
        const body = await readJsonBody<{
          name?: string;
          width?: number;
          height?: number;
          palette?: string;
          durationMs?: number;
          openFile?: string | null;
        }>(req);
        const created = createDocument({
          name: body.name ?? 'sprite',
          width: body.width ?? 32,
          height: body.height ?? 32,
          palette: body.palette ?? 'endesga32',
          frameDurationMs: body.durationMs ?? 120,
        });
        this.manager.loadDocument(created);
        this.openFile = body.openFile ? path.resolve(body.openFile) : null;
        updateStudioInstanceOpenFile(this.id, this.openFile);
        this.revision += 1;
        this.broadcastUpdate('agent', 'new-document');
        sendJson(res, 200, {
          ok: true,
          revision: this.revision,
          openFile: this.openFile,
          info: inspectDocumentInfo(created),
        });
        return true;
      }

      if (req.method === 'POST' && subPath === '/open') {
        const body = await readJsonBody<{ path: string }>(req);
        if (!body.path) {
          sendJson(res, 400, { ok: false, error: 'Missing path' });
          return true;
        }
        const abs = path.resolve(this.workspaceRoot, body.path);
        if (!fs.existsSync(abs)) {
          sendJson(res, 404, { ok: false, error: `File not found: ${abs}` });
          return true;
        }
        const loaded = deserializeDocument(fs.readFileSync(abs, 'utf-8'));
        this.manager.loadDocument(loaded);
        this.openFile = abs;
        updateStudioInstanceOpenFile(this.id, this.openFile);
        this.revision += 1;
        this.broadcastUpdate('agent', `open:${path.basename(abs)}`);
        sendJson(res, 200, {
          ok: true,
          revision: this.revision,
          openFile: abs,
          info: inspectDocumentInfo(loaded),
        });
        return true;
      }

      if (req.method === 'POST' && subPath === '/save') {
        const body = await readJsonBody<{ path?: string }>(req);
        const target = body.path ? path.resolve(this.workspaceRoot, body.path) : this.openFile;
        if (!target) {
          sendJson(res, 400, {
            ok: false,
            error: 'No openFile set; provide { path: "path/to/sprite.paf.json" }',
          });
          return true;
        }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, serializeDocument(this.manager.doc, true), 'utf-8');
        this.openFile = target;
        updateStudioInstanceOpenFile(this.id, this.openFile);
        this.broadcastUpdate('agent', `save:${path.basename(target)}`);
        sendJson(res, 200, { ok: true, path: target, revision: this.revision });
        return true;
      }

      if (req.method === 'POST' && subPath === '/undo') {
        const did = this.manager.undo();
        if (did) {
          this.revision += 1;
          this.broadcastUpdate('agent', 'undo');
        }
        sendJson(res, 200, { ok: true, undone: did, revision: this.revision });
        return true;
      }

      if (req.method === 'POST' && subPath === '/redo') {
        const did = this.manager.redo();
        if (did) {
          this.revision += 1;
          this.broadcastUpdate('agent', 'redo');
        }
        sendJson(res, 200, { ok: true, redone: did, revision: this.revision });
        return true;
      }

      if (req.method === 'GET' && subPath === '/info') {
        sendJson(res, 200, {
          ok: true,
          revision: this.revision,
          openFile: this.openFile,
          info: inspectDocumentInfo(this.manager.doc),
        });
        return true;
      }

      if (req.method === 'GET' && subPath === '/inspect') {
        const frameParam = searchParams.get('frame');
        const layerParam = searchParams.get('layer') ?? undefined;
        const regionParam = searchParams.get('region');
        const format = searchParams.get('format') === 'ansi' ? 'ansi' : 'ascii';
        let region: Rect | undefined;
        if (regionParam) {
          const parts = regionParam.split(',').map(Number);
          if (parts.length === 4 && parts.every((n) => !Number.isNaN(n))) {
            region = { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
          }
        }
        const inspected = inspectFrameCanvas(this.manager.doc, {
          frame: frameParam !== null ? Number(frameParam) : undefined,
          layer: layerParam,
          region,
          format,
        });
        sendJson(res, 200, { ok: true, revision: this.revision, ...inspected });
        return true;
      }

      if (req.method === 'POST' && subPath === '/export') {
        const body = await readJsonBody<{
          format: 'png' | 'spritesheet' | 'gif';
          out: string;
          meta?: string;
          frame?: number;
          layer?: string;
          scale?: number;
          grid?: boolean;
          gridColor?: string;
          background?: string;
          layout?: SpritesheetLayout;
          columns?: number;
          padding?: number;
          repeat?: number;
          tag?: string;
        }>(req);

        if (!body.out) {
          sendJson(res, 400, { ok: false, error: 'Missing out path' });
          return true;
        }
        const doc = this.manager.doc;
        const outAbs = path.resolve(this.workspaceRoot, body.out);
        fs.mkdirSync(path.dirname(outAbs), { recursive: true });
        const scale = body.scale ?? 1;

        if (body.format === 'png') {
          const frame = body.frame ?? doc.activeFrameIndex;
          const bytes = exportFramePng(doc, frame, {
            scale,
            grid: body.grid,
            gridColor: body.gridColor,
            background: body.background,
            onlyLayer: body.layer,
          });
          fs.writeFileSync(outAbs, bytes);
          sendJson(res, 200, {
            ok: true,
            out: outAbs,
            bytes: bytes.length,
            width: doc.width * scale,
            height: doc.height * scale,
            frame,
          });
          return true;
        }

        if (body.format === 'spritesheet') {
          const sheet = exportSpritesheet(doc, {
            layout: body.layout ?? 'horizontal',
            columns: body.columns,
            padding: body.padding,
            scale,
            background: body.background,
          });
          fs.writeFileSync(outAbs, sheet.png);
          let metaAbs: string | undefined;
          if (body.meta) {
            metaAbs = path.resolve(this.workspaceRoot, body.meta);
            fs.mkdirSync(path.dirname(metaAbs), { recursive: true });
            fs.writeFileSync(metaAbs, JSON.stringify(sheet.metadata, null, 2), 'utf-8');
          }
          sendJson(res, 200, {
            ok: true,
            out: outAbs,
            meta: metaAbs,
            width: sheet.width,
            height: sheet.height,
            frames: doc.frames.length,
            bytes: sheet.png.length,
          });
          return true;
        }

        if (body.format === 'gif') {
          const bytes = exportAnimatedGif(doc, {
            scale,
            repeat: body.repeat ?? 0,
            background: body.background,
            tag: body.tag,
          });
          fs.writeFileSync(outAbs, bytes);
          sendJson(res, 200, {
            ok: true,
            out: outAbs,
            bytes: bytes.length,
            width: doc.width * scale,
            height: doc.height * scale,
            frames: doc.frames.length,
          });
          return true;
        }

        sendJson(res, 400, { ok: false, error: `Unknown export format: ${String(body.format)}` });
        return true;
      }

      if (req.method === 'POST' && subPath === '/import') {
        const body = await readJsonBody<{
          inPath: string;
          layer?: string;
          frame?: number;
          resizeCanvas?: boolean;
          x?: number;
          y?: number;
        }>(req);
        const absIn = path.resolve(this.workspaceRoot, body.inPath);
        if (!fs.existsSync(absIn)) {
          sendJson(res, 404, { ok: false, error: `PNG not found: ${absIn}` });
          return true;
        }
        const pngBytes = new Uint8Array(fs.readFileSync(absIn));
        this.manager.pushSnapshot();
        const resImport = importPngIntoDocument(this.manager.doc, pngBytes, {
          layer: body.layer,
          frame: body.frame,
          resizeCanvas: body.resizeCanvas,
          offsetX: body.x,
          offsetY: body.y,
        });
        this.revision += 1;
        this.broadcastUpdate('agent', `import:${path.basename(absIn)}`);
        sendJson(res, 200, {
          ok: true,
          revision: this.revision,
          importedWidth: resImport.width,
          importedHeight: resImport.height,
          canvasWidth: this.manager.doc.width,
          canvasHeight: this.manager.doc.height,
        });
        return true;
      }

      if (req.method === 'POST' && subPath === '/shutdown') {
        sendJson(res, 200, { ok: true, shuttingDown: true, id: this.id });
        if (this.onShutdownRequest) {
          setTimeout(() => this.onShutdownRequest?.(), 50);
        }
        return true;
      }

      return false;
    } catch (err) {
      sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
      return true;
    }
  }
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function listPafFiles(dir: string, rootDir: string, acc: string[] = [], depth = 0): string[] {
  if (depth > 4) return acc;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      listPafFiles(full, rootDir, acc, depth + 1);
    } else if (entry.name.endsWith('.paf.json') || entry.name.endsWith('.paf')) {
      acc.push(path.relative(rootDir, full).replace(/\\/g, '/'));
    }
  }
  return acc;
}

export interface StandaloneStudioOptions {
  port: number;
  webDistDir: string;
  workspaceRoot: string;
  initialFile?: string | null;
}

/**
 * Starts a standalone HTTP server serving the built PixelArtFactory web GUI + Live Session API + Workspace API.
 */
export async function startStandaloneStudioServer(
  options: StandaloneStudioOptions,
): Promise<{ server: http.Server; hub: LiveStudioHub; port: number; url: string }> {
  const rootDir = path.resolve(options.workspaceRoot);
  const webDir = path.resolve(options.webDistDir);

  if (!fs.existsSync(path.join(webDir, 'index.html'))) {
    throw new Error(
      `Built web studio not found at ${webDir}. Run \`npm run build\` inside the PixelArtFactory repo first.`,
    );
  }

  let serverRef: http.Server | null = null;
  const hub = new LiveStudioHub({
    mode: 'studio',
    workspaceRoot: rootDir,
    initialFile: options.initialFile,
    onShutdownRequest: () => {
      hub.dispose();
      serverRef?.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 500).unref();
    },
  });

  function safeResolveWorkspace(relPath: string): string | null {
    const cleaned = relPath.replace(/^[/\\]+/, '');
    const resolved = path.resolve(rootDir, cleaned);
    const rel = path.relative(rootDir, resolved);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
    return resolved;
  }

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = urlObj.pathname;

    // 1. Live Session API
    if (pathname.startsWith('/api/live')) {
      const subPath = pathname.slice('/api/live'.length) || '/';
      const handled = await hub.handleLiveRequest(req, res, subPath, urlObj.searchParams);
      if (handled) return;
      sendJson(res, 404, { ok: false, error: `Unknown live endpoint: ${pathname}` });
      return;
    }

    // 2. Workspace Files API (scoped to workspaceRoot)
    if (pathname.startsWith('/api/workspace')) {
      const sub = pathname.slice('/api/workspace'.length);
      if (req.method === 'GET' && sub === '/files') {
        const files = listPafFiles(rootDir, rootDir).sort();
        sendJson(res, 200, { ok: true, files, workspaceRoot: rootDir });
        return;
      }
      if (req.method === 'GET' && sub === '/file') {
        const fp = urlObj.searchParams.get('path');
        const resolved = fp ? safeResolveWorkspace(fp) : null;
        if (!resolved || !fs.existsSync(resolved)) {
          sendJson(res, 404, { ok: false, error: 'File not found' });
          return;
        }
        const stat = fs.statSync(resolved);
        sendJson(res, 200, {
          ok: true,
          path: fp,
          mtimeMs: stat.mtimeMs,
          content: fs.readFileSync(resolved, 'utf-8'),
        });
        return;
      }
      if (req.method === 'POST' && sub === '/file') {
        const fp = urlObj.searchParams.get('path');
        const resolved = fp ? safeResolveWorkspace(fp) : null;
        if (!resolved) {
          sendJson(res, 403, { ok: false, error: 'Path outside workspace' });
          return;
        }
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf-8');
          fs.mkdirSync(path.dirname(resolved), { recursive: true });
          fs.writeFileSync(resolved, body, 'utf-8');
          const stat = fs.statSync(resolved);
          sendJson(res, 200, { ok: true, path: fp, mtimeMs: stat.mtimeMs });
        });
        return;
      }
      sendJson(res, 404, { ok: false, error: 'Unknown workspace route' });
      return;
    }

    // 3. Static web studio files (dist/web)
    let fileRel = pathname === '/' ? '/index.html' : pathname;
    fileRel = decodeURIComponent(fileRel).replace(/^\/+/, '');
    let targetFile = path.resolve(webDir, fileRel);
    if (!targetFile.startsWith(webDir) || !fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      targetFile = path.join(webDir, 'index.html');
    }
    const ext = path.extname(targetFile).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
    fs.createReadStream(targetFile).pipe(res);
  });

  serverRef = server;

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : options.port;
  hub.attachListeningPort(actualPort);

  const cleanup = () => {
    hub.dispose();
  };
  process.once('SIGINT', () => {
    cleanup();
    process.exit(0);
  });
  process.once('SIGTERM', () => {
    cleanup();
    process.exit(0);
  });
  process.once('exit', cleanup);

  return { server, hub, port: actualPort, url: hub.url };
}

export { decodePngToRgba };
