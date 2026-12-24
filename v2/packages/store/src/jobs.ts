import { randomBytes } from 'node:crypto';
import type { JobRequest, JobResult } from '@uim/core';
import type { Sql } from './db.ts';

export type JobStatus =
  'queued' | 'running' | 'cancel_requested' | 'done' | 'stopped' | 'cancelled' | 'failed';
export const FINISHED: readonly JobStatus[] = ['done', 'stopped', 'cancelled', 'failed'];

/** Channels for PostgreSQL LISTEN/NOTIFY: workers wake on new jobs, followers on new log lines. */
export const CHANNEL = {
  jobs: 'uim_jobs',
  cancel: 'uim_cancel',
  logs: 'uim_logs',
  claude: 'uim_claude',
} as const;

export interface JobRow {
  id: string;
  projectId: number;
  /** Who asked on the website. null for a job from the command line. */
  userId: number | null;
  /** Its frames, read by the requester's own Figma plugin. Empty for a job from the command line. */
  readIds: string[];
  requester: string;
  lockKey: string;
  request: JobRequest;
  status: JobStatus;
  step: string | null;
  reason: string | null;
  result: JobResult | null;
  costEstimateUsd: number | null;
  attempt: number;
  worker: string | null;
  notBefore: Date;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}

const COLUMNS = (sql: Sql) => sql`
  id, project_id::int AS "projectId", user_id::int AS "userId", read_ids AS "readIds", requester, lock_key AS "lockKey", request, status, step, reason, result,
  cost_estimate_usd::float AS "costEstimateUsd", attempt, worker, not_before AS "notBefore",
  created_at AS "createdAt", started_at AS "startedAt", finished_at AS "finishedAt"`;

/**
 * Only jobs pushing into the same existing branch must wait for each other. A job on a new branch pushes to
 * its own unique branch, so its lock key is its own id: it never waits.
 */
export function lockKeyFor(provider: string, req: JobRequest): string {
  return req.target.kind === 'existing-branch'
    ? `${provider}:${req.repo}:${req.target.branch}`
    : `job:${req.id}`;
}

/** A readable, sortable job id: `20261220-140509-a1b2c3`. */
export function newJobId(now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return `${stamp.slice(0, 8)}-${stamp.slice(8)}-${randomBytes(3).toString('hex')}`;
}

export async function enqueue(
  sql: Sql,
  job: {
    projectId: number;
    provider: string;
    request: JobRequest;
    userId?: number;
    readIds?: string[];
  },
): Promise<void> {
  const r = job.request;
  await sql`
    INSERT INTO jobs (id, project_id, requester, lock_key, request, status, user_id, read_ids)
    VALUES (${r.id}, ${job.projectId}, ${r.requester}, ${lockKeyFor(job.provider, r)}, ${sql.json(r as never)}, 'queued',
            ${job.userId ?? null}, ${job.readIds ?? []}::uuid[])`;
  await sql.notify(CHANNEL.jobs, r.id);
}

/**
 * Takes the oldest ready job, or null. Ready means: queued, its time has come, the machine is not paused, no
 * job with the same lock key is running, its design is read, and its person is not paused and has no other job running. Two workers
 * never get the same job (SKIP LOCKED), and the unique indexes on running jobs settle the rare race between two
 * jobs of the same branch or person.
 */
export async function takeNext(sql: Sql, worker: string): Promise<JobRow | null> {
  try {
    const [row] = await sql<JobRow[]>`
      UPDATE jobs SET status = 'running', worker = ${worker}, attempt = attempt + 1,
                      started_at = now(), heartbeat_at = now(), step = NULL
      WHERE id = (
        SELECT j.id FROM jobs j
        WHERE j.status = 'queued' AND j.not_before <= now()
          AND NOT EXISTS (SELECT 1 FROM machine_pause p WHERE p.until > now())
          AND NOT EXISTS (SELECT 1 FROM jobs r WHERE r.lock_key = j.lock_key AND r.status IN ('running', 'cancel_requested'))
          AND NOT EXISTS (SELECT 1 FROM jobs r WHERE r.user_id = j.user_id AND r.status IN ('running', 'cancel_requested'))
          AND NOT EXISTS (SELECT 1 FROM design_reads d WHERE d.id = ANY (j.read_ids) AND d.state <> 'done')
          AND NOT EXISTS (SELECT 1 FROM claude_accounts a WHERE a.user_id = j.user_id AND a.paused_until > now())
        ORDER BY j.created_at
        FOR UPDATE SKIP LOCKED
        LIMIT 1)
      RETURNING ${COLUMNS(sql)}`;
    return row ?? null;
  } catch (e) {
    if ((e as { code?: string }).code === '23505') return null; // the same branch or person was taken a moment ago
    throw e;
  }
}

/**
 * Says "still working". Returns the job's status, or null when this worker no longer owns the job (it was
 * given back to the queue after missed heartbeats, e.g. the PC slept): the worker must then drop it.
 */
export async function heartbeat(sql: Sql, id: string, worker: string): Promise<JobStatus | null> {
  const [row] = await sql<Array<{ status: JobStatus }>>`
    UPDATE jobs SET heartbeat_at = now() WHERE id = ${id} AND worker = ${worker} RETURNING status`;
  return row?.status ?? null;
}

