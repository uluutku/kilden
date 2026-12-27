import type { Asset, Job, RepairMethod, ShapeEngine, Stage } from '../../shared/types.ts';
import * as library from '../library/library.ts';
import { type LaneName, lanes } from './lane.ts';
import { updateJob } from './store.ts';

const PROGRESS_INTERVAL_MS = 250;

export type RepairMode = 'auto' | RepairMethod;

export interface JobOptions {
  variants?: number;
  seed?: number;
  engine?: ShapeEngine;
  repair?: RepairMode;
}

/** One running job: what the stages share, and how they report back. */
export class JobRun {
  readonly job: Job;
  readonly signal: AbortSignal;
  readonly options: JobOptions;
  /** A repair runs other stages inside it. They then leave the stage and the progress bar to the repair. */
  repairing = false;
  #lastReport = 0;

  constructor(job: Job, options: JobOptions, signal: AbortSignal) {
    this.job = job;
    this.options = options;
    this.signal = signal;
  }

  get asset(): Asset {
    const asset = library.get(this.job.assetId);
    if (!asset) throw new Error('The asset was deleted');
    return asset;
  }

  get cancelled(): boolean {
    return this.signal.aborted;
  }

  update(changes: Partial<Job>): void {
    updateJob(this.job, changes);
  }

  setStep(step: string, progress?: number): void {
    this.update({ step, ...(progress !== undefined && !this.repairing && { progress }) });
  }

  /** Waits for a free lane, then runs the task there. */
  inLane<Result>(
    lane: LaneName,
    stage: Stage,
    waitingStep: string,
    task: () => Promise<Result>,
  ): Promise<Result> {
    this.update({ stage: this.repairing ? 'repair' : stage });
    this.setStep(waitingStep, 0);
    return lanes[lane].run(this.signal, () => {
      this.update({
        status: 'running',
        startedAt: this.job.startedAt ?? new Date().toISOString(),
      });
      return task();
    });
  }

  /** For progress that arrives many times a second: only passes on what a person could notice. */
  readonly reportProgress = (progress: number, step: string): void => {
    const now = Date.now();
    if (step === this.job.step && now - this.#lastReport < PROGRESS_INTERVAL_MS) return;
    this.#lastReport = now;
    this.setStep(step, Math.min(1, progress));
  };
}
