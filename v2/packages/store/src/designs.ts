import { randomUUID } from 'node:crypto';
import type { Sql } from './db.ts';
import { isUuid } from './plugin.ts';

export interface DesignFrame {
  nodeId: string;
  name: string;
}

export interface Design {
  id: string;
  fileKey: string;
  fileName: string;
  frames: DesignFrame[];
}

export interface NewDesign {
  fileKey: string;
  fileName: string;
  /** Gzipped JSON, as the plugin sent it. */
  data: Buffer;
  frames: Array<DesignFrame & { picture: Buffer | null }>;
}

export async function saveDesign(sql: Sql, userId: number, d: NewDesign): Promise<string> {
  const id = randomUUID();
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO designs (id, user_id, file_key, file_name, data)
      VALUES (${id}, ${userId}, ${d.fileKey}, ${d.fileName}, ${d.data})`;
    for (const [n, f] of d.frames.entries())
      await tx`
        INSERT INTO design_frames (design_id, n, node_id, name, picture)
        VALUES (${id}, ${n}, ${f.nodeId}, ${f.name}, ${f.picture})`;
  });
  return id;
}

/** A design this person sent. Another person's design is "not found". */
export async function designOf(sql: Sql, userId: number, id: string): Promise<Design | null> {
  if (!isUuid(id)) return null;
  const [row] = await sql<Array<Omit<Design, 'frames'>>>`
    SELECT id, file_key AS "fileKey", file_name AS "fileName" FROM designs WHERE id = ${id} AND user_id = ${userId}`;
  if (!row) return null;
  const frames = await sql<DesignFrame[]>`
    SELECT node_id AS "nodeId", name FROM design_frames WHERE design_id = ${id} ORDER BY n`;
  return { ...row, frames: [...frames] };
}

export async function designPicture(sql: Sql, userId: number, id: string, n: number): Promise<Buffer | null> {
  if (!isUuid(id) || !Number.isInteger(n) || n < 0 || n > 1000) return null;
  const [row] = await sql<Array<{ picture: Buffer | null }>>`
    SELECT f.picture FROM design_frames f JOIN designs d ON d.id = f.design_id
    WHERE d.id = ${id} AND d.user_id = ${userId} AND f.n = ${n}`;
  return row?.picture ?? null;
}

/** For the worker: the design of a job. */
export async function designData(sql: Sql, id: string): Promise<Buffer | null> {
  const [row] = await sql<Array<{ data: Buffer }>>`SELECT data FROM designs WHERE id = ${id}`;
  return row?.data ?? null;
}

/** The project this person last built a design of this Figma file in. */
export async function lastProjectForFile(sql: Sql, userId: number, fileKey: string): Promise<number | null> {
  const [row] = await sql<Array<{ projectId: number }>>`
    SELECT j.project_id::int AS "projectId" FROM jobs j JOIN designs d ON d.id = j.design_id
    WHERE j.user_id = ${userId} AND d.file_key = ${fileKey} ORDER BY j.created_at DESC LIMIT 1`;
  return row?.projectId ?? null;
}

/** Designs nobody built go after a week; the others when their last job is `keepDays` old. */
export async function deleteOldDesigns(sql: Sql, keepDays: number): Promise<number> {
  const gone = await sql`
    DELETE FROM designs d WHERE d.created_at < now() - interval '7 days' AND NOT EXISTS (
      SELECT 1 FROM jobs j WHERE j.design_id = d.id
        AND (j.finished_at IS NULL OR j.finished_at > now() - make_interval(days => ${keepDays})))`;
  return gone.count;
}
