import type { Job } from '../../../shared/types.ts';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { attempt } from '../lib/store.ts';

export const cancelJob = (job: Job, message: string) =>
  attempt(api(`jobs/${job.id}/cancel`, {}), message);

export const StopButton = ({ job }: { job: Job }) => (
  <button type="button" className="button" onClick={() => cancelJob(job, t('Stopped'))}>
    {t('Stop')}
  </button>
);
