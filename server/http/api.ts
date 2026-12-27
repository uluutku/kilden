/** The HTTP API: one entry per endpoint. docs/INTEGRATIONS.md describes it for users. */
import fs from 'node:fs';
import type { IncomingMessage } from 'node:http';
import path from 'node:path';
import type {
  Asset,
  Catalog,
  Changes,
  GenerateRequest,
  SettingsPatch,
  StudioStatus,
  WriterId,
} from '../../shared/types.ts';
import { isKind, listKinds } from '../catalog/kinds.ts';
import { OPTIONS } from '../catalog/options.ts';
import { listStyles } from '../catalog/styles.ts';
import { config, dataPath, VERSION } from '../config.ts';
import { findBlender } from '../engines/blender.ts';
import { getStats } from '../engines/comfy.ts';
import { HttpError } from '../errors.ts';
import { cancelJob } from '../jobs/queue.ts';
import { generate, pickConcept, redraw, refinish, repairAsset } from '../jobs/requests.ts';
import { countActive, getJob, hasActiveJob, listJobs } from '../jobs/store.ts';
import { exportAsset } from '../library/export.ts';
import * as library from '../library/library.ts';
import { checkHealth } from '../setup/health.ts';
import { startSetup } from '../setup/installer.ts';
import { writePrompt } from '../writer/prompt-writer.ts';
import { isFromThisPc, lanUrls } from './access.ts';
import { readJsonBody } from './respond.ts';
import { changeSettings, getSettings } from './settings.ts';

const MAX_LOG_BYTES = 1_000_000;

interface Call {
  /** The part of the path written as :id in the route. */
  id: string;
  query: URLSearchParams;
  // biome-ignore lint/suspicious/noExplicitAny: every handler checks the fields it uses.
  body: any;
  request: IncomingMessage;
}

type Handler = (call: Call) => unknown;

const routes: Record<string, Handler> = {
  'GET status': getStatus,
  'GET options': (): Catalog => ({
    kinds: listKinds(),
    styles: listStyles(),
    options: OPTIONS,
  }),
  'GET health': checkHealth,
  'POST setup': ({ body }) => startSetup(Boolean(body.trellis)),

  'GET settings': getSettings,
  'POST settings': ({ body, request }) =>
    changeSettings(body as SettingsPatch, isFromThisPc(request)),
  'POST settings/writer-test': ({ body }) =>
    writePrompt({
      text: 'small wooden stool',
      kind: 'prop',
      style: 'storybook',
      writer: body.use as WriterId,
    }),

  'GET assets': ({ query }) => library.search(readSearchQuery(query)),
  'GET assets/:id': ({ id }) => findAsset(id),
  'POST assets/:id': ({ id, body }) => library.patch(findAsset(id).id, readEdits(body)),
  'DELETE assets/:id': ({ id }) => {
    findAsset(id);
    if (hasActiveJob(id)) throw new Error('Cancel the running job first');
    return { ok: true, trashed: path.basename(library.trash(id)) };
  },
  'POST restore': ({ body }) => ({ asset: library.restore(String(body.trashed ?? '')) }),
  'POST library/reload': () => ({ assets: library.load() }),
  'POST assets/:id/export': ({ id, body, request }) => {
    const folder = String(body.dir ?? '');
    const isProject = config.projects.some(dir => path.resolve(dir) === path.resolve(folder));
    if (!isFromThisPc(request) && !isProject) {
      throw new Error('Choose one of the project folders in Settings');
    }
    return exportAsset(findAsset(id), folder);
  },

  'POST generate': ({ body }) => generate(body as GenerateRequest),
  'POST assets/:id/pick': ({ id, body }) => pickConcept(findAsset(id).id, body.concept, body),
  'POST assets/:id/redraw': ({ id, body }) => redraw(findAsset(id).id, body),
  'POST assets/:id/repair': ({ id, body }) => repairAsset(findAsset(id).id, body),
  'POST assets/:id/finish': ({ id, body }) => refinish(findAsset(id).id, body),

  'GET jobs': ({ query }) => ({ items: listJobs().slice(0, Number(query.get('limit')) || 60) }),
  'GET jobs/:id': ({ id }) => {
    const job = getJob(id);
    if (!job) throw new HttpError(404, 'No such job');
    return job;
  },
  'POST jobs/:id/cancel': ({ id }) => ({ ok: cancelJob(id) }),

  'GET changes': ({ query }): Changes => {
    const since = Number(query.get('since')) || 0;
    return {
      now: Date.now(),
      jobs: listJobs().slice(0, 30),
      assets: library.all().filter(asset => Date.parse(asset.updatedAt) >= since),
      gone: library.deletedSince(since),
    };
  },
  'POST client-log': ({ body, request }) => logFromBrowser(request, String(body.message)),
};

