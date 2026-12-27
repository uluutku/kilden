/** Turns a raw model or a shape script into game-ready files, with Blender. */
import fs from 'node:fs';
import path from 'node:path';
import type { Asset, AssetFiles, AssetStats } from '../../shared/types.ts';
import { KINDS } from '../catalog/kinds.ts';
import { getStyle } from '../catalog/styles.ts';
import { ROOT } from '../config.ts';
import { type BlenderScript, runBlender } from '../engines/blender.ts';
import { outputNames, SHAPE_SCRIPT } from '../library/asset-files.ts';
import { assetDir, assetFile, patch } from '../library/library.ts';
import type { JobRun } from './job-run.ts';

const IDLE_CLIP = 'Idle';

interface RigResult {
  clips: string[];
  tpose: boolean;
  /** Vertices whose weights could not be computed. */
  nan: number;
}

type RunScript = <Result>(script: BlenderScript, args: (string | number)[]) => Promise<Result>;

/** Prepares the asset's files again, whichever way its model was made. */
export async function finish(run: JobRun): Promise<void> {
  const { asset } = run;
  if (!asset.byCode) return finishRawModel(run);
  return finishShapeScript(run, fs.readFileSync(assetFile(asset, SHAPE_SCRIPT), 'utf8'));
}

/** Cleans up the raw model, rigs it if it is a character, and renders its preview. */
async function finishRawModel(run: JobRun): Promise<void> {
  const { asset } = run;
  if (!asset.files.raw || !asset.chosen) throw new Error('There is no raw model');
  const raw = assetFile(asset, asset.files.raw);
  const design = assetFile(asset, asset.chosen);
  const height = getHeight(asset);
  const isCharacter = asset.kind === 'character';
  const { matte } = getStyle(asset.style);
  const names = outputNames(asset.id);

  await inBlender(run, async (dir, runScript) => {
    run.setStep('Cleaning up', 0.05);
    const stats = await runScript<AssetStats>('finish.py', [
      ...[raw, design, dir, asset.id, height],
      ...['--turn', asset.turn ?? 0],
      ...(isCharacter ? ['--keep-pose'] : []),
      ...(matte ? [] : ['--keep-colors']),
    ]);

    const rig = isCharacter ? await rigCharacter(run, dir, height, runScript) : null;
    const preview = await renderPreview(
      run,
      dir,
      rig?.result ? names.rigGlb : names.glb,
      runScript,
    );

    // Only what Blender really wrote: not every model has a normal map, and rigging can fail.
    const written = Object.entries(names).filter(([, file]) => fs.existsSync(path.join(dir, file)));
    return {
      files: { raw: asset.files.raw, ...Object.fromEntries(written) },
      stats: { ...stats, ...preview },
      height,
      rigged: Boolean(rig?.result),
      clips: rig?.result?.clips ?? [],
      warning: rig?.warning ?? null,
      matte,
      byCode: false,
    };
  });
}

/** Builds a model from a shape script and keeps the script as model.py. */
export async function finishShapeScript(run: JobRun, script: string): Promise<void> {
  const { asset } = run;
  const height = getHeight(asset);
  const { glb, fbx, color, metal, poster, turntable } = outputNames(asset.id);

  await inBlender(run, async (dir, runScript) => {
    const scriptFile = path.join(dir, SHAPE_SCRIPT);
    fs.writeFileSync(scriptFile, script);
    run.setStep('Assembling the parts');
    const stats = await runScript<AssetStats>('build.py', [
      ...[scriptFile, dir, asset.id, height],
      ...['--turn', asset.turn ?? 0],
    ]);
    const preview = await renderPreview(run, dir, glb, runScript);
    return {
      files: { raw: asset.files.raw, glb, fbx, color, metal, poster, turntable },
      stats: { ...stats, ...preview },
      height,
      rigged: false,
      clips: [],
      warning: null,
      matte: false,
      byCode: true,
    };
  });
}

/**
 * Runs the work in a temporary folder and moves the files into the asset only once everything
 * succeeded, so a failure leaves the previous version untouched.
 */
function inBlender(
  run: JobRun,
  work: (dir: string, runScript: RunScript) => Promise<Partial<Asset> & { files: AssetFiles }>,
): Promise<void> {
  const { asset } = run;
  const target = assetDir(asset.id);
  const dir = path.join(target, 'pending');
  return run.inLane('blender', 'finish', 'Waiting for Blender', async () => {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir);
    try {
      const changes = await work(dir, (script, args) => runBlender(script, args, run.signal));
      for (const file of fs.readdirSync(dir)) {
        if (file.endsWith('.fbx')) scrubPaths(path.join(dir, file), [dir, target]);
        fs.renameSync(path.join(dir, file), path.join(target, file));
      }
      patch(asset.id, { ...changes, version: (asset.version ?? 0) + 1, status: 'ready' });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}

/** A character whose skeleton does not fit is still a usable model, so failing here is only a warning. */
async function rigCharacter(
  run: JobRun,
  dir: string,
  height: number,
  runScript: RunScript,
): Promise<{ result?: RigResult; warning?: string }> {
  const { id, skirt } = run.asset;
  const names = outputNames(id);
  run.setStep('Rigging the skeleton', 0.45);
  try {
    const result = await runScript<RigResult>('rig.py', [
      ...[dir, id, path.join(ROOT, 'rig'), height],
      ...(skirt ? ['--skirt'] : []),
    ]);
    if (result.nan) throw new Error('the weights are broken');
    if (result.tpose) return { result };
    return {
      result,
      warning: 'The arms are not in a T-pose, so the animations may look wrong.',
    };
  } catch (error) {
    if (run.cancelled) throw error;
    for (const file of [names.rigGlb, names.rigFbx])
      fs.rmSync(path.join(dir, file), { force: true });
    return { warning: `Could not rig the skeleton: ${(error as Error).message}` };
  }
}

function renderPreview(run: JobRun, dir: string, model: string, runScript: RunScript) {
  run.setStep('Rendering the preview', 0.75);
  const clip = model.endsWith('_rig.glb') ? ['--clip', IDLE_CLIP] : [];
  return runScript<Pick<AssetStats, 'fill' | 'ground'>>('turntable.py', [
    ...[path.join(dir, model), dir],
    ...clip,
  ]);
}

const getHeight = (asset: Asset): number => asset.height || KINDS[asset.kind].height || 1;

/**
 * Blender writes the full path of the textures into the FBX, which would tell anyone who gets the
 * file how the folders on this PC are named. Each path is overwritten with "./" at the same length,
 * because the format stores offsets that must not move.
 */
export function scrubPaths(file: string, folders: string[]): void {
  const content = fs.readFileSync(file);
  const filler = Buffer.from(`.${path.sep}`);
  for (const folder of folders) {
    const prefix = Buffer.from(folder + path.sep);
    const oddByte = prefix.length % 2;
    for (let at = content.indexOf(prefix); at >= 0; at = content.indexOf(prefix, at + 1)) {
      if (oddByte) content.write('.', at);
      content.fill(filler, at + oddByte, at + prefix.length);
    }
  }
  fs.writeFileSync(file, content);
}
