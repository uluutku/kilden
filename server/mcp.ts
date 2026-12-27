/**
 * MCP server (stdio) for Claude Code, Claude Desktop, Cursor, Codex and others.
 * It talks to the studio over HTTP and starts it when it is not running.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Asset, Catalog, GenerateRequest, Job, JobStarted } from '../shared/types.ts';
import { config, dataDir, dataPath, libraryDir, ROOT, VERSION } from './config.ts';
import { SHAPE_SCRIPT_GUIDE } from './writer/reviewer.ts';

const STUDIO_URL = `http://127.0.0.1:${config.port}`;
const START_TIMEOUT_MS = 20_000;
const POLL_MS = 1500;
/** Larger pictures would not fit into an answer. */
const MAX_PICTURE_BYTES = 5_000_000;

type Content = CallToolResult['content'];

async function isStudioRunning(): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(4000);
    return (await fetch(`${STUDIO_URL}/api/status`, { signal })).ok;
  } catch {
    return false;
  }
}

async function ensureStudio(): Promise<void> {
  if (await isStudioRunning()) return;
  fs.mkdirSync(dataDir(), { recursive: true });
  const logFile = dataPath('studio.log');
  const log = fs.openSync(logFile, 'a');
  spawn(process.execPath, [path.join(ROOT, 'server', 'main.ts')], {
    cwd: ROOT,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', log, log],
  }).unref();
  fs.closeSync(log);
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(500);
    if (await isStudioRunning()) return;
  }
  throw new Error(`Could not start the studio, details: ${logFile}`);
}

/** Calls the studio: GET without a body, POST with one. */
async function callStudio<Result>(route: string, body?: unknown): Promise<Result> {
  await ensureStudio();
  const response = await fetch(
    `${STUDIO_URL}/api/${route}`,
    body === undefined
      ? undefined
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-kilden': 'mcp' },
          body: JSON.stringify(body),
        },
  );
  const result = (await response.json()) as Result & { error?: string };
  if (!response.ok) throw new Error(result.error);
  return result;
}

const assetRoute = (id: string, action?: string) =>
  ['assets', encodeURIComponent(id), action].filter(Boolean).join('/');

const summarizeAsset = (asset: Asset) => ({
  id: asset.id,
  title: asset.title,
  kind: asset.kind,
  style: asset.style,
  status: asset.status,
  tags: asset.tags,
  height_m: asset.stats.height ?? asset.height,
  tris: asset.stats.tris,
  rigged: asset.rigged || undefined,
  clips: asset.clips?.length ? asset.clips : undefined,
  warning: asset.warning || undefined,
});

const describeAsset = (asset: Asset) => ({
  ...summarizeAsset(asset),
  request: asset.text,
  prompt: asset.prompt,
  folder: path.join(libraryDir(), asset.id),
  files: asset.files,
  concepts: asset.concepts.map(concept => concept.file),
  chosen: asset.chosen,
  page: `http://localhost:${config.port}/#/asset/${asset.id}`,
});

const describeJob = (job: Job) => ({
  job_id: job.id,
  asset_id: job.assetId,
  status: job.status,
  stage: job.stage,
  step: job.step,
  progress: `${Math.round(job.progress * 100)}%`,
  error: job.error,
});

const describeStarted = ({ asset, job }: JobStarted) =>
  job ? describeJob(job) : summarizeAsset(asset);

const asText = (value: unknown): Content => [
  { type: 'text', text: JSON.stringify(value, null, 1) },
];

function pictureType(file: string): string | null {
  const extension = path.extname(file).slice(1).toLowerCase().replace('jpg', 'jpeg');
  return ['png', 'jpeg', 'webp'].includes(extension) ? `image/${extension}` : null;
}

function asPicture(asset: Asset, name?: string): Content {
  const mimeType = name && pictureType(name);
  if (!mimeType) return [];
  const file = path.join(libraryDir(), asset.id, name);
  if (!fs.existsSync(file) || fs.statSync(file).size >= MAX_PICTURE_BYTES) return [];
  return [{ type: 'image', data: fs.readFileSync(file).toString('base64'), mimeType }];
}

function readAsDataUrl(file: string): string {
  const mimeType = pictureType(file);
  if (!mimeType) throw new Error('Pictures must be PNG, JPG or WebP');
  return `data:${mimeType};base64,${fs.readFileSync(file).toString('base64')}`;
}

