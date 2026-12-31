import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type postgres from 'postgres';
import type { Sql } from './db.ts';
import { CHANNEL } from './jobs.ts';

export interface FigmaAccount {
  /** Names the Docker volume that holds this person's login. */
  space: string;
  connectedAt: Date;
  refused: boolean;
}

/** `signed-in` is only for the setup script's sign-in, until its person logs in to the website. */
export type FigmaLoginState = 'starting' | 'waiting' | 'saving' | 'signed-in' | 'failed';

export interface FigmaLogin {
  space: string;
  state: FigmaLoginState;
  /** Where the person signs in, once the Figma box is up. */
  screen: string | null;
  error: string | null;
  createdAt: Date;
}

/** What the website tells the worker. */
export type FigmaMessage = { kind: 'login'; space: string } | { kind: 'sweep' };

/** A sign-in from the setup script that nobody took is deleted after this long. */
const UNCLAIMED_HOURS = 24;

const hash = (key: string) => createHash('sha256').update(key).digest();
const tell = (sql: Sql, message: FigmaMessage) => sql.notify(CHANNEL.figma, JSON.stringify(message));

export async function figmaAccount(sql: Sql, userId: number): Promise<FigmaAccount | null> {
  const [row] = await sql<FigmaAccount[]>`
    SELECT space, connected_at AS "connectedAt", refused FROM figma_accounts WHERE user_id = ${userId}`;
  return row ?? null;
}

/** Whether anyone on this machine signed in to Figma, so the setup script need not ask again. */
export async function figmaIsConnected(sql: Sql): Promise<boolean> {
  return (await sql`SELECT 1 FROM figma_accounts WHERE NOT refused LIMIT 1`).length > 0;
}

export async function figmaLogin(sql: Sql, userId: number): Promise<FigmaLogin | null> {
  const [row] = await sql<FigmaLogin[]>`
    SELECT space, state, screen, error, created_at AS "createdAt"
    FROM figma_logins WHERE user_id = ${userId}`;
  return row ?? null;
}

/** Starts a sign-in. A second one replaces the first, so the last button pressed wins. */
export async function startFigmaLogin(sql: Sql, userId: number): Promise<string> {
  const space = randomUUID();
  await sql`
    INSERT INTO figma_logins (user_id, space, state) VALUES (${userId}, ${space}, 'starting')
    ON CONFLICT (user_id) DO UPDATE SET
      space = EXCLUDED.space, state = 'starting', screen = NULL, error = NULL, created_at = now()`;
  await tell(sql, { kind: 'login', space });
  return space;
}

/** Gives up a sign-in, or clears the message of one that failed. */
export async function cancelFigmaLogin(sql: Sql, userId: number): Promise<void> {
  await sql`DELETE FROM figma_logins WHERE user_id = ${userId}`;
  await tell(sql, { kind: 'sweep' });
}

/** False when the person has a job running on this login. The worker then deletes the login itself. */
export async function disconnectFigma(sql: Sql, userId: number): Promise<boolean> {
  const gone = await sql`
    DELETE FROM figma_accounts WHERE user_id = ${userId} AND NOT EXISTS (
      SELECT 1 FROM jobs WHERE user_id = ${userId} AND status IN ('running', 'cancel_requested'))`;
  if (gone.count === 0) return (await figmaAccount(sql, userId)) === null;
  await tell(sql, { kind: 'sweep' });
  return true;
}

// ---------------------------------------------------------------- the setup script's sign-in

/**
 * Starts a sign-in before anyone logged in to the website. Whoever brings `key` there gets the login. A second one
 * replaces the first, like for a person.
 */
export async function startFigmaSetup(sql: Sql): Promise<{ space: string; key: string }> {
  const space = randomUUID();
  const key = randomBytes(32).toString('base64url');
  await sql.begin(async (tx) => {
    await tx`DELETE FROM figma_logins WHERE user_id IS NULL`;
    await tx`INSERT INTO figma_logins (space, claim_hash, state) VALUES (${space}, ${hash(key)}, 'starting')`;
  });
  await tell(sql, { kind: 'login', space });
  return { space, key };
}

