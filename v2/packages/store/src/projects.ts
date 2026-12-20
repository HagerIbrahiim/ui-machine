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

export async function findProject(sql: Sql, provider: string, repo: string): Promise<Project | null> {
  const [row] = await sql<
    Project[]
  >`SELECT id::int, provider, repo FROM projects WHERE provider = ${provider} AND repo = ${repo}`;
  return row ?? null;
}
