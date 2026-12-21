import 'server-only';
import { NotAllowed, type ProjectView } from '@uim/auth';
import { getJob, type JobRow } from '@uim/store';
import { machine } from './server';

export const JOB_ID = /^\d{8}-\d{6}-[a-z0-9]{1,6}$/;
export const FINISHED = ['done', 'stopped', 'cancelled', 'failed'];

export interface JobView {
  job: JobRow & { position: number | null; userId: number | null };
  project: ProjectView;
  /** The requester, or a repo admin. */
  canCancel: boolean;
}

/**
 * The job, if this user may see it: anyone who can read its repo. Otherwise null ("not found"), so nobody
 * learns which jobs exist.
 */
export async function jobForUser(userId: number, id: string): Promise<JobView | null> {
  if (!JOB_ID.test(id)) return null;
  const m = machine();
  const job = await getJob(m.sql, id);
  if (!job) return null;
  let project: ProjectView;
  try {
    project = await m.access.project(userId, job.projectId);
  } catch (e) {
    if (e instanceof NotAllowed) return null;
    throw e;
  }
  const [row] = await m.sql<Array<{ userId: number | null }>>`
    SELECT user_id::int AS "userId" FROM jobs WHERE id = ${id}`;
  const owner = row?.userId ?? null;
  return {
    job: { ...job, userId: owner },
    project,
    canCancel: owner === userId || project.permission === 'admin',
  };
}

/** At most this many of one user's jobs wait or run at once (stops double clicks and runaway loops). */
export const OPEN_JOBS_PER_USER = 5;

export async function openJobs(userId: number): Promise<number> {
  const [row] = await machine().sql<Array<{ n: number }>>`
    SELECT count(*)::int AS n FROM jobs
    WHERE user_id = ${userId} AND status IN ('queued', 'running', 'cancel_requested')`;
  return row?.n ?? 0;
}
