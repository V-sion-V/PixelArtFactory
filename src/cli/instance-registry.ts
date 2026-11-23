import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface StudioInstanceRecord {
  id: string;
  pid: number;
  port: number;
  url: string;
  mode: 'studio' | 'vite-dev';
  workspaceRoot: string;
  openFile: string | null;
  startedAt: string;
}

const REGISTRY_DIR = path.join(os.homedir(), '.paf');
const REGISTRY_FILE = path.join(REGISTRY_DIR, 'instances.json');

export function getRegistryPath(): string {
  return REGISTRY_FILE;
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function readRegistryRaw(): StudioInstanceRecord[] {
  try {
    if (!fs.existsSync(REGISTRY_FILE)) return [];
    const raw = fs.readFileSync(REGISTRY_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed as StudioInstanceRecord[];
  } catch {
    return [];
  }
}

function writeRegistryRaw(records: StudioInstanceRecord[]): void {
  fs.mkdirSync(REGISTRY_DIR, { recursive: true });
  const tmp = `${REGISTRY_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(records, null, 2), 'utf-8');
  try {
    fs.renameSync(tmp, REGISTRY_FILE);
  } catch {
    fs.writeFileSync(REGISTRY_FILE, JSON.stringify(records, null, 2), 'utf-8');
    try {
      fs.unlinkSync(tmp);
    } catch {
      // ignore cleanup error
    }
  }
}

export function registerStudioInstance(record: StudioInstanceRecord): void {
  const existing = readRegistryRaw().filter(
    (r) => r.id !== record.id && r.port !== record.port && isPidAlive(r.pid),
  );
  existing.push(record);
  writeRegistryRaw(existing);
}

export function updateStudioInstanceOpenFile(id: string, openFile: string | null): void {
  const existing = readRegistryRaw();
  let changed = false;
  for (const r of existing) {
    if (r.id === id) {
      r.openFile = openFile;
      changed = true;
    }
  }
  if (changed) writeRegistryRaw(existing);
}

export function unregisterStudioInstance(id: string): void {
  const existing = readRegistryRaw().filter((r) => r.id !== id && isPidAlive(r.pid));
  writeRegistryRaw(existing);
}

export interface LiveStatusResponse {
  ok: boolean;
  app?: string;
  id?: string;
  pid?: number;
  port?: number;
  url?: string;
  mode?: string;
  workspaceRoot?: string;
  openFile?: string | null;
  revision?: number;
  clientsCount?: number;
  docSummary?: {
    name: string;
    width: number;
    height: number;
    layerCount: number;
    frameCount: number;
    activeLayerName: string;
    activeFrameIndex: number;
  };
}

async function probeUrl(url: string, timeoutMs = 800): Promise<LiveStatusResponse | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/api/live/status`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as LiveStatusResponse;
    if (json && json.ok && json.app === 'pixel-art-factory') {
      return { ...json, url: url.replace(/\/$/, '') };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Discovers all live, responding PixelArtFactory studio instances (pruning dead entries).
 * Also probes default ports (4173, 5173) as a fallback in case an instance wasn't registered yet.
 */
export async function discoverLiveInstances(): Promise<LiveStatusResponse[]> {
  const records = readRegistryRaw();
  const candidateUrls = new Set<string>();
  const aliveRecords: StudioInstanceRecord[] = [];

  for (const rec of records) {
    if (isPidAlive(rec.pid)) {
      aliveRecords.push(rec);
      candidateUrls.add(rec.url.replace(/\/$/, ''));
    }
  }
  if (aliveRecords.length !== records.length) {
    try {
      writeRegistryRaw(aliveRecords);
    } catch {
      // ignore concurrent write
    }
  }

  // Fallback check on default studio & vite dev ports
  candidateUrls.add('http://127.0.0.1:4173');
  candidateUrls.add('http://127.0.0.1:5173');

  const probes = await Promise.all([...candidateUrls].map((u) => probeUrl(u)));
  const found: LiveStatusResponse[] = [];
  const seenIds = new Set<string>();

  for (const status of probes) {
    if (!status) continue;
    const key = status.id ?? status.url ?? '';
    if (seenIds.has(key)) continue;
    seenIds.add(key);
    found.push(status);
  }

  return found;
}

export async function resolveLiveUrl(explicitUrl?: string): Promise<string> {
  if (explicitUrl) {
    const normalized = explicitUrl.startsWith('http')
      ? explicitUrl.replace(/\/$/, '')
      : `http://127.0.0.1:${explicitUrl}`;
    const status = await probeUrl(normalized, 1500);
    if (!status) {
      throw new Error(`No PixelArtFactory Studio responding at ${normalized}`);
    }
    return normalized;
  }

  const envUrl = process.env.PAF_LIVE_URL;
  if (envUrl) {
    const normalized = envUrl.replace(/\/$/, '');
    const status = await probeUrl(normalized, 1500);
    if (status) return normalized;
  }

  const active = await discoverLiveInstances();
  if (active.length === 0) {
    throw new Error(
      'No running PixelArtFactory Studio found. Start one with `paf studio start` (or `npm run dev`), or pass `--url http://127.0.0.1:<port>`.',
    );
  }
  return active[active.length - 1].url!;
}
