import type { Sql } from './db.ts';

export interface Project {
  id: number;
  provider: string;
  repo: string;
}

export async function ensureProject(sql: Sql, provider: string, repo: string): Promise<Project> {
  const [row] = await sql<Project[]>`
    INSERT INTO projects (provider, repo) VALUES (${provider}, ${repo})
    ON CONFLICT (provider, repo) DO UPDATE SET provider = EXCLUDED.provider
    RETURNING id::int, provider, repo`;
  return row!;
}
