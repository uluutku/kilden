/** Serves the web app, the files of the library, the API and the live events. */
import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { libraryDir, ROOT } from '../config.ts';
import { HttpError } from '../errors.ts';
import { getPreview } from '../jobs/store.ts';
import { events } from '../library/library.ts';
import { isAllowed } from './access.ts';
import { handleApi } from './api.ts';
import { resolveInside, sendFile, sendJson } from './respond.ts';
import { getThumbnail } from './thumbnails.ts';

const WEB_DIR = path.join(ROOT, 'web', 'dist');
const HEARTBEAT_MS = 20_000;
const ONE_DAY = 'max-age=86400';
const FOREVER = 'max-age=31536000, immutable';

export const createServer = (): http.Server =>
  http.createServer(async (request, response) => {
    try {
      await handle(request, response);
    } catch (error) {
      if (response.headersSent) {
        response.end();
        return;
      }
      const status = error instanceof HttpError ? error.status : 400;
      sendJson(response, status, { error: (error as Error).message });
    }
  });

async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const url = new URL(request.url ?? '/', 'http://localhost');
  if (!isAllowed(request, url, response)) {
    throw new HttpError(403, 'Access from this address is blocked');
  }
  if (url.pathname === '/api/events') return streamEvents(request, response);
  if (url.pathname.startsWith('/api/')) {
    return sendJson(response, 200, await handleApi(request, url));
  }
  if (request.method !== 'GET') throw new HttpError(405, 'GET only');
  const pathname = decodeURIComponent(url.pathname);
  if (pathname.startsWith('/preview/')) {
    return sendPreview(response, pathname.slice('/preview/'.length));
  }
  if (pathname.startsWith('/files/')) {
    return sendAssetFile(request, response, pathname.slice('/files/'.length), url.searchParams);
  }
  return sendWebApp(request, response, pathname);
}

function streamEvents(request: IncomingMessage, response: ServerResponse): void {
  response.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-store',
    connection: 'keep-alive',
  });
  const send = (event: string, data: unknown) =>
    response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const onAsset = (asset: unknown) => send('asset', asset);
  const onGone = (gone: unknown) => send('gone', gone);
  const onJob = (job: unknown) => send('job', job);
  events.on('asset', onAsset).on('gone', onGone).on('job', onJob);
  // Proxies and browsers drop connections that stay silent.
  const heartbeat = setInterval(() => response.write(':\n\n'), HEARTBEAT_MS);
  request.on('close', () => {
    clearInterval(heartbeat);
    events.off('asset', onAsset).off('gone', onGone).off('job', onJob);
  });
  send('hello', {});
}

function sendPreview(response: ServerResponse, jobId: string): void {
  const preview = getPreview(jobId);
  if (!preview) throw new HttpError(404, 'No image');
  response.writeHead(200, {
    'content-type': preview.contentType,
    'cache-control': 'no-store',
  });
  response.end(preview.data);
}

/** The web app adds ?v=<version>, so those answers can be cached; ?thumbnail asks for a small picture. */
async function sendAssetFile(
  request: IncomingMessage,
  response: ServerResponse,
  relative: string,
  query: URLSearchParams,
): Promise<void> {
  const file = resolveInside(libraryDir(), relative);
  if (!file) throw new HttpError(404, 'File not found');
  const wanted = query.has('thumbnail')
    ? await getThumbnail(path.basename(path.dirname(file)), file)
    : file;
  return sendFile(request, response, wanted, query.has('v') ? ONE_DAY : undefined);
}

async function sendWebApp(
  request: IncomingMessage,
  response: ServerResponse,
  pathname: string,
): Promise<void> {
  const index = path.join(WEB_DIR, 'index.html');
  if (!fs.existsSync(index)) {
    throw new HttpError(503, 'The web app is not built. Run "npm run build".');
  }
  const file = resolveInside(WEB_DIR, `.${pathname}`);
  if (file && fs.existsSync(file) && fs.statSync(file).isFile()) {
    // The build puts a content hash in the names of everything under /assets/.
    return sendFile(request, response, file, pathname.startsWith('/assets/') ? FOREVER : undefined);
  }
  return sendFile(request, response, index);
}
