/** The library. Each asset is a folder described by its asset.json, so it can be moved, copied and read by hand. */
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type { Asset, Job } from '../../shared/types.ts';
import { dataPath, libraryDir, ROOT, writeJson } from '../config.ts';
import { fold, slugify } from './text.ts';

interface StudioEvents {
  asset: [Asset];
  gone: [{ id: string }];
  job: [Job];
}

/** Everything the web app hears about live. */
export const events = new EventEmitter<StudioEvents>();
events.setMaxListeners(0);

const ID = '[a-z0-9][a-z0-9_-]{0,63}';
const VALID_ID = new RegExp(`^${ID}$`);
const TRASH_NAME = new RegExp(`^(${ID})-(\\d{13})$`);

const assets = new Map<string, Asset>();
let deleted: { id: string; at: number }[] = [];

export const isValidId = (id: string): boolean => VALID_ID.test(id);

export function assetDir(id: string): string {
  if (!isValidId(id)) throw new Error('Invalid asset name');
  return path.join(libraryDir(), id);
}

export const assetFile = (asset: Asset, file: string): string =>
  path.join(assetDir(asset.id), file);

/** Reads the library from disk and returns the number of assets. */
export function load(): number {
  const examples = path.join(ROOT, 'examples');
  // Only a first run gets the examples: once deleted, they stay gone.
  if (!fs.existsSync(libraryDir()) && fs.existsSync(examples)) {
    fs.cpSync(examples, libraryDir(), { recursive: true });
  }
  fs.mkdirSync(libraryDir(), { recursive: true });
  assets.clear();
  for (const entry of fs.readdirSync(libraryDir(), { withFileTypes: true })) {
    if (!entry.isDirectory() || !isValidId(entry.name)) continue;
    try {
      assets.set(entry.name, readAsset(entry.name));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      console.error(`Could not read ${entry.name}:`, (error as Error).message);
    }
  }
  return assets.size;
}

export const get = (id: string): Asset | undefined => assets.get(id);

export const all = (): Asset[] => [...assets.values()];

export function getOrThrow(id: string): Asset {
  const asset = assets.get(id);
  if (!asset) throw new Error(`No such asset: ${id}`);
  return asset;
}

export function save(asset: Asset): Asset {
  asset.updatedAt = new Date().toISOString();
  fs.mkdirSync(assetDir(asset.id), { recursive: true });
  writeJson(assetFile(asset, 'asset.json'), asset, 2);
  assets.set(asset.id, asset);
  events.emit('asset', asset);
  return asset;
}

/** Changes the asset in place, so code that already holds it sees the change. */
export const patch = (id: string, changes: Partial<Asset>): Asset =>
  save(Object.assign(getOrThrow(id), changes));

export function create(fields: Partial<Asset>): Asset {
  const title = fields.title ?? 'Untitled';
  return save({
    kind: 'prop',
    style: 'storybook',
    tags: [],
    text: '',
    prompt: '',
    concepts: [],
    files: {},
    stats: {},
    status: 'draft',
    favorite: false,
    createdAt: new Date().toISOString(),
    updatedAt: '',
    ...fields,
    title,
    id: fields.id ?? freeId(title),
  });
}

/** Moves the asset to data/trash/<id>-<time> and returns that folder. Nothing is ever deleted for good. */
export function trash(id: string): string {
  getOrThrow(id);
  fs.mkdirSync(dataPath('trash'), { recursive: true });
  const target = dataPath('trash', `${id}-${Date.now()}`);
  fs.renameSync(assetDir(id), target);
  assets.delete(id);
  deleted.push({ id, at: Date.now() });
  events.emit('gone', { id });
  return target;
}

/** Brings an asset back by the name of its folder in the trash. */
export function restore(name: string): Asset {
  const id = TRASH_NAME.exec(name)?.[1];
  const source = dataPath('trash', name);
  if (!id || !fs.existsSync(path.join(source, 'asset.json'))) {
    throw new Error('Not found in the trash');
  }
  const target = isTaken(id) ? freeId(id) : id;
  fs.renameSync(source, assetDir(target));
  deleted = deleted.filter(entry => entry.id !== target);
  return save(readAsset(target));
}

export const deletedSince = (time: number): string[] =>
  deleted.filter(entry => entry.at >= time).map(entry => entry.id);

export interface SearchQuery {
  q?: string;
  kind?: string;
  style?: string;
  status?: string;
  favorite?: boolean;
  rigged?: boolean;
  sort?: string;
  limit?: number;
  offset?: number;
}

const ORDER: Record<string, (a: Asset, b: Asset) => number> = {
  new: (a, b) => b.createdAt.localeCompare(a.createdAt),
  name: (a, b) => a.title.localeCompare(b.title, 'en'),
  height: (a, b) => (b.stats.height ?? 0) - (a.stats.height ?? 0),
  tris: (a, b) => (b.stats.tris ?? 0) - (a.stats.tris ?? 0),
};

/** Every word has to match somewhere; matches in the title and the tags come first. */
export function search(query: SearchQuery = {}): { total: number; items: Asset[] } {
  const words = fold(query.q).split(/\s+/).filter(Boolean);
  const matches: { asset: Asset; score: number }[] = [];
  for (const asset of assets.values()) {
    if (query.kind && asset.kind !== query.kind) continue;
    if (query.style && asset.style !== query.style) continue;
    if (query.status && asset.status !== query.status) continue;
    if (query.favorite && !asset.favorite) continue;
    if (query.rigged && !asset.rigged) continue;
    const score = scoreMatch(asset, words);
    if (score !== null) matches.push({ asset, score });
  }
  const order = ORDER[query.sort ?? 'new'] ?? (() => 0);
  matches.sort((a, b) => b.score - a.score || order(a.asset, b.asset));
  const { offset = 0, limit = 500 } = query;
  return {
    total: matches.length,
    items: matches.slice(offset, offset + limit).map(match => match.asset),
  };
}

/** Null when a word is missing. Without words everything matches equally. */
function scoreMatch(asset: Asset, words: string[]): number | null {
  if (!words.length) return 0;
  const title = fold(asset.title);
  const tags = fold(asset.tags.join(' '));
  const rest = fold([asset.id, asset.text, asset.prompt, asset.note].join(' '));
  let total = 0;
  for (const word of words) {
    if (title.startsWith(word)) total += 6;
    else if (title.includes(word)) total += 4;
    else if (tags.includes(word)) total += 3;
    else if (rest.includes(word)) total += 1;
    else return null;
  }
  return total;
}

function readAsset(id: string): Asset {
  return { ...JSON.parse(fs.readFileSync(path.join(assetDir(id), 'asset.json'), 'utf8')), id };
}

const isTaken = (id: string) => assets.has(id) || fs.existsSync(assetDir(id));

function freeId(title: string): string {
  const base = slugify(title);
  let id = base;
  for (let suffix = 2; isTaken(id); suffix++) id = `${base}-${suffix}`;
  return id;
}
