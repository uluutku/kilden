/** Starts jobs, runs them stage by stage, and cleans up after the ones that did not finish. */
import { randomUUID } from 'node:crypto';
import type { Asset, Job, JobType, Stage } from '../../shared/types.ts';
import * as library from '../library/library.ts';
import { type JobOptions, JobRun } from './job-run.ts';
import { stages } from './stages.ts';
import { addJob, clearPreview, loadJobs, updateJob } from './store.ts';

const PLANS: Record<JobType, Stage[]> = {
  full: ['write', 'draw', 'model', 'finish', 'check'],
  concept: ['write', 'draw'],
  image: ['write', 'draw'],
  redraw: ['draw'],
  model: ['model', 'finish', 'check'],
  finish: ['finish'],
  repair: ['repair'],
};

const running = new Map<string, AbortController>();

/** Marks jobs that were cut off when the studio last closed as failed. */
export function resumeAfterRestart(): void {
  for (const job of loadJobs()) {
    updateJob(job, {
      status: 'error',
      error: 'Interrupted when the studio closed.',
      endedAt: new Date().toISOString(),
    });
    settleAsset(job.assetId);
  }
}

/** Puts a job in the queue and returns at once. */
export function startJob(type: JobType, asset: Asset, options: JobOptions = {}): Job {
  const job: Job = {
    id: randomUUID().slice(0, 8),
    type,
    assetId: asset.id,
    title: asset.title,
    plan: [...PLANS[type]],
    stage: null,
    status: 'queued',
    step: 'Queued',
    progress: 0,
    createdAt: new Date().toISOString(),
  };
  const controller = new AbortController();
  running.set(job.id, controller);
  if (asset.status !== 'working') library.patch(asset.id, { status: 'working' });
  addJob(job);
  void execute(new JobRun(job, { ...options }, controller.signal));
  return job;
}

export function cancelJob(id: string): boolean {
  const controller = running.get(id);
  controller?.abort();
  return controller !== undefined;
}

async function execute(run: JobRun): Promise<void> {
  const { job } = run;
  try {
    // By index, because stages may replace the plan or add to it.
    for (let index = 0; ; index++) {
      const stage = job.plan[index];
      if (!stage) break;
      await stages[stage](run);
    }
    run.update({ status: 'done', step: 'Done', progress: 1 });
  } catch (error) {
    if (run.cancelled) {
      run.update({ status: 'cancelled', step: 'Cancelled' });
    } else {
      console.error(new Date().toISOString(), job.assetId, (error as Error).stack);
      run.update({ status: 'error', step: 'Stopped', error: (error as Error).message });
    }
    settleAsset(job.assetId);
  } finally {
    running.delete(job.id);
    clearPreview(job.id);
    run.update({ endedAt: new Date().toISOString() });
  }
}

/** Gives an asset whose job did not finish the status that fits what it already has. */
function settleAsset(id: string): void {
  const asset = library.get(id);
  if (asset?.status !== 'working') return;
  const isFinished = asset.files.glb || asset.files.image;
  library.patch(id, {
    status: isFinished ? 'ready' : asset.concepts.length ? 'choose' : 'failed',
  });
}
