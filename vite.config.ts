import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { LiveStudioHub } from './src/cli/live-hub.js';

function workspaceBridgePlugin(): Plugin {
  const rootDir = process.cwd();

  function safeResolve(relPath: string): string | null {
    const cleaned = relPath.replace(/^[/\\]+/, '');
    const resolved = path.resolve(rootDir, cleaned);
    const rel = path.relative(rootDir, resolved);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
    return resolved;
  }

  function listPafFiles(dir: string, acc: string[] = [], depth = 0): string[] {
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
        listPafFiles(full, acc, depth + 1);
      } else if (entry.name.endsWith('.paf.json') || entry.name.endsWith('.paf')) {
        acc.push(path.relative(rootDir, full).replace(/\\/g, '/'));
      }
    }
    return acc;
  }

  return {
    name: 'paf-workspace-and-live-bridge',
    configureServer(server) {
      const hub = new LiveStudioHub({
        mode: 'vite-dev',
        workspaceRoot: rootDir,
      });

      server.httpServer?.once('listening', () => {
        const addr = server.httpServer?.address();
        if (addr && typeof addr === 'object') {
          hub.attachListeningPort(addr.port);
        }
      });

      server.httpServer?.once('close', () => {
        hub.dispose();
      });

      // Live Agent <-> GUI Session Hub (/api/live/*)
      server.middlewares.use('/api/live', (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        void hub
          .handleLiveRequest(req, res, url.pathname || '/', url.searchParams)
          .then((handled) => {
            if (!handled) next();
          })
          .catch((err) => {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          });
      });

      // Workspace File Bridge (/api/workspace/*)
      server.middlewares.use('/api/workspace', (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');

        if (req.method === 'GET' && url.pathname === '/files') {
          const files = listPafFiles(rootDir).sort();
          res.end(JSON.stringify({ ok: true, files }));
          return;
        }

        if (req.method === 'GET' && url.pathname === '/file') {
          const filePath = url.searchParams.get('path');
          if (!filePath) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: 'Missing path parameter' }));
            return;
          }
          const resolved = safeResolve(filePath);
          if (!resolved || !fs.existsSync(resolved)) {
            res.statusCode = 404;
            res.end(JSON.stringify({ ok: false, error: 'File not found' }));
            return;
          }
          const stat = fs.statSync(resolved);
          const content = fs.readFileSync(resolved, 'utf-8');
          res.end(JSON.stringify({ ok: true, path: filePath, mtimeMs: stat.mtimeMs, content }));
          return;
        }

        if (req.method === 'POST' && url.pathname === '/file') {
          const filePath = url.searchParams.get('path');
          if (!filePath) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: 'Missing path parameter' }));
            return;
          }
          const resolved = safeResolve(filePath);
          if (!resolved) {
            res.statusCode = 403;
            res.end(JSON.stringify({ ok: false, error: 'Path outside workspace' }));
            return;
          }
          const chunks: Buffer[] = [];
          req.on('data', (c: Buffer) => chunks.push(c));
          req.on('end', () => {
            try {
              const body = Buffer.concat(chunks).toString('utf-8');
              fs.mkdirSync(path.dirname(resolved), { recursive: true });
              fs.writeFileSync(resolved, body, 'utf-8');
              const stat = fs.statSync(resolved);
              res.end(JSON.stringify({ ok: true, path: filePath, mtimeMs: stat.mtimeMs }));
            } catch (err) {
              res.statusCode = 500;
              res.end(JSON.stringify({ ok: false, error: String(err) }));
            }
          });
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), workspaceBridgePlugin()],
  build: {
    outDir: 'dist/web',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
});
