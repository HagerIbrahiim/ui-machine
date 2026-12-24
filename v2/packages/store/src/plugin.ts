import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { Sql } from './db.ts';

const hash = (secret: string) => createHash('sha256').update(secret).digest();
const newSecret = () => randomBytes(32).toString('base64url');
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const isUuid = (id: unknown): id is string => typeof id === 'string' && UUID.test(id);

/** A request nobody allowed is forgotten after this long. */
const REQUEST_MINUTES = 10;
/** Anyone can ask, so the number of open requests is limited. */
const MAX_REQUESTS = 500;
const open = (sql: Sql) => sql`created_at > now() - make_interval(mins => ${REQUEST_MINUTES})`;

export interface PluginRequest {
  id: string;
  code: string;
  allowed: boolean;
}

/** A Figma plugin asks to be connected. `secret` stays in the plugin. Null when too many are open. */
export async function requestPlugin(sql: Sql): Promise<{ id: string; code: string; secret: string } | null> {
  await sql`DELETE FROM plugin_requests WHERE NOT (${open(sql)})`;
  const [row] = await sql<Array<{ n: number }>>`SELECT count(*)::int AS n FROM plugin_requests`;
  if (row!.n >= MAX_REQUESTS) return null;
  const id = randomUUID();
  const secret = newSecret();
  const code = String(randomInt(0, 10_000)).padStart(4, '0');
  await sql`INSERT INTO plugin_requests (id, secret_hash, code) VALUES (${id}, ${hash(secret)}, ${code})`;
  return { id, code, secret };
}

/** The open request with this id, for the page that asks the person. */
export async function pluginRequest(sql: Sql, id: string): Promise<PluginRequest | null> {
  if (!isUuid(id)) return null;
  const [row] = await sql<PluginRequest[]>`
    SELECT id, code, user_id IS NOT NULL AS allowed FROM plugin_requests WHERE id = ${id} AND ${open(sql)}`;
  return row ?? null;
}

/** False when the request is over, or was already allowed. */
export async function allowPlugin(sql: Sql, id: string, userId: number): Promise<boolean> {
  if (!isUuid(id)) return false;
  const done = await sql`
    UPDATE plugin_requests SET user_id = ${userId} WHERE id = ${id} AND user_id IS NULL AND ${open(sql)}`;
  return done.count > 0;
}

/** The plugin asks for its answer. Its key is given out once. */
export async function takePluginKey(
  sql: Sql,
  secret: string,
): Promise<{ state: 'waiting' } | { state: 'over' } | { state: 'allowed'; key: string }> {
  return sql.begin(async (tx) => {
    const [row] = await tx<Array<{ id: string; userId: number | null }>>`
      SELECT id, user_id::int AS "userId" FROM plugin_requests
      WHERE secret_hash = ${hash(secret)} AND ${open(tx as unknown as Sql)} FOR UPDATE`;
    if (!row) return { state: 'over' as const };
    if (row.userId === null) return { state: 'waiting' as const };
    const key = newSecret();
    await tx`DELETE FROM plugin_requests WHERE id = ${row.id}`;
    await tx`INSERT INTO plugin_keys (key_hash, user_id) VALUES (${hash(key)}, ${row.userId})`;
    return { state: 'allowed' as const, key };
  });
}

/** Whose plugin this is, or null. */
export async function pluginUser(sql: Sql, key: string): Promise<{ id: number; name: string } | null> {
  const [row] = await sql<Array<{ id: number; name: string }>>`
    SELECT u.id::int, u.name FROM plugin_keys k JOIN users u ON u.id = k.user_id WHERE k.key_hash = ${hash(key)}`;
  return row ?? null;
}

export async function hasPlugin(sql: Sql, userId: number): Promise<boolean> {
  return (await sql`SELECT 1 FROM plugin_keys WHERE user_id = ${userId} LIMIT 1`).length > 0;
}

/** Every plugin of this person must be connected again. */
export async function disconnectPlugins(sql: Sql, userId: number): Promise<void> {
  await sql`DELETE FROM plugin_keys WHERE user_id = ${userId}`;
  await sql`DELETE FROM plugin_files WHERE user_id = ${userId}`;
}
