import type { Job, Stage } from '../../../shared/types.ts';

/** Roughly how long each stage takes compared to the others. */
const STAGE_WEIGHTS: Record<Stage, number> = {
  write: 0.06,
  draw: 0.18,
  model: 0.62,
  finish: 0.1,
  check: 0.04,
  repair: 0.5,
};

export const isActive = (job: Job): boolean => job.status === 'queued' || job.status === 'running';

export const isWaiting = (step: string): boolean => /^(Waiting|Queued)/.test(step);

/** Progress of the whole job from 0 to 1. */
export function overallProgress(job: Job): number {
  const current = job.stage ? job.plan.indexOf(job.stage) : -1;
  let total = 0;
  let done = 0;
  for (const [index, stage] of job.plan.entries()) {
    const weight = STAGE_WEIGHTS[stage];
    total += weight;
    if (index < current) done += weight;
    if (index === current) done += weight * job.progress;
  }
  return total ? done / total : 0;
}