export async function handleApi(request: IncomingMessage, url: URL): Promise<unknown> {
  const parts = url.pathname.slice('/api/'.length).split('/').filter(Boolean);
  const [collection = '', id = '', action] = parts.map(decodeURIComponent);
  const hasId = (collection === 'assets' || collection === 'jobs') && id;
  const route = hasId ? [collection, ':id', action].filter(Boolean).join('/') : parts.join('/');
  const key = `${request.method} ${route}`;
  const handler = Object.hasOwn(routes, key) ? routes[key] : undefined;
  if (!handler) throw new HttpError(404, 'No such endpoint');
  const body = request.method === 'GET' ? {} : await readJsonBody(request);
  return handler({ id, body, request, query: url.searchParams });
}

async function getStatus(): Promise<StudioStatus> {
  const stats = await getStats();
  const device = stats?.devices[0];
  return {
    ok: true,
    version: VERSION,
    assets: library.all().length,
    busy: countActive(),
    engine: {
      running: stats !== null,
      configured: Boolean(config.comfy.python && config.comfy.dir),
      gpu: device?.name,
      vramFree: device?.vram_free,
      vramTotal: device?.vram_total,
    },
    blender: findBlender() !== null,
    lanUrls: lanUrls(),
  };
}

function findAsset(id: string): Asset {
  const asset = library.get(id);
  if (!asset) throw new HttpError(404, `No such asset: ${id}`);
  return asset;
}

function readSearchQuery(query: URLSearchParams): library.SearchQuery {
  const text = (name: string) => query.get(name) ?? undefined;
  const number = (name: string) => (query.has(name) ? Number(query.get(name)) || 0 : undefined);
  return {
    q: text('q'),
    kind: text('kind'),
    style: text('style'),
    status: text('status'),
    sort: text('sort'),
    favorite: Boolean(query.get('favorite')),
    rigged: Boolean(query.get('rigged')),
    limit: number('limit'),
    offset: number('offset'),
  };
}

/** Takes the fields a user may edit and leaves out everything else. */
function readEdits(body: Record<string, unknown>): Partial<Asset> {
  const edits: Partial<Asset> = {};
  if ('title' in body) {
    edits.title = String(body.title).trim().slice(0, 80);
    if (!edits.title) throw new Error('The name cannot be empty');
  }
  if ('tags' in body) {
    if (!Array.isArray(body.tags)) throw new Error('Tags must be a list');
    const tags = body.tags.map(tag => String(tag).trim().slice(0, 24)).filter(Boolean);
    edits.tags = [...new Set(tags)].slice(0, 20);
  }
  if ('kind' in body) {
    if (!isKind(body.kind)) throw new Error('Unknown kind');
    edits.kind = body.kind;
  }
  if ('favorite' in body) edits.favorite = Boolean(body.favorite);
  if ('note' in body) edits.note = String(body.note);
  return edits;
}

/** Errors in the web app go to a file on this PC, and nowhere else. */
function logFromBrowser(request: IncomingMessage, message: string): { ok: true } {
  const file = dataPath('ui.log');
  if (!fs.existsSync(file) || fs.statSync(file).size < MAX_LOG_BYTES) {
    const browser = String(request.headers['user-agent']).slice(0, 120);
    fs.appendFileSync(
      file,
      `${new Date().toISOString()} ${browser}\n  ${message.slice(0, 1500)}\n`,
    );
  }
  return { ok: true };
}
