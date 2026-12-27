import { type OrbState, ThinkingOrb } from 'thinking-orbs';
import type { Job, Stage } from '../../../shared/types.ts';
import { isWaiting } from '../lib/jobs.ts';

const ORB_STATES: Record<Stage, OrbState> = {
  write: 'composing',
  draw: 'weaving',
  model: 'shaping',
  finish: 'solving',
  check: 'composing',
  repair: 'shaping',
};

/** A small animation that shows what kind of work a job is doing. */
export function JobOrb({ job, size }: { job: Job; size: 20 | 32 | 64 }) {
  const state = job.stage ? ORB_STATES[job.stage] : 'working';
  return (
    <ThinkingOrb
      size={size}
      theme="dark"
      state={isWaiting(job.step) ? 'breathing' : state}
      aria-hidden
    />
  );
}
