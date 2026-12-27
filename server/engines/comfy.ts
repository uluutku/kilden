/** Runs ComfyUI: starts it when a job needs it, follows the job, and shuts it down when idle to free the memory. */
import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { config, dataPath, resolvePath } from '../config.ts';
import { Cancelled } from '../errors.ts';
import type { Graph, StepMap } from './graphs.ts';

const CLIENT_ID = `kilden-${process.pid}`;
const START_TIMEOUT_SECONDS = 240;
const IDLE_CHECK_MS = 30_000;
const POLL_MS = 700;
/** Failed polls in a row before the engine counts as gone. */
const MAX_MISSED_POLLS = 20;
const MODEL_FOLDERS = [
  'diffusion_models',
  'text_encoders',
  'vae',
  'clip_vision',
  'background_removal',
  'geometry_estimation',
];

export interface SystemStats {
  system: { comfyui_version: string; pytorch_version: string };
  devices: { name: string; type: string; vram_total: number; vram_free: number }[];
}

export interface OutputFile {
  name: string;
  data: Buffer;
}

export interface RunOptions {
  steps?: StepMap;
  onProgress?: (fraction: number, label: string) => void;
  onPreview?: (picture: Buffer, contentType: string) => void;
  signal?: AbortSignal;
}

let child: ChildProcess | null = null;
/** An engine left running by a studio that crashed. */
let adoptedPid: number | null = null;
let starting: Promise<void> | null = null;
let activeRuns = 0;
let lastUsed = Date.now();

const pidFile = () => dataPath('comfy.pid');
export const logFile = () => dataPath('comfy.log');

/** The engine's own status, or null when it is not running. */
export async function getStats(): Promise<SystemStats | null> {
  try {
    const response = await fetch(`${config.comfy.url}/system_stats`, {
      signal: AbortSignal.timeout(2500),
    });
    return response.ok ? ((await response.json()) as SystemStats) : null;
  } catch {
    return null;
  }
}

/** Takes over an engine that outlived the previous studio, so it still gets shut down when idle. */
export async function adoptRunningEngine(): Promise<void> {
  if (!fs.existsSync(pidFile())) return;
  const pid = Number(fs.readFileSync(pidFile(), 'utf8'));
  if (pid && isAlive(pid) && (await getStats())) adoptedPid = pid;
  else fs.rmSync(pidFile(), { force: true });
}

/** Returns once the engine answers, starting it if needed. Callers that arrive together share one start. */
export async function ensureRunning(onStarting?: () => void): Promise<void> {
  if (await getStats()) return;
  onStarting?.();
  starting ??= start().finally(() => {
    starting = null;
    lastUsed = Date.now();
  });
  return starting;
}

/** Stops the engine only if the studio started it. */
export function stop(): void {
  if (child) {
    const running = child;
    child = null;
    running.kill();
  } else if (adoptedPid && isAlive(adoptedPid)) {
    process.kill(adoptedPid);
  } else {
    return;
  }
  adoptedPid = null;
  fs.rmSync(pidFile(), { force: true });
}

setInterval(() => {
  const idleMs = Date.now() - lastUsed;
  const isOurs = child !== null || adoptedPid !== null;
  if (isOurs && !activeRuns && idleMs > config.comfy.stopAfterMinutes * 60_000) stop();
}, IDLE_CHECK_MS).unref();

/** Uploads a picture and returns the name graphs refer to it by. */
export async function upload(file: string, name: string): Promise<string> {
  const form = new FormData();
  form.set('image', new Blob([fs.readFileSync(file)]), name);
  form.set('overwrite', 'true');
  const response = await request('/upload/image', { method: 'POST', body: form });
  return ((await response.json()) as { name: string }).name;
}

/** Runs a graph to the end and returns the files it saved. */
export async function run(graph: Graph, options: RunOptions = {}): Promise<OutputFile[]> {
  activeRuns++;
  const progress = new ProgressListener(options);
  try {
    await progress.connect();
    const promptId = await submit(graph);
    progress.follow(promptId);
    const outputs = await waitForOutputs(promptId, options.signal);
    return await Promise.all(outputs.map(download));
  } finally {
    activeRuns--;
    lastUsed = Date.now();
    progress.close();
  }
}

