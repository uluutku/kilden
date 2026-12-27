/** Reading requests and sending answers. */
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

/** Room for eight 20 MB photos as base64. */
const MAX_BODY_BYTES = 230_000_000;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
};

export function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

export async function readJsonBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('The files are too large');
    chunks.push(chunk);
  }
  if (!size) return {};
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Error('Malformed request');
  }
  if (typeof body !== 'object' || body === null) throw new Error('Malformed request');
  return body as Record<string, unknown>;
}

/** Sends a file, or an empty 304 when the browser already has this version. */
export async function sendFile(
  request: IncomingMessage,
  response: ServerResponse,
  file: string,
  cacheControl = 'no-cache',
): Promise<void> {
  const stats = await fs.promises.stat(file).catch(() => null);
  if (!stats?.isFile()) return sendJson(response, 404, { error: 'File not found' });
  const etag = `"${stats.size}-${Math.trunc(stats.mtimeMs)}"`;
  if (request.headers['if-none-match'] === etag) {
    response.writeHead(304).end();
    return;
  }
  response.writeHead(200, {
    'content-type': CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': stats.size,
    'cache-control': cacheControl,
    'x-content-type-options': 'nosniff',
    etag,
  });
  fs.createReadStream(file)
    .on('error', () => response.destroy())
    .pipe(response);
}

/** Resolves a path from a URL, or returns null when it leads outside the folder. */
export function resolveInside(folder: string, relative: string): string | null {
  const file = path.resolve(folder, relative);
  return file === folder || file.startsWith(folder + path.sep) ? file : null;
}