const server = new McpServer(
  { name: 'kilden', version: VERSION },
  {
    instructions:
      'Kilden is a local asset studio: text or photo to game-ready 2D/3D assets on this PC. Always search_assets before generating; reuse beats a new 5-minute job. One GPU job runs at a time. After a job finishes, look at the picture from get_asset before you use the asset.',
  },
);

interface ToolDefinition<Shape extends z.ZodRawShape> {
  description: string;
  input: Shape;
  readOnly?: boolean;
  run: (input: z.infer<z.ZodObject<Shape>>) => Promise<Content>;
}

function defineTool<Shape extends z.ZodRawShape>(
  name: string,
  { description, input, readOnly = false, run }: ToolDefinition<Shape>,
): void {
  const handle = async (args: unknown): Promise<CallToolResult> => {
    try {
      return { content: await run(args as z.infer<z.ZodObject<Shape>>) };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: (error as Error).message }] };
    }
  };
  server.registerTool(
    name,
    {
      description,
      inputSchema: z.object(input),
      annotations: { readOnlyHint: readOnly },
    },
    handle,
  );
}

defineTool('studio_status', {
  description: 'GPU, engine and queue state.',
  input: {},
  readOnly: true,
  run: async () => asText(await callStudio('status')),
});

defineTool('list_options', {
  description: 'Asset kinds, art styles and kind-specific picks that generate_asset accepts.',
  input: {},
  readOnly: true,
  run: async () => {
    const { kinds, styles, options } = await callStudio<Catalog>('options');
    return asText({
      kinds,
      styles: styles.map(({ id, name, note }) => ({ id, name, note })),
      picks: options,
    });
  },
});

defineTool('search_assets', {
  description: 'Search the library. Words match title, tags and prompt; accents are optional.',
  input: {
    query: z.string().default(''),
    kind: z.string().optional(),
    style: z.string().optional(),
    limit: z.number().int().min(1).max(100).default(20),
  },
  readOnly: true,
  run: async ({ query, kind, style, limit }) => {
    const search = new URLSearchParams({ q: query, limit: String(limit) });
    if (kind) search.set('kind', kind);
    if (style) search.set('style', style);
    const { total, items } = await callStudio<{ total: number; items: Asset[] }>(
      `assets?${search}`,
    );
    return asText({ total, assets: items.map(summarizeAsset) });
  },
});

defineTool('get_asset', {
  description:
    'Full record, file paths on disk, and a picture. With concepts=true returns every concept picture so you can choose one.',
  input: { id: z.string(), concepts: z.boolean().default(false) },
  readOnly: true,
  run: async ({ id, concepts }) => {
    const asset = await callStudio<Asset>(assetRoute(id));
    const { poster, image } = asset.files;
    const pictures = concepts
      ? asset.concepts.flatMap(
          ({ file }): Content => [{ type: 'text', text: file }, ...asPicture(asset, file)],
        )
      : asPicture(asset, poster ?? image ?? asset.chosen ?? asset.concepts.at(-1)?.file);
    return [...asText(describeAsset(asset)), ...pictures];
  },
});

defineTool('generate_asset', {
  description:
    'Start a new asset. Returns at once with job_id; follow with wait_job. 3D takes about 5 minutes on a 12 GB card, 2D about a minute. With auto=false it stops after drawing so a concept can be chosen with pick_concept.',
  input: {
    request: z.string().describe('What to make, one thing, any language'),
    kind: z
      .enum(['auto', 'prop', 'building', 'character', 'icon', 'texture', 'picture'])
      .default('auto'),
    picks: z
      .record(z.string(), z.union([z.string(), z.array(z.string())]))
      .optional()
      .describe(
        'Kind-specific choices by group id, e.g. {"roof":"thatch","extras":["chimney"]}; list_options shows them',
      ),
    style: z.string().default('storybook'),
    auto: z.boolean().default(true),
    variants: z.number().int().min(1).max(6).default(1),
    height_m: z.number().positive().optional(),
    faces: z.number().int().optional(),
    prompt: z
      .string()
      .optional()
      .describe('Finished English prompt; skips the prompt writer. See docs/PROMPT-GUIDE.md'),
    title: z.string().optional(),
    image_path: z.string().optional().describe('Local PNG/JPG/WebP'),
    photo_paths: z
      .array(z.string())
      .max(8)
      .optional()
      .describe(
        'kind=character only: 1-8 photos of ONE person; the character is drawn to look like them. request then describes clothing. Use auto=false, variants=3 and let the user choose. Only with photos the user gave you for this',
      ),
    image_use: z
      .enum(['convert', 'redraw', 'style'])
      .default('convert')
      .describe(
        'convert: turn the picture itself into 3D; redraw: redraw its subject in the style first; style: only copy its look',
      ),
  },
  run: async input => {
    const request: GenerateRequest = {
      text: input.request,
      kind: input.kind,
      picks: input.picks,
      style: input.style,
      auto: input.auto,
      variants: input.variants,
      height: input.height_m,
      faces: input.faces,
      prompt: input.prompt,
      title: input.title,
      images: input.photo_paths?.map(readAsDataUrl),
      mode: 'text',
    };
    if (input.image_path) {
      request.image = readAsDataUrl(input.image_path);
      if (input.image_use !== 'style') request.mode = input.image_use;
    }
    return asText(describeStarted(await callStudio('generate', request)));
  },
});