export async function figmaSetup(sql: Sql, space: string): Promise<FigmaLogin | null> {
  const [row] = await sql<FigmaLogin[]>`
    SELECT space, state, screen, error, created_at AS "createdAt"
    FROM figma_logins WHERE space = ${space} AND user_id IS NULL`;
  return row ?? null;
}

export async function cancelFigmaSetup(sql: Sql, space: string): Promise<void> {
  await sql`DELETE FROM figma_logins WHERE space = ${space} AND user_id IS NULL`;
  await tell(sql, { kind: 'sweep' });
}

/** Gives the setup script's login to this person. False when the key is wrong, used or too old. */
export async function claimFigma(sql: Sql, userId: number, key: string): Promise<boolean> {
  const done = await sql.begin(async (tx) => {
    const [row] = await tx<Array<{ space: string }>>`
      DELETE FROM figma_logins WHERE claim_hash = ${hash(key)} AND state = 'signed-in'
        AND created_at > now() - make_interval(hours => ${UNCLAIMED_HOURS})
      RETURNING space`;
    if (row) await saveAccount(tx, userId, row.space);
    return !!row;
  });
  if (done) await tell(sql, { kind: 'sweep' }); // an older login of this person is no longer needed
  return done;
}

const saveAccount = (tx: postgres.TransactionSql, userId: number, space: string) => tx`
  INSERT INTO figma_accounts (user_id, space) VALUES (${userId}, ${space})
  ON CONFLICT (user_id) DO UPDATE SET space = EXCLUDED.space, connected_at = now(), refused = false`;

// ---------------------------------------------------------------- the worker's side

/** Takes a sign-in's next state. False when it was cancelled or replaced meanwhile. */
export async function updateFigmaLogin(
  sql: Sql,
  space: string,
  change: { state: 'waiting'; screen: string } | { state: 'saving' } | { state: 'failed'; error: string },
): Promise<boolean> {
  const screen = change.state === 'waiting' ? change.screen : null;
  const error = change.state === 'failed' ? change.error : null;
  const done = await sql`
    UPDATE figma_logins SET state = ${change.state}, screen = ${screen}, error = ${error} WHERE space = ${space}`;
  return done.count > 0;
}

/** The sign-in worked: its volume becomes the person's login, or waits for the person who ran the setup script. */
export async function finishFigmaLogin(sql: Sql, space: string): Promise<boolean> {
  return sql.begin(async (tx) => {
    const setup = await tx`
      UPDATE figma_logins SET state = 'signed-in', screen = NULL WHERE space = ${space} AND user_id IS NULL`;
    if (setup.count > 0) return true;
    const [row] = await tx<Array<{ userId: number }>>`
      DELETE FROM figma_logins WHERE space = ${space} RETURNING user_id::int AS "userId"`;
    if (row) await saveAccount(tx, row.userId, space);
    return !!row;
  });
}

/** After a restart no sign-in can go on: its box is gone. */
export async function failOpenFigmaLogins(sql: Sql, error: string): Promise<void> {
  await sql`
    UPDATE figma_logins SET state = 'failed', screen = NULL, error = ${error}
    WHERE state NOT IN ('signed-in', 'failed')`;
}

/** Every volume still needed. A failed sign-in needs none, nor one from the setup script that nobody took. */
export async function figmaSpacesInUse(sql: Sql): Promise<Set<string>> {
  const rows = await sql<Array<{ space: string }>>`
    SELECT space FROM figma_accounts UNION
    SELECT space FROM figma_logins WHERE state <> 'failed'
      AND (user_id IS NOT NULL OR created_at > now() - make_interval(hours => ${UNCLAIMED_HOURS}))`;
  return new Set(rows.map((r) => r.space));
}

/** Figma signed this person out. Ignored when they connected again meanwhile. */
export async function markFigmaRefused(sql: Sql, space: string): Promise<void> {
  await sql`UPDATE figma_accounts SET refused = true WHERE space = ${space}`;
}
