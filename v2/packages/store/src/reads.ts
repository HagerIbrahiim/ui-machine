import { randomUUID } from 'node:crypto';
import type { Sql } from './db.ts';
import { CHANNEL } from './jobs.ts';
import { appendLog } from './logs.ts';
import { isUuid } from './plugin.ts';

/** The plugin asks at least every 20 seconds while it is open. */
const OPEN_SECONDS = 30;
/** While it reads a frame, Figma can be too busy loading a big file to let the plugin ask. */
const READING_SECONDS = 180;

/** Asks for frames, one read each. The person's plugin reads them once a job that needs them is queued. */
export async function startReads(
  sql: Sql,
  userId: number,
  fileKey: string,
  nodeIds: string[],
): Promise<string[]> {
  const reads = nodeIds.map((node_id) => ({ id: randomUUID(), user_id: userId, file_key: fileKey, node_id }));
  await sql`INSERT INTO design_reads ${sql(reads)}`;
  return reads.map((r) => r.id);
}

export async function allRead(sql: Sql, ids: string[]): Promise<boolean> {
  if (ids.length === 0) return false;
  const [row] = await sql<Array<{ n: number }>>`
    SELECT count(*)::int AS n FROM design_reads WHERE id = ANY (${ids}) AND state = 'done'`;
  return row!.n === ids.length;
}

/** What a queued job waits for in Figma. */
export interface DesignWait {
  /** The plugin is open in the design's file now. */
  fileOpen: boolean;
  /** Figma still has to load the file, and stops while other windows cover it. */
  paused: boolean;
  /** Another file the plugin is open in, to tell the person it is the wrong one. */
  otherFile: string | null;
}

/** Null when the job has its design, or is not in the queue. */
export async function designWait(sql: Sql, jobId: string): Promise<DesignWait | null> {
  const [row] = await sql<DesignWait[]>`
    SELECT f.key IS NOT NULL AS "fileOpen", COALESCE(f.paused, false) AS paused, o.name AS "otherFile"
    FROM jobs j
    JOIN design_reads r ON r.id = ANY (j.read_ids) AND r.state <> 'done'
    LEFT JOIN LATERAL (
      SELECT file_key AS key, paused FROM plugin_files p WHERE p.user_id = r.user_id AND p.file_key = r.file_key
        AND p.seen_at > now() - make_interval(
          secs => CASE r.state WHEN 'reading' THEN ${READING_SECONDS}::int ELSE ${OPEN_SECONDS}::int END)) f ON true
    LEFT JOIN LATERAL (
      SELECT file_name AS name FROM plugin_files p WHERE p.user_id = r.user_id AND p.file_key <> r.file_key
        AND p.seen_at > now() - make_interval(secs => ${OPEN_SECONDS})
      ORDER BY p.seen_at DESC LIMIT 1) o ON true
    WHERE j.id = ${jobId} AND j.status = 'queued'
    ORDER BY (r.state = 'reading') DESC LIMIT 1`;
  return row ?? null;
}

// ---------------------------------------------------------------- the plugin's side

/** The plugin is open in this file. `paused`: Figma has to be in front to load it. */
export async function seePluginFile(
  sql: Sql,
  userId: number,
  file: { key: string; name: string; paused?: boolean },
): Promise<void> {
  await sql`
    INSERT INTO plugin_files (user_id, file_key, file_name, paused)
    VALUES (${userId}, ${file.key}, ${file.name}, ${file.paused ?? false})
    ON CONFLICT (user_id, file_key) DO UPDATE
    SET file_name = EXCLUDED.file_name, paused = EXCLUDED.paused, seen_at = now()`;
  await sql`DELETE FROM plugin_files WHERE user_id = ${userId} AND seen_at < now() - interval '1 day'`;
}

/**
 * The next frame to read in this file, or null. Only a plugin that is not reading asks, so a frame that is still
 * "reading" was left by a plugin that was closed: it is read again. Each start is a step on the job's page.
 */
export async function takeRead(
  sql: Sql,
  userId: number,
  fileKey: string,
): Promise<{ id: string; nodeId: string } | null> {
  const [row] = await sql<Array<{ id: string; nodeId: string }>>`
    UPDATE design_reads SET state = 'reading' WHERE id = (
      SELECT r.id FROM design_reads r
      WHERE r.user_id = ${userId} AND r.file_key = ${fileKey} AND r.state <> 'done'
        AND EXISTS (SELECT 1 FROM jobs j WHERE r.id = ANY (j.read_ids) AND j.status = 'queued')
      ORDER BY r.created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING id, node_id AS "nodeId"`;
  if (!row) return null;
  const jobs = await sql<Array<{ id: string; place: number; frames: number; state: string | null }>>`
    SELECT j.id, array_position(j.read_ids, ${row.id}::uuid) AS place, cardinality(j.read_ids) AS frames,
      (SELECT f->>'state' FROM jsonb_array_elements(j.request->'frames') f WHERE f->>'nodeId' = ${row.nodeId} LIMIT 1)
        AS state
    FROM jobs j WHERE ${row.id}::uuid = ANY (j.read_ids) AND j.status = 'queued'`;
  for (const { id, place, frames, state } of jobs)
    await appendLog(
      sql,
      id,
      'step',
      `reading frame ${place} of ${frames} from Figma${state ? ` (${state})` : ''}`,
    );
  return row;
}

/** The frame a plugin is reading, or null when it is not (any more) this person's to read. */
export async function openRead(
  sql: Sql,
  userId: number,
  id: string,
): Promise<{ fileKey: string; nodeId: string } | null> {
  if (!isUuid(id)) return null;
  const [row] = await sql<Array<{ fileKey: string; nodeId: string }>>`
    SELECT file_key AS "fileKey", node_id AS "nodeId" FROM design_reads
    WHERE id = ${id} AND user_id = ${userId} AND state = 'reading'`;
  return row ?? null;
}

/** Keeps the frame. Its job can start once all its frames are read. */
export async function finishRead(sql: Sql, userId: number, id: string, data: Buffer): Promise<void> {
  await sql`
    UPDATE design_reads SET state = 'done', data = ${data}
    WHERE id = ${id} AND user_id = ${userId} AND state = 'reading'`;
  await sql.notify(CHANNEL.jobs, 'design read');
}

/** The frame cannot be read, so its job cannot be built. */
export async function failRead(sql: Sql, userId: number, id: string, reason: string): Promise<void> {
  if (!(await openRead(sql, userId, id))) return;
  await sql`
    UPDATE jobs SET status = 'stopped', reason = ${reason}, finished_at = now()
    WHERE ${id}::uuid = ANY (read_ids) AND user_id = ${userId} AND status = 'queued'`;
}

// ---------------------------------------------------------------- the worker's side

export async function readData(sql: Sql, id: string): Promise<Buffer | null> {
  const [row] = await sql<Array<{ data: Buffer | null }>>`SELECT data FROM design_reads WHERE id = ${id}`;
  return row?.data ?? null;
}

/** A design goes when its last job is `keepDays` old, or after a week without a job. */
export async function deleteOldReads(sql: Sql, keepDays: number): Promise<number> {
  const gone = await sql`
    DELETE FROM design_reads r WHERE r.created_at < now() - interval '7 days' AND NOT EXISTS (
      SELECT 1 FROM jobs j WHERE r.id = ANY (j.read_ids)
        AND (j.finished_at IS NULL OR j.finished_at > now() - make_interval(days => ${keepDays})))`;
  return gone.count;
}