const ownedBy = (sql: Sql, worker?: string) => (worker ? sql`AND worker = ${worker}` : sql``);

export async function setStep(sql: Sql, id: string, step: string): Promise<void> {
  await sql`UPDATE jobs SET step = ${step} WHERE id = ${id}`;
}

export async function finish(
  sql: Sql,
  id: string,
  status: Exclude<JobStatus, 'queued' | 'running' | 'cancel_requested'>,
  info: { reason?: string | null; result?: JobResult | null; costEstimateUsd?: number | null } = {},
  worker?: string,
): Promise<void> {
  await sql`
    UPDATE jobs SET status = ${status}, reason = ${info.reason ?? null},
      result = ${info.result ? sql.json(info.result as never) : null},
      cost_estimate_usd = ${info.costEstimateUsd ?? null}, finished_at = now(), worker = NULL
    WHERE id = ${id} ${ownedBy(sql, worker)}`;
}

/** Back to the queue, clean, to start again from the beginning (no half-done job is ever pushed). */
export async function requeue(
  sql: Sql,
  id: string,
  notBefore: Date,
  reason: string,
  worker?: string,
): Promise<void> {
  await sql`
    UPDATE jobs SET status = 'queued', worker = NULL, step = NULL, reason = ${reason}, not_before = ${notBefore},
                    started_at = NULL, heartbeat_at = NULL
    WHERE id = ${id} ${ownedBy(sql, worker)}`;
  await sql.notify(CHANNEL.jobs, id);
}

/** A queued job is cancelled at once; a running one is asked to stop (its worker is told). */
export async function requestCancel(sql: Sql, id: string, by: string): Promise<JobStatus | null> {
  const [row] = await sql<Array<{ status: JobStatus }>>`
    UPDATE jobs SET
      status = CASE status WHEN 'queued' THEN 'cancelled' ELSE 'cancel_requested' END,
      reason = ${`cancelled by ${by}`},
      finished_at = CASE status WHEN 'queued' THEN now() ELSE finished_at END
    WHERE id = ${id} AND status IN ('queued', 'running')
    RETURNING status`;
  if (row?.status === 'cancel_requested') await sql.notify(CHANNEL.cancel, id);
  return row?.status ?? null;
}

export async function getJob(sql: Sql, id: string): Promise<(JobRow & { position: number | null }) | null> {
  const [row] = await sql<Array<JobRow & { position: number | null }>>`
    SELECT ${COLUMNS(sql)},
      CASE WHEN status = 'queued'
        THEN (SELECT count(*)::int + 1 FROM jobs q WHERE q.status = 'queued' AND q.created_at < jobs.created_at)
      END AS position
    FROM jobs WHERE id = ${id}`;
  return row ?? null;
}

export async function listJobs(sql: Sql, limit = 20): Promise<JobRow[]> {
  return sql<JobRow[]>`SELECT ${COLUMNS(sql)} FROM jobs ORDER BY created_at DESC LIMIT ${limit}`;
}

/**
 * Jobs whose worker stopped sending heartbeats (it crashed or the PC restarted) go back to the queue.
 * After `maxAttempts` they fail instead, so a job that kills its worker cannot loop forever.
 */
export async function recoverStale(sql: Sql, staleSeconds: number, maxAttempts = 3): Promise<string[]> {
  const rows = await sql<Array<{ id: string; status: JobStatus }>>`
    UPDATE jobs SET
      status = CASE WHEN status = 'cancel_requested' THEN 'cancelled' WHEN attempt >= ${maxAttempts} THEN 'failed' ELSE 'queued' END,
      reason = CASE WHEN status = 'cancel_requested' THEN reason
                    WHEN attempt >= ${maxAttempts} THEN 'the machine stopped during this job too many times'
                    ELSE 'the machine restarted; the job starts again' END,
      finished_at = CASE WHEN status = 'cancel_requested' OR attempt >= ${maxAttempts} THEN now() END,
      worker = NULL, step = NULL, started_at = NULL, heartbeat_at = NULL
    WHERE status IN ('running', 'cancel_requested') AND heartbeat_at < now() - make_interval(secs => ${staleSeconds})
    RETURNING id, status`;
  if (rows.some((r) => r.status === 'queued')) await sql.notify(CHANNEL.jobs, 'recovered');
  return rows.map((r) => r.id);
}

/** The whole machine waits until `until` (the machine's own Claude token, used by command line jobs, hit its limit). */
export async function pauseMachine(sql: Sql, until: Date, reason: string): Promise<void> {
  await sql`
    INSERT INTO machine_pause (id, until, reason) VALUES (1, ${until}, ${reason})
    ON CONFLICT (id) DO UPDATE SET until = GREATEST(machine_pause.until, EXCLUDED.until), reason = EXCLUDED.reason`;
}

export async function currentPause(sql: Sql): Promise<{ until: Date; reason: string } | null> {
  const [row] = await sql<
    Array<{ until: Date; reason: string }>
  >`SELECT until, reason FROM machine_pause WHERE until > now()`;
  return row ?? null;
}
