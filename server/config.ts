/** Settings: config.default.json, overridden by config.local.json, which belongs to this PC and stays out of git. */
import fs from 'node:fs';
import path from 'node:path';
import type { Quality, WriterId } from '../shared/types.ts';

export interface Config {
  port: number;
  lan: boolean;
  lanKey?: string;
  dataDir: string;
  writer: {
    use: WriterId;
    claude: {
      command: string[];
      model: string;
      /** Tried when `command` fails, for example because its quota is used up. */
      fallback?: string[];
      /** Model that writes shape scripts. */
      repairModel?: string;
    };
    local: { url: string; model: string; keyFile: string };
  };
  comfy: {
    url: string;
    python: string;
    dir: string;
    modelDirs: string[];
    args: string[];
    stopAfterMinutes: number;
  };
  blender: string;
  models: {
    image: string;
    imageText: string;
    imageVae: string;
    shape: string;
    shapeAlt: string;
    background: string;
  };
  quality: Quality;
  projects: string[];
}

export type DeepPartial<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;

type Json = Record<string, unknown>;

export const ROOT = path.resolve(import.meta.dirname, '..');
export const VERSION: string = readJson(path.join(ROOT, 'package.json')).version as string;

const DEFAULT_FILE = path.join(ROOT, 'config.default.json');
const LOCAL_FILE = process.env.KILDEN_CONFIG || path.join(ROOT, 'config.local.json');

export let config = load();

/** Turns a path from the settings into an absolute one; relative paths start at the repo. */
export const resolvePath = (file: string) => path.resolve(ROOT, file);
export const dataDir = () => resolvePath(config.dataDir);
export const dataPath = (...parts: string[]) => path.join(dataDir(), ...parts);
export const libraryDir = () => dataPath('library');

/** Merges the patch into config.local.json and applies it at once. */
export function saveConfig(patch: DeepPartial<Config>): Config {
  writeJson(LOCAL_FILE, merge(readJson(LOCAL_FILE), patch as Json), 2);
  config = load();
  return config;
}

/** Writes to a temporary file first, so a crash never leaves half a file behind. */
export function writeJson(file: string, value: unknown, indent?: number): void {
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(value, null, indent));
  fs.renameSync(temporary, file);
}

function load(): Config {
  return merge(readJson(DEFAULT_FILE), readJson(LOCAL_FILE)) as unknown as Config;
}

function readJson(file: string): Json {
  try {
    // Notepad and PowerShell like to put a byte order mark at the start.
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw new Error(`Could not read ${file}: ${(error as Error).message}`);
  }
}

/** Merges objects key by key; arrays and plain values are replaced whole. */
function merge(base: Json, patch: Json): Json {
  const merged = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    const current = merged[key];
    merged[key] = isObject(value) && isObject(current) ? merge(current, value) : value;
  }
  return merged;
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