defineTool('wait_job', {
  description: 'Wait up to `seconds` for a job. Call again while status is queued or running.',
  input: { job_id: z.string(), seconds: z.number().int().min(1).max(50).default(45) },
  readOnly: true,
  run: async ({ job_id, seconds }) => {
    const deadline = Date.now() + seconds * 1000;
    for (;;) {
      const job = await callStudio<Job>(`jobs/${encodeURIComponent(job_id)}`);
      const isActive = job.status === 'queued' || job.status === 'running';
      if (!isActive || Date.now() >= deadline) return asText(describeJob(job));
      await sleep(POLL_MS);
    }
  },
});

defineTool('pick_concept', {
  description: 'Choose a concept picture and build the 3D model from it.',
  input: { id: z.string(), concept: z.string() },
  run: async ({ id, concept }) =>
    asText(describeStarted(await callStudio(assetRoute(id, 'pick'), { concept }))),
});

defineTool('redraw_concepts', {
  description: 'Draw more concepts for an asset, optionally with a corrected English prompt.',
  input: {
    id: z.string(),
    prompt: z.string().optional(),
    variants: z.number().int().min(1).max(6).default(2),
  },
  run: async ({ id, prompt, variants }) =>
    asText(describeStarted(await callStudio(assetRoute(id, 'redraw'), { prompt, variants }))),
});

defineTool('repair_asset', {
  description: `Fix a broken 3D model. method=auto judges it and tries the best way, seed regenerates with another seed and model, code rebuilds it from primitives (hard-surface things). Or write the model yourself: pass \`script\`.\n${SHAPE_SCRIPT_GUIDE}`,
  input: {
    id: z.string(),
    method: z.enum(['auto', 'seed', 'code']).default('auto'),
    script: z.string().optional(),
  },
  run: async ({ id, method, script }) =>
    asText(describeStarted(await callStudio(assetRoute(id, 'repair'), { method, script }))),
});

defineTool('refinish_asset', {
  description:
    'Redo cleanup without the GPU: new real height, turn around the vertical axis, or skirt mode for characters in skirts and dresses.',
  input: {
    id: z.string(),
    height_m: z.number().positive().optional(),
    turn_degrees: z.number().optional(),
    skirt: z.boolean().optional(),
  },
  run: async ({ id, height_m, turn_degrees, skirt }) =>
    asText(
      describeStarted(
        await callStudio(assetRoute(id, 'finish'), { height: height_m, turn: turn_degrees, skirt }),
      ),
    ),
});

defineTool('export_asset', {
  description:
    'Copy the game-ready files (FBX, GLB, textures) into an existing folder, e.g. <UnityProject>/Assets/Kilden. Creates a subfolder named after the asset id and overwrites older copies in it.',
  input: { id: z.string(), folder: z.string() },
  run: async ({ id, folder }) =>
    asText(await callStudio(assetRoute(id, 'export'), { dir: folder })),
});

defineTool('cancel_job', {
  description: 'Cancel a queued or running job.',
  input: { job_id: z.string() },
  run: async ({ job_id }) =>
    asText(await callStudio(`jobs/${encodeURIComponent(job_id)}/cancel`, {})),
});

await server.connect(new StdioServerTransport());
