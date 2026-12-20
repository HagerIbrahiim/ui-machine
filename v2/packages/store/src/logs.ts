import type { Sql } from './db.ts';
import { CHANNEL } from './jobs.ts';

export interface LogLine {
  seq: number;
  at: Date;
  kind: 'step' | 'info';
  line: string;
}

/** Lines must already be masked: the Logger masks before anything reaches this function. */
export async function appendLog(sql: Sql, jobId: string, kind: 'step' | 'info', line: string): Promise<void> {
  await sql`INSERT INTO job_logs (job_id, kind, line) VALUES (${jobId}, ${kind}, ${line})`;
  await sql.notify(CHANNEL.logs, jobId);
}

export async function readLogs(sql: Sql, jobId: string, afterSeq = 0): Promise<LogLine[]> {
  return sql<LogLine[]>`
    SELECT seq::int, at, kind, line FROM job_logs WHERE job_id = ${jobId} AND seq > ${afterSeq} ORDER BY seq`;
}

/** Keeps logs for `days` days after their job finished. */
export async function deleteOldLogs(sql: Sql, days: number): Promise<number> {
  const r = await sql`
    DELETE FROM job_logs l USING jobs j
    WHERE l.job_id = j.id AND j.finished_at < now() - make_interval(days => ${days})`;
  return r.count;
}