/** Finds model files in the configured folders: file name to full path. */
export function findModelFiles(): Map<string, string> {
  const files = new Map<string, string>();
  for (const dir of config.comfy.modelDirs.map(resolvePath)) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
      if (file.endsWith('.safetensors')) files.set(path.basename(file), path.join(dir, file));
    }
  }
  return files;
}

export const hasModel = (name: string): boolean => findModelFiles().has(name);

async function start(): Promise<void> {
  const { python, dir, args, url } = config.comfy;
  if (!python || !dir) throw new Error('ComfyUI is not configured. Run "npm run setup".');
  const folders = {
    input: dataPath('comfy', 'input'),
    output: dataPath('comfy', 'output'),
    temp: dataPath('comfy', 'temp'),
    user: dataPath('comfy', 'user'),
  };
  for (const folder of Object.values(folders)) fs.mkdirSync(folder, { recursive: true });
  const database = path.join(folders.user, 'kilden.db').replaceAll('\\', '/');
  const log = fs.openSync(logFile(), 'w');
  const engine = spawn(
    resolvePath(python),
    [
      ...['-s', 'main.py', '--port', new URL(url).port],
      ...['--disable-auto-launch', '--preview-method', 'latent2rgb', ...args],
      ...['--input-directory', folders.input, '--output-directory', folders.output],
      ...['--temp-directory', folders.temp, '--user-directory', folders.user],
      ...['--database-url', `sqlite:///${database}`],
      ...['--extra-model-paths-config', writeModelPaths()],
    ],
    { cwd: resolvePath(dir), stdio: ['ignore', log, log], windowsHide: true },
  );
  fs.closeSync(log);
  child = engine;
  let failure: string | null = null;
  engine.on('error', error => {
    failure = error.message;
  });
  engine.on('exit', code => {
    failure ??= `exited, code ${code}`;
    if (child === engine) child = null;
  });
  if (engine.pid) fs.writeFileSync(pidFile(), String(engine.pid));

  for (let second = 0; second < START_TIMEOUT_SECONDS; second++) {
    if (await getStats()) return;
    if (failure) {
      throw new Error(`The generation engine did not start (${failure}). Details: ${logFile()}`);
    }
    await sleep(1000);
  }
  stop();
  throw new Error(
    `The generation engine did not start within ${START_TIMEOUT_SECONDS / 60} minutes. Details: ${logFile()}`,
  );
}

/** Writes the file that tells ComfyUI where the models are. */
function writeModelPaths(): string {
  const sections = config.comfy.modelDirs.map((dir, index) => {
    const base = JSON.stringify(`${resolvePath(dir).replaceAll('\\', '/')}/`);
    const folders = MODEL_FOLDERS.map(name => `  ${name}: ${name}\n`).join('');
    return `kilden${index}:\n  base_path: ${base}\n${folders}`;
  });
  const file = dataPath('model-paths.yaml');
  fs.writeFileSync(file, sections.join(''));
  return file;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function request(route: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(config.comfy.url + route, init);
  if (!response.ok) {
    throw new Error(`ComfyUI ${response.status}: ${(await response.text()).slice(0, 900)}`);
  }
  return response;
}

async function submit(graph: Graph): Promise<string> {
  const response = await request('/prompt', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: graph, client_id: CLIENT_ID }),
  });
  const { prompt_id, node_errors = {} } = (await response.json()) as {
    prompt_id: string;
    node_errors?: Record<string, unknown>;
  };
  if (Object.keys(node_errors).length) throw new Error(JSON.stringify(node_errors).slice(0, 900));
  return prompt_id;
}

interface SavedFile {
  filename: string;
  subfolder?: string;
  type: string;
}

interface HistoryEntry {
  status?: {
    status_str?: string;
    completed?: boolean;
    messages: [string, { node_type: string; exception_message: string }][];
  };
  outputs: Record<string, Record<string, unknown[]>>;
}

