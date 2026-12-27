import { type ReactNode, useEffect, useState } from 'react';
import type { Job, JobType } from '../../../shared/types.ts';
import { CheckIcon } from '../components/icons.tsx';
import { t, translateServerText } from '../lib/i18n.ts';
import { isWaiting, overallProgress } from '../lib/jobs.ts';
import { useStore } from '../lib/store.ts';
import { explainStep } from './explanations.ts';

/** Seconds, used until this PC has finished a job of the same type. */
const TYPICAL_SECONDS: Record<JobType, number> = {
  image: 50,
  concept: 60,
  redraw: 45,
  model: 260,
  full: 320,
  repair: 300,
  finish: 45,
};
const REMEMBERED_JOBS = 7;
const SHOWN_STEPS = 4;

/** What is happening now, what is done and how much is left. The children are its buttons. */
export function JobStory({ job, children }: { job: Job; children?: ReactNode }) {
  const now = useClock();
  const estimate = useEstimate(job.type);
  const elapsed = job.startedAt ? (now - Date.parse(job.startedAt)) / 1000 : 0;
  const explanation = explainStep(job.step, job.progress);

  let timeLeft = '';
  if (job.startedAt && !isWaiting(job.step)) {
    const secondsLeft = estimate - secondsWorked(job, now);
    timeLeft =
      secondsLeft > 0
        ? t('about {time} left', { time: formatEstimate(secondsLeft) })
        : t('almost done');
  }

  return (
    <>
      <ol className="finished-steps" aria-label={t('Finished steps')}>
        {finishedSteps(job, now).map(({ step, seconds }) => (
          <li key={step}>
            <CheckIcon size={14} />
            {toPastTense(translateServerText(step))}
            <small>{formatDuration(seconds)}</small>
          </li>
        ))}
      </ol>
      <div className="job-story">
        <div className="job-now">
          <div aria-live="polite">
            <b key={job.step}>{translateServerText(job.step)}</b>
            <p key={explanation}>{t(explanation)}</p>
          </div>
          {children}
        </div>
        <progress value={overallProgress(job)} max={1} aria-label={t('Progress')} />
        <p className="job-timing">
          <span>
            {job.startedAt ? t('{time} elapsed', { time: formatDuration(elapsed) }) : t('Queued')}
          </span>
          <span>{timeLeft}</span>
        </p>
      </div>
    </>
  );
}

function useClock(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Median working time of the latest jobs of this type, in seconds. */
function useEstimate(type: JobType): number {
  const jobs = useStore(state => state.jobs);
  const durations = jobs
    .filter(job => job.type === type && job.status === 'done')
    .flatMap(job => (job.endedAt ? [secondsWorked(job, Date.parse(job.endedAt))] : []))
    .slice(0, REMEMBERED_JOBS)
    .sort((a, b) => a - b);
  return durations[Math.floor(durations.length / 2)] ?? TYPICAL_SECONDS[type];
}

interface Step {
  step: string;
  seconds: number;
}

/** The steps so far and how long each one took. The last one lasts until `end`. */
function measureSteps(job: Job, end: number): Step[] {
  const starts = Object.entries(job.times ?? {}).sort((a, b) => a[1] - b[1]);
  return starts.map(([step, start], index) => ({
    step,
    seconds: ((starts[index + 1]?.[1] ?? end) - start) / 1000,
  }));
}

/** Without the time a job waited for others, which says nothing about how long it takes. */
const secondsWorked = (job: Job, end: number): number =>
  measureSteps(job, end)
    .filter(({ step }) => !isWaiting(step))
    .reduce((sum, { seconds }) => sum + seconds, 0);

const finishedSteps = (job: Job, now: number): Step[] =>
  measureSteps(job, now)
    .filter(({ step }) => step !== job.step && !isWaiting(step))
    .slice(-SHOWN_STEPS);

/** Turkish steps end in "-iyor" while they run: "Çiziliyor" becomes "Çizildi". */
const toPastTense = (step: string): string => step.replace(/([ıiuü])yor/, 'd$1');

function formatDuration(seconds: number): string {
  if (seconds < 60) return t('{n} s', { n: Math.max(1, Math.round(seconds)) });
  return t('{m} min {n} s', { m: Math.floor(seconds / 60), n: Math.round(seconds % 60) });
}

function formatEstimate(seconds: number): string {
  if (seconds < 75) return t('{n} s', { n: Math.max(5, Math.ceil(seconds / 5) * 5) });
  return t('{n} min', { n: Math.round(seconds / 60) });
}
