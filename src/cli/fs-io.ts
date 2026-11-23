import fs from 'node:fs';
import path from 'node:path';
import {
  deserializeDocument,
  serializeDocument,
  type PixelDocument,
  type Point,
  type Rect,
} from '../core/index.js';
import { resolveLiveUrl } from './instance-registry.js';

export function isLiveTarget(filePath: string): boolean {
  const s = filePath.trim();
  return (
    s === '@live' ||
    s.startsWith('@live:') ||
    s.startsWith('live://') ||
    s.startsWith('http://') ||
    s.startsWith('https://')
  );
}

export async function resolveTargetLiveUrl(filePath: string): Promise<string> {
  const s = filePath.trim();
  if (s === '@live' || s === 'live://') {
    return resolveLiveUrl();
  }
  if (s.startsWith('@live:')) {
    const rest = s.slice('@live:'.length);
    return resolveLiveUrl(rest.startsWith('http') ? rest : `http://127.0.0.1:${rest}`);
  }
  if (s.startsWith('live://')) {
    const rest = s.slice('live://'.length);
    return resolveLiveUrl(rest.startsWith('http') ? rest : `http://${rest}`);
  }
  return resolveLiveUrl(s);
}

export async function loadDocumentFile(filePath: string): Promise<PixelDocument> {
  if (isLiveTarget(filePath)) {
    const url = await resolveTargetLiveUrl(filePath);
    const res = await fetch(`${url}/api/live/doc`);
    const json = (await res.json()) as { ok: boolean; content?: string; error?: string };
    if (!res.ok || !json.ok || !json.content) {
      throw new Error(json.error ?? `Failed to load live document from ${url}`);
    }
    return deserializeDocument(json.content);
  }
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Project file not found: ${filePath}`);
  }
  const raw = fs.readFileSync(abs, 'utf-8');
  return deserializeDocument(raw);
}

export async function saveDocumentFile(filePath: string, doc: PixelDocument): Promise<string> {
  if (isLiveTarget(filePath)) {
    const url = await resolveTargetLiveUrl(filePath);
    const res = await fetch(`${url}/api/live/doc`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: serializeDocument(doc, false),
        sourceClientId: 'cli',
        reason: 'cli-edit',
        recordUndo: true,
      }),
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !json.ok) {
      throw new Error(json.error ?? `Failed to update live Studio at ${url}`);
    }
    return url;
  }
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, serializeDocument(doc, true), 'utf-8');
  return abs;
}

export function writeBinaryFile(filePath: string, data: Uint8Array): string {
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, data);
  return abs;
}

export function writeJsonFile(filePath: string, obj: unknown): string {
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(obj, null, 2), 'utf-8');
  return abs;
}

export function parsePointsString(input: string): Point[] {
  const trimmed = input.trim();
  if (trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed) as Array<Point | [number, number]>;
    return parsed.map((p) =>
      Array.isArray(p) ? { x: Number(p[0]), y: Number(p[1]) } : { x: Number(p.x), y: Number(p.y) },
    );
  }
  return trimmed
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((pair) => {
      const [xs, ys] = pair.split(',').map((s) => s.trim());
      const x = Number(xs);
      const y = Number(ys);
      if (Number.isNaN(x) || Number.isNaN(y)) {
        throw new Error(`Invalid point "${pair}". Expected "x,y"`);
      }
      return { x, y };
    });
}

export function parseRegionString(input: string): Rect {
  const parts = input.split(',').map((s) => Number(s.trim()));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) {
    throw new Error(`Invalid region "${input}". Expected "x,y,width,height"`);
  }
  return { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
}

export function parseBoolFlag(input: string): boolean {
  const s = input.trim().toLowerCase();
  if (['true', '1', 'on', 'yes', 'show', 'lock'].includes(s)) return true;
  if (['false', '0', 'off', 'no', 'hide', 'unlock'].includes(s)) return false;
  throw new Error(`Invalid boolean value "${input}". Use on/off or true/false`);
}

export function parseOptionalInt(val: string | undefined): number | undefined {
  if (val === undefined) return undefined;
  const n = Number(val);
  if (Number.isNaN(n)) throw new Error(`Invalid number: "${val}"`);
  return Math.round(n);
}

export function parseCsvList(val: string | undefined): string[] | undefined {
  if (!val) return undefined;
  const parts = val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : undefined;
}

export function parseFrameList(val: string | undefined): number[] | undefined {
  if (!val) return undefined;
  const out: number[] = [];
  for (const part of val.split(',').map((s) => s.trim()).filter(Boolean)) {
    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      for (let i = lo; i <= hi; i++) out.push(i);
    } else {
      const n = Number(part);
      if (Number.isNaN(n) || !Number.isInteger(n)) {
        throw new Error(`Invalid frame index "${part}"`);
      }
      out.push(n);
    }
  }
  return out.length > 0 ? out : undefined;
}

export function printOutput(jsonMode: boolean, data: unknown, humanText?: string): void {
  if (jsonMode) {
    process.stdout.write(
      `${JSON.stringify({ ok: true, ...(typeof data === 'object' && data !== null ? data : { result: data }) }, null, 2)}\n`,
    );
  } else if (humanText !== undefined) {
    process.stdout.write(`${humanText}\n`);
  } else {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
  }
}

export async function readStdinUtf8(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf-8');
}
