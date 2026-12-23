import { randomUUID } from 'node:crypto';
import type { KeyRing, Sealed } from './crypto.ts';
import type { Sql } from './db.ts';
import { CHANNEL } from './jobs.ts';

export interface ClaudeAccount {
  /** Names the Docker volume that holds this person's login. */
  space: string;
  connectedAt: Date;
  loginExpiresAt: Date | null;
  refused: boolean;
  pausedUntil: Date | null;
}

export type ClaudeLoginState = 'starting' | 'waiting' | 'checking' | 'failed';

export interface ClaudeLogin {
  userId: number;
  space: string;
  state: ClaudeLoginState;
  /** Anthropic's page to accept on, once Claude Code has given it. */
  url: string | null;
  error: string | null;
  createdAt: Date;
}

/** What the website tells the worker. `code` is encrypted, and never stored in a table. */
export type ClaudeMessage =
  | { kind: 'login'; space: string }
  | { kind: 'code'; space: string; code: { keyId: string; iv: string; ciphertext: string; tag: string } }
  | { kind: 'sweep' };

const tell = (sql: Sql, message: ClaudeMessage) => sql.notify(CHANNEL.claude, JSON.stringify(message));
const codeContext = (space: string) => `uim-claude-code:${space}`;

export async function claudeAccount(sql: Sql, userId: number): Promise<ClaudeAccount | null> {
  const [row] = await sql<ClaudeAccount[]>`
    SELECT space, connected_at AS "connectedAt", login_expires_at AS "loginExpiresAt", refused,
           CASE WHEN paused_until > now() THEN paused_until END AS "pausedUntil"
    FROM claude_accounts WHERE user_id = ${userId}`;
  return row ?? null;
}

const LOGIN = (sql: Sql) => sql`
  user_id::int AS "userId", space, state, url, error, created_at AS "createdAt"`;

export async function claudeLogin(sql: Sql, userId: number): Promise<ClaudeLogin | null> {
  const [row] = await sql<ClaudeLogin[]>`SELECT ${LOGIN(sql)} FROM claude_logins WHERE user_id = ${userId}`;
  return row ?? null;
}

/** Starts a sign-in. A second one replaces the first, so the last button pressed wins. */
export async function startClaudeLogin(sql: Sql, userId: number): Promise<string> {
  const space = randomUUID();
  await sql`
    INSERT INTO claude_logins (user_id, space, state) VALUES (${userId}, ${space}, 'starting')
    ON CONFLICT (user_id) DO UPDATE SET
      space = EXCLUDED.space, state = 'starting', url = NULL, error = NULL, created_at = now()`;
  await tell(sql, { kind: 'login', space });
  return space;
}

/** Hands the pasted code to the worker. False when no sign-in is waiting for one. */
export async function sendClaudeCode(
  sql: Sql,
  keys: KeyRing,
  userId: number,
  code: string,
): Promise<boolean> {
  const [row] = await sql<Array<{ space: string }>>`
    UPDATE claude_logins SET state = 'checking' WHERE user_id = ${userId} AND state = 'waiting' RETURNING space`;
  if (!row) return false;
  const s = keys.seal(code, codeContext(row.space));
  const b64 = (b: Buffer) => b.toString('base64');
  await tell(sql, {
    kind: 'code',
    space: row.space,
    code: { keyId: s.keyId, iv: b64(s.iv), ciphertext: b64(s.ciphertext), tag: b64(s.tag) },
  });
  return true;
}

export function openClaudeCode(keys: KeyRing, message: Extract<ClaudeMessage, { kind: 'code' }>): string {
  const from = (s: string) => Buffer.from(s, 'base64');
  const c = message.code;
  const sealed: Sealed = {
    keyId: c.keyId,
    iv: from(c.iv),
    ciphertext: from(c.ciphertext),
    tag: from(c.tag),
  };
  return keys.open(sealed, codeContext(message.space));
}

/** Gives up a sign-in, or clears the message of one that failed. */
export async function cancelClaudeLogin(sql: Sql, userId: number): Promise<void> {
  await sql`DELETE FROM claude_logins WHERE user_id = ${userId}`;
  await tell(sql, { kind: 'sweep' });
}

/** False when the person has a job running on this login. The worker then deletes the login itself. */
export async function disconnectClaude(sql: Sql, userId: number): Promise<boolean> {
  const gone = await sql`
    DELETE FROM claude_accounts WHERE user_id = ${userId} AND NOT EXISTS (
      SELECT 1 FROM jobs WHERE user_id = ${userId} AND status IN ('running', 'cancel_requested'))`;
  if (gone.count === 0) return (await claudeAccount(sql, userId)) === null;
  await tell(sql, { kind: 'sweep' });
  return true;
}

// ---------------------------------------------------------------- the worker's side

/** Takes a sign-in's next state. False when it was cancelled or replaced meanwhile. */
export async function updateClaudeLogin(
  sql: Sql,
  space: string,
  change: { state: 'waiting'; url: string } | { state: 'failed'; error: string },
): Promise<boolean> {
  const url = change.state === 'waiting' ? change.url : null;
  const error = change.state === 'failed' ? change.error : null;
  const done = await sql`
    UPDATE claude_logins SET state = ${change.state}, url = ${url}, error = ${error} WHERE space = ${space}`;
  return done.count > 0;
}

/** The sign-in worked: its volume becomes the person's login, and jobs that waited for a limit may start. */
export async function finishClaudeLogin(
  sql: Sql,
  space: string,
  loginExpiresAt: Date | null,
): Promise<boolean> {
  const done = await sql.begin(async (tx) => {
    const [row] = await tx<Array<{ userId: number }>>`
      DELETE FROM claude_logins WHERE space = ${space} RETURNING user_id::int AS "userId"`;
    if (!row) return false;
    await tx`
      INSERT INTO claude_accounts (user_id, space, login_expires_at) VALUES (${row.userId}, ${space}, ${loginExpiresAt})
      ON CONFLICT (user_id) DO UPDATE SET space = EXCLUDED.space, login_expires_at = EXCLUDED.login_expires_at,
        connected_at = now(), refused = false, paused_until = NULL`;
    await tx`UPDATE jobs SET not_before = now() WHERE user_id = ${row.userId} AND status = 'queued'`;
    return true;
  });
  if (done) await sql.notify(CHANNEL.jobs, 'claude');
  return done;
}

/** After a restart no sign-in can go on: its box is gone. */
export async function failOpenClaudeLogins(sql: Sql, error: string): Promise<void> {
  await sql`UPDATE claude_logins SET state = 'failed', url = NULL, error = ${error} WHERE state <> 'failed'`;
}

/** Every volume still needed. A failed sign-in needs none. */
export async function claudeSpacesInUse(sql: Sql): Promise<Set<string>> {
  const rows = await sql<Array<{ space: string }>>`
    SELECT space FROM claude_accounts UNION SELECT space FROM claude_logins WHERE state <> 'failed'`;
  return new Set(rows.map((r) => r.space));
}

/** Claude refused this login. Ignored when the person connected again meanwhile. */
export async function markClaudeRefused(sql: Sql, space: string): Promise<void> {
  await sql`UPDATE claude_accounts SET refused = true WHERE space = ${space}`;
}

/** Only this person's jobs wait until `until`. */
export async function pauseClaude(sql: Sql, userId: number, until: Date): Promise<void> {
  await sql`UPDATE claude_accounts SET paused_until = ${until} WHERE user_id = ${userId}`;
}
