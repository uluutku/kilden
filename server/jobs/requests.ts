/** What a user can ask for. Checks the request, prepares the asset and starts the job. */
import fs from 'node:fs';
import path from 'node:path';
import type {
  Asset,
  GenerateRequest,
  JobStarted,
  JobType,
  KindId,
  ShapeEngine,
} from '../../shared/types.ts';
import { isKind, KINDS } from '../catalog/kinds.ts';
import { type ResolvedPicks, resolvePicks } from '../catalog/options.ts';
import { getStyle } from '../catalog/styles.ts';
import { designName, photoName, referenceName, SHAPE_SCRIPT } from '../library/asset-files.ts';
import * as library from '../library/library.ts';
import { usesClaude } from '../writer/claude.ts';
import type { JobOptions, RepairMode } from './job-run.ts';
import { startJob } from './queue.ts';
import { hasActiveJob } from './store.ts';

const MAX_PHOTOS = 8;
const MAX_VARIANTS = 6;
const HEIGHT_RANGE = [0.02, 100] as const;
const FACES_RANGE = [1000, 200_000] as const;
const SAME_OUTFIT =
  'The person wears the same outfit as in the photos, simplified into a few clean shapes, with shoes.';

interface Picture {
  extension: string;
  data: Buffer;
}

export function generate(request: GenerateRequest): JobStarted {
  const { mode = 'text' } = request;
  const text = String(request.text ?? '').trim();
  const photos = collectPhotos(request);
  // The writer can only choose the kind when it writes the prompt from a description.
  const autoKind = request.kind === 'auto' && mode !== 'convert' && !request.raw && !request.prompt;
  const kind = isKind(request.kind) ? request.kind : 'prop';
  const { is3d } = KINDS[kind];

  if (photos.length && kind !== 'character') {
    throw new Error('Photos of a person can only be used for characters');
  }
  if (mode !== 'convert' && !text && !request.prompt && !photos.length) {
    throw new Error('Describe what to make');
  }
  if (mode !== 'text' && !request.image) throw new Error('The picture is missing');
  if (mode === 'convert' && !is3d) {
    throw new Error('For picture to 3D, choose prop, building or character');
  }
  const image = request.image ? decodePicture(request.image) : null;

  const choices = autoKind ? null : resolvePicks(kind, request.picks);
  const asset = library.create({
    title: request.title || defaultTitle(text, photos.length > 0),
    titleLocked: Boolean(request.title),
    kind,
    style: getStyle(request.style).id,
    text,
    prompt: initialPrompt(request, text, choices, photos.length > 0),
    tags: request.tags ?? [],
    ...(autoKind && { autoKind }),
    ...describeChoices(choices),
    ...sizeOverrides(request),
  });
  if (photos.length) savePhotos(asset, photos);
  if (image) saveImage(asset, image, mode);
  library.save(asset);

  const type = chooseJobType(kind, mode, request.auto !== false);
  const variants = type === 'full' ? 1 : clampVariants(request.variants, 1);
  return { asset, job: startJob(type, asset, { variants, ...modelOptions(request) }) };
}

/** Chooses a design. For 3D kinds this starts the model. */
export function pickConcept(
  id: string,
  concept: string,
  options: { seed?: number; engine?: ShapeEngine } = {},
): JobStarted {
  const asset = getIdleAsset(id);
  if (!asset.concepts.some(({ file }) => file === concept)) {
    throw new Error(`No such design: ${concept}`);
  }
  library.patch(id, { chosen: concept });
  if (KINDS[asset.kind].is3d) {
    return { asset, job: startJob('model', asset, modelOptions(options)) };
  }
  library.patch(id, { files: { ...asset.files, image: concept }, status: 'ready' });
  return { asset };
}

export function redraw(
  id: string,
  { prompt, variants }: { prompt?: string; variants?: number } = {},
): JobStarted {
  const asset = getIdleAsset(id);
  if (prompt) asset.prompt = String(prompt).slice(0, 2000);
  if (!asset.prompt) throw new Error('This asset has no prompt');
  return { asset, job: startJob('redraw', asset, { variants: clampVariants(variants, 2) }) };
}

/** Repairs a model with the given method, or builds it from the given shape script. */
export function repairAsset(
  id: string,
  { method = 'auto', script }: { method?: string; script?: string } = {},
): JobStarted {
  const asset = getIdleAsset(id);
  if (!KINDS[asset.kind].is3d) throw new Error('Repair only works on 3D models');
  if (!asset.chosen) throw new Error('Pick a design first');
  if (script) {
    fs.writeFileSync(library.assetFile(asset, SHAPE_SCRIPT), String(script));
    asset.byCode = true;
    return { asset, job: startJob('finish', asset) };
  }
  if (!isRepairMode(method)) throw new Error('The method must be auto, seed or code');
  if (method === 'code' && !usesClaude()) {
    throw new Error('Modelling with code needs Claude as the prompt writer');
  }
  return { asset, job: startJob('repair', asset, { repair: method }) };
}

