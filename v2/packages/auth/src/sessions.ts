import { createHash, randomBytes } from 'node:crypto';
import type { Sql } from '@uim/store';

const DAY = 24 * 60 * 60 * 1000;
export const SESSION_DAYS = 30;
export const SESSION_COOKIE = 'uim_session';

const hash = (token: string) => createHash('sha256').update(token).digest();

export interface SessionUser {
  id: number;
  name: string;
}

/** Returns the token for the cookie. Only its SHA-256 is stored. */
export async function createSession(sql: Sql, userId: number): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY);
  await sql`INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (${hash(token)}, ${userId}, ${expiresAt})`;
  return { token, expiresAt };
}

/**
 * The session's user, or null. A session used in its second half is extended, so active users stay
 * logged in; `renewedUntil` tells the caller to refresh the cookie.
 */
export async function validateSession(
  sql: Sql,
  token: string | undefined,
): Promise<{ user: SessionUser; renewedUntil: Date | null } | null> {
  if (!token || token.length > 100) return null;
  const [row] = await sql<Array<{ userId: number; name: string; expiresAt: Date }>>`
    SELECT s.user_id::int AS "userId", u.name, s.expires_at AS "expiresAt"
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ${hash(token)}`;
  if (!row) return null;
  if (row.expiresAt.getTime() <= Date.now()) {
    await sql`DELETE FROM sessions WHERE id_hash = ${hash(token)}`;
    return null;
  }
  let renewedUntil: Date | null = null;
  if (row.expiresAt.getTime() - Date.now() < (SESSION_DAYS / 2) * DAY) {
    renewedUntil = new Date(Date.now() + SESSION_DAYS * DAY);
    await sql`UPDATE sessions SET expires_at = ${renewedUntil} WHERE id_hash = ${hash(token)}`;
  }
  return { user: { id: row.userId, name: row.name }, renewedUntil };
}

export async function deleteSession(sql: Sql, token: string | undefined): Promise<void> {
  if (token) await sql`DELETE FROM sessions WHERE id_hash = ${hash(token)}`;
}

export async function deleteExpiredSessions(sql: Sql): Promise<number> {
  return (await sql`DELETE FROM sessions WHERE expires_at < now()`).count;
}
