import type { JobRow } from '@uim/store';

/** What the progress page shows about a job's state; the same shape on first load and in live events. */
export interface JobStatusView {
  status: string;
  step: string | null;
  reason: string | null;
  position: number | null;
  prUrl: string | null;
}

export function statusOf(job: JobRow & { position: number | null }): JobStatusView {
  const pr = job.result?.prUrl;
  return {
    status: job.status,
    step: job.step,
    reason: job.reason,
    position: job.status === 'queued' ? job.position : null,
    // Only real web links: a local test job's "PR" is a file on the worker.
    prUrl: pr && /^https:\/\//.test(pr) ? pr : null,
  };
}
