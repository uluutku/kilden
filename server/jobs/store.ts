/** The list of jobs, kept in data/jobs.json so it survives a restart. */
import fs from 'node:fs';
import type { Job } from '../../shared/types.ts';
import { dataPath, writeJson } from '../config.ts';
import { events } from '../library/library.ts';

const MAX_JOBS = 200;
const SAVE_DELAY_MS = 400;

const jobs = new Map<string, Job>();
const previews = new Map<string, { data: Buffer; contentType: string }>();
let saveTimer: NodeJS.Timeout | null = null;

const jobsFile = () => dataPath('jobs.json');

export const isActive = (job: Job): boolean => job.status === 'queued' || job.status === 'running';

export const getJob = (id: string): Job | undefined => jobs.get(id);

/** Newest first. */
export const listJobs = (): Job[] =>
  [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

export const countActive = (): number => listJobs().filter(isActive).length;

export const hasActiveJob = (assetId: string): boolean =>
  listJobs().some(job => job.assetId === assetId && isActive(job));

export function addJob(job: Job): void {
  jobs.set(job.id, job);
  updateJob(job, {});
}

/** Changes a job, tells the web app and saves the list a moment later. */
export function updateJob(job: Job, changes: Partial<Job>): void {
  if (changes.step && changes.step !== job.step) {
    job.times ??= {};
    job.times[changes.step] ??= Date.now();
  }
  Object.assign(job, changes);
  events.emit('job', job);
  saveTimer ??= setTimeout(saveJobs, SAVE_DELAY_MS);
}

/** Reads the saved jobs and returns the ones that were cut off when the studio closed. */
export function loadJobs(): Job[] {
  if (!fs.existsSync(jobsFile())) return [];
  try {
    for (const job of JSON.parse(fs.readFileSync(jobsFile(), 'utf8')) as Job[]) {
      jobs.set(job.id, job);
    }
  } catch (error) {
    console.error('Could not read jobs.json:', (error as Error).message);
  }
  return listJobs().filter(isActive);
}

/** The picture as it is being drawn. Only kept in memory, and only while the job runs. */
export const getPreview = (jobId: string) => previews.get(jobId);

export function setPreview(job: Job, data: Buffer, contentType: string): void {
  previews.set(job.id, { data, contentType });
  // Goes out with the next progress update.
  job.previewVersion = (job.previewVersion ?? 0) + 1;
}

export const clearPreview = (jobId: string): boolean => previews.delete(jobId);

/** Writes the list now, if a change is still waiting to be saved. */
export function saveJobs(): void {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  const recent = listJobs();
  for (const job of recent.splice(MAX_JOBS)) jobs.delete(job.id);
  writeJson(jobsFile(), recent);
}
