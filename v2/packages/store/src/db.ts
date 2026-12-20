import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import postgres from 'postgres';

export type Sql = postgres.Sql;

export function connect(url: string, opts: { max?: number } = {}): Sql {
  return postgres(url, { max: opts.max ?? 10, onnotice: () => undefined, transform: { undefined: null } });
}

/** Runs every migration not run yet, in name order, each in its own transaction. Safe with many workers. */
export async function migrate(sql: Sql): Promise<string[]> {
  await sql`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())`;
  // Found at call time, so bundlers that do not set import.meta.dirname can still load this module.
  const MIGRATIONS = join(import.meta.dirname, 'migrations');
  const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith('.sql')).sort();
  const ran: string[] = [];
  for (const name of files) {
    const text = await readFile(join(MIGRATIONS, name), 'utf8');
    await sql.begin(async (tx) => {
      // One migrator at a time, even when several workers start together.
      await tx`SELECT pg_advisory_xact_lock(7171)`;
      const [done] = await tx`SELECT 1 FROM schema_migrations WHERE name = ${name}`;
      if (done) return;
      await tx.unsafe(text);
      await tx`INSERT INTO schema_migrations (name) VALUES (${name})`;
      ran.push(name);
    });
  }
  return ran;
}
