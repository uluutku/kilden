/** Fixes a broken model: either generates it again, or has Claude rebuild it from simple shapes. */
import fs from 'node:fs';
import path from 'node:path';
import type { Asset, RepairMethod, Review, ShapeEngine } from '../../shared/types.ts';
import { config } from '../config.ts';
import { hasModel } from '../engines/comfy.ts';
import { randomSeed } from '../engines/graphs.ts';
import { assetDir, patch } from '../library/library.ts';
import { usesClaude } from '../writer/claude.ts';
import {
  PASSING_SCORE,
  reviewModel,
  type ShapeScriptAttempt,
  writeShapeScript,
} from '../writer/reviewer.ts';
import { finish, finishShapeScript } from './finishing.ts';
import type { JobRun } from './job-run.ts';
import { buildModel } from './modelling.ts';

const SCRIPT_ROUNDS = 3;
const TRIES_REMEMBERED = 8;

/** `auto` tries both methods, keeps the best result, and goes back to the old model if neither is better. */
export async function repair(run: JobRun): Promise<void> {
  const { asset } = run;
  const mode = run.options.repair ?? 'auto';
  run.repairing = true;
  await reviewIfUnknown(run);

  const methods = chooseMethods(asset, mode);
  let best = asset.files.glb ? takeSnapshot(asset, 'original') : null;
  let bestScore = best ? (asset.check?.score ?? -1) : -1;
  let improved = false;

  for (const [index, method] of methods.entries()) {
    const isLast = index === methods.length - 1;
    run.update({ progress: index / methods.length });
    try {
      if (method === 'seed') {
        await regenerate(run);
      } else {
        await modelWithCode(run, progress =>
          run.update({ progress: (index + progress) / methods.length }),
        );
      }
      const review = await reviewAttempt(run);
      const tries = [...(asset.tries ?? []), { way: method, score: review.score }];
      patch(asset.id, { check: review, tries: tries.slice(-TRIES_REMEMBERED) });

      // Someone who asked for one method gets its result, even if the reviewer liked the old one more.
      if (review.score > bestScore || mode !== 'auto') {
        improved = true;
        bestScore = review.score;
        if (review.score >= PASSING_SCORE || isLast) break;
        best = takeSnapshot(asset, method);
      } else if (best) {
        restoreSnapshot(asset, best);
      }
    } catch (error) {
      if (best) restoreSnapshot(asset, best);
      if (run.cancelled || (isLast && !improved)) throw error;
      console.error(`Repairing ${asset.id} (${method}) failed:`, (error as Error).message);
    }
  }
  patch(asset.id, { status: 'ready' });
}

function chooseMethods(asset: Asset, mode: string): RepairMethod[] {
  if (mode === 'seed' || mode === 'code') return [mode];
  if (!usesClaude() || asset.kind === 'character') return ['seed'];
  return asset.check?.simple ? ['code', 'seed'] : ['seed', 'code'];
}

async function reviewIfUnknown(run: JobRun): Promise<void> {
  const { asset } = run;
  if (asset.check || !usesClaude() || !asset.files.turntable) return;
  try {
    patch(asset.id, { check: await reviewModel(asset, run.signal) });
  } catch (error) {
    if (run.cancelled) throw error;
    console.error(`Could not review ${asset.id}:`, (error as Error).message);
  }
}

async function reviewAttempt(run: JobRun): Promise<Review> {
  if (!usesClaude()) return { score: 10, problem: '' };
  return run.inLane('writer', 'repair', 'Waiting for the reviewer', () => {
    run.setStep('Checking the result');
    return reviewModel(run.asset, run.signal);
  });
}

/** Tries another seed, and the other 3D model when it is installed. */
async function regenerate(run: JobRun): Promise<void> {
  run.options.seed = randomSeed();
  run.options.engine = otherEngine();
  run.asset.byCode = false;
  await buildModel(run);
  await finish(run);
}

function otherEngine(): ShapeEngine | undefined {
  if (config.quality.engine === 'trellis2') return 'pixal3d';
  return hasModel(config.models.shapeAlt) ? 'trellis2' : undefined;
}

/** Claude writes a script, sees the result, and gets a few rounds to improve it. */
async function modelWithCode(
  run: JobRun,
  reportProgress: (progress: number) => void,
): Promise<void> {
  let previous: ShapeScriptAttempt | undefined;
  let working: string | null = null;

  for (let round = 0; round < SCRIPT_ROUNDS; round++) {
    reportProgress(round / SCRIPT_ROUNDS);
    let script: string | null;
    try {
      script = await run.inLane('writer', 'repair', 'Waiting for the modeller', () => {
        run.setStep(round ? `Fixing the model (round ${round + 1})` : 'Modelling with code');
        return writeShapeScript(run.asset, run.signal, previous);
      });
    } catch (error) {
      if (run.cancelled || !working) throw error;
      console.error(`Improving ${run.asset.id} stopped early:`, (error as Error).message);
      break;
    }
    if (!script) break;
    try {
      await finishShapeScript(run, script);
      working = script;
      previous = { code: script };
    } catch (error) {
      if (run.cancelled) throw error;
      previous = { code: script, error: (error as Error).message.slice(0, 500) };
    }
  }

  if (!working) {
    throw new Error(`Modelling with code failed: ${previous?.error ?? 'no script was produced'}`);
  }
}

type SnapshotState = Pick<
  Asset,
  'files' | 'stats' | 'rigged' | 'clips' | 'warning' | 'matte' | 'byCode' | 'check'
>;

interface Snapshot {
  dir: string;
  state: SnapshotState;
}

/** Copies the finished files aside, so that an attempt that turns out worse can be undone. */
function takeSnapshot(asset: Asset, name: string): Snapshot {
  const source = assetDir(asset.id);
  const dir = path.join(source, 'previous', name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const file of Object.values(asset.files)) {
    if (file && fs.existsSync(path.join(source, file))) {
      fs.copyFileSync(path.join(source, file), path.join(dir, file));
    }
  }
  const { files, stats, rigged, clips, warning, matte, byCode, check } = asset;
  return {
    dir,
    state: structuredClone({ files, stats, rigged, clips, warning, matte, byCode, check }),
  };
}

function restoreSnapshot(asset: Asset, { dir, state }: Snapshot): void {
  for (const file of fs.readdirSync(dir)) {
    fs.copyFileSync(path.join(dir, file), path.join(assetDir(asset.id), file));
  }
  patch(asset.id, { ...structuredClone(state), version: (asset.version ?? 0) + 1 });
}