async function waitForOutputs(promptId: string, signal?: AbortSignal): Promise<SavedFile[]> {
  for (let missed = 0; ; ) {
    await sleep(POLL_MS);
    if (signal?.aborted) {
      await cancelPrompt(promptId);
      throw new Cancelled();
    }
    let entry: HistoryEntry | undefined;
    try {
      const response = await request(`/history/${promptId}`);
      entry = ((await response.json()) as Record<string, HistoryEntry>)[promptId];
      missed = 0;
    } catch {
      if (++missed <= MAX_MISSED_POLLS) continue;
      throw new Error(
        `The generation engine closed during the job. It may have run out of GPU memory. Details: ${logFile()}`,
      );
    }
    if (entry?.status?.status_str === 'error') throw describeFailure(entry.status.messages);
    if (entry?.status?.completed) return savedFiles(entry);
  }
}

async function cancelPrompt(promptId: string): Promise<void> {
  const body = JSON.stringify({ delete: [promptId] });
  await request('/queue', { method: 'POST', body }).catch(() => {});
  await request('/interrupt', { method: 'POST' }).catch(() => {});
}

function describeFailure(messages: NonNullable<HistoryEntry['status']>['messages']): Error {
  const details = messages.find(([type]) => type === 'execution_error')?.[1];
  if (!details) return new Error('Generation stopped partway');
  return new Error(`${details.node_type}: ${details.exception_message}`.trim().slice(0, 900));
}

const savedFiles = (entry: HistoryEntry): SavedFile[] =>
  Object.values(entry.outputs)
    .flatMap(output => Object.values(output).flat() as Partial<SavedFile>[])
    .filter((file): file is SavedFile => Boolean(file?.filename) && file.type === 'output');

async function download({ filename, subfolder = '', type }: SavedFile): Promise<OutputFile> {
  const response = await request(`/view?${new URLSearchParams({ filename, subfolder, type })}`);
  return { name: filename, data: Buffer.from(await response.arrayBuffer()) };
}

/**
 * Listens to the engine's WebSocket for progress and preview pictures.
 * The job itself never depends on it: without a connection only the progress bar stands still.
 */
class ProgressListener {
  #socket: WebSocket | null = null;
  #promptId: string | null = null;
  readonly #options: RunOptions;

  constructor(options: RunOptions) {
    this.#options = options;
  }

  async connect(): Promise<void> {
    const socket = new WebSocket(
      `${config.comfy.url.replace(/^http/, 'ws')}/ws?clientId=${CLIENT_ID}`,
    );
    socket.binaryType = 'arraybuffer';
    socket.onmessage = ({ data }) =>
      typeof data === 'string' ? this.#onStatus(data) : this.#onPicture(Buffer.from(data));
    this.#socket = socket;
    await new Promise<void>(resolve => {
      socket.onopen = () => resolve();
      socket.onerror = () => resolve();
      setTimeout(resolve, 3000);
    });
  }

  follow(promptId: string): void {
    this.#promptId = promptId;
  }

  close(): void {
    this.#socket?.close();
  }

  #onStatus(json: string): void {
    const { type, data } = JSON.parse(json) as {
      type: string;
      data?: { node?: string; prompt_id?: string; value?: number; max?: number };
    };
    if (this.#promptId && data?.prompt_id && data.prompt_id !== this.#promptId) return;
    const step = this.#options.steps?.[data?.node ?? ''];
    if (!step) return;
    const [start, end, label] = step;
    if (type === 'executing') this.#options.onProgress?.(start, label);
    if (type === 'progress' && data?.max) {
      const fraction = (data.value ?? 0) / data.max;
      this.#options.onProgress?.(start + (end - start) * fraction, label);
    }
  }

  /** Binary messages start with two 32-bit numbers: the message type (1 is a preview) and the picture format (2 is PNG). */
  #onPicture(message: Buffer): void {
    if (!this.#promptId || message.length <= 8 || message.readUInt32BE(0) !== 1) return;
    const contentType = message.readUInt32BE(4) === 2 ? 'image/png' : 'image/jpeg';
    this.#options.onPreview?.(message.subarray(8), contentType);
  }
}