/** Prepares the files again with another height, heading or cloth setting. Does not need the GPU. */
export function refinish(
  id: string,
  { height, turn, skirt }: { height?: number; turn?: number; skirt?: boolean } = {},
): JobStarted {
  const asset = getIdleAsset(id);
  if (!asset.files.raw && !asset.byCode) throw new Error('There is no raw model');
  if (Number(height) > 0) asset.height = clamp(Number(height), ...HEIGHT_RANGE);
  if (turn !== undefined) asset.turn = Number(turn) || 0;
  if (skirt !== undefined) asset.skirt = Boolean(skirt);
  return { asset, job: startJob('finish', asset) };
}

function getIdleAsset(id: string): Asset {
  const asset = library.getOrThrow(id);
  if (hasActiveJob(id)) throw new Error('This asset already has a job running');
  return asset;
}

function collectPhotos({ from, images = [] }: GenerateRequest): Picture[] {
  if (!from) return images.slice(0, MAX_PHOTOS).map(decodePicture);
  const source = library.get(from);
  if (!source?.references?.length) throw new Error('This character has no saved photos');
  return source.references.map(file => ({
    extension: path.extname(file),
    data: fs.readFileSync(library.assetFile(source, file)),
  }));
}

function decodePicture(dataUrl: string): Picture {
  const [, type, data] = /^data:image\/(png|jpeg|webp);base64,(.+)$/s.exec(dataUrl) ?? [];
  if (!type || !data) throw new Error('The picture must be PNG, JPG or WebP');
  return {
    extension: type === 'jpeg' ? '.jpg' : `.${type}`,
    data: Buffer.from(data, 'base64'),
  };
}

function defaultTitle(text: string, isPerson: boolean): string {
  const firstWords = text.split(/\s+/).slice(0, 5).join(' ');
  return firstWords || (isPerson ? 'New character' : 'Model from picture');
}

/** Empty when the prompt writer still has to write it. */
function initialPrompt(
  { prompt, raw }: GenerateRequest,
  text: string,
  choices: ResolvedPicks | null,
  isPerson: boolean,
): string {
  if (prompt) return prompt;
  if (raw) return choices?.phrases.length ? `${text} It is ${choices.phrases.join(', ')}.` : text;
  return isPerson && !text ? SAME_OUTFIT : '';
}

function describeChoices(choices: ResolvedPicks | null): Partial<Asset> {
  if (!choices) return {};
  const { picks, phrases, size, height } = choices;
  return {
    ...(phrases.length && { picks, must: phrases }),
    ...(size && { size }),
    ...(height && { height }),
  };
}

function sizeOverrides({ height, faces, skirt }: GenerateRequest): Partial<Asset> {
  return {
    ...(Number(height) > 0 && { height: clamp(Number(height), ...HEIGHT_RANGE) }),
    ...(Number(faces) > 0 && { faces: clamp(Math.round(Number(faces)), ...FACES_RANGE) }),
    ...(skirt && { skirt: true }),
  };
}

function savePhotos(asset: Asset, photos: Picture[]): void {
  asset.references = photos.map(({ extension, data }, index) => {
    const file = photoName(index + 1, extension);
    fs.writeFileSync(library.assetFile(asset, file), data);
    return file;
  });
  asset.referenceUse = 'person';
}

function saveImage(
  asset: Asset,
  { extension, data }: Picture,
  mode: NonNullable<GenerateRequest['mode']>,
): void {
  const file = mode === 'convert' ? designName(1, extension) : referenceName(extension);
  fs.writeFileSync(library.assetFile(asset, file), data);
  if (mode === 'convert') {
    asset.concepts = [{ file, own: true }];
    asset.chosen = file;
  } else {
    asset.reference = file;
    asset.referenceUse = mode === 'redraw' ? 'subject' : 'style';
  }
}

function chooseJobType(kind: KindId, mode: string, auto: boolean): JobType {
  if (mode === 'convert') return 'model';
  if (!KINDS[kind].is3d) return 'image';
  return auto ? 'full' : 'concept';
}

const modelOptions = ({ seed, engine }: { seed?: number; engine?: ShapeEngine }): JobOptions => ({
  ...(seed && { seed: Number(seed) }),
  ...(engine && { engine }),
});

const isRepairMode = (method: string): method is RepairMode =>
  ['auto', 'seed', 'code'].includes(method);

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const clampVariants = (variants: unknown, fallback: number) =>
  clamp(Math.round(Number(variants) || fallback), 1, MAX_VARIANTS);
