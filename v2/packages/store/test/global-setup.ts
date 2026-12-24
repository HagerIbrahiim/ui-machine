import { execFileSync } from 'node:child_process';

/**
 * Starts a throw-away PostgreSQL in Docker for the store tests, and removes it after.
 * Without Docker the store tests are skipped (the other tests still run).
 */
export default async function setup(): Promise<() => void> {
  const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
  try {
    docker('version', '--format', '{{.Server.Version}}');
  } catch {
    console.warn('Docker is not running: store tests are skipped.');
    return () => undefined;
  }
  const id = docker(
    'run',
    '-d',
    '--rm',
    '-e',
    'POSTGRES_PASSWORD=test',
    '-p',
    '127.0.0.1::5432',
    'postgres:17-alpine',
  );
  const port = docker('port', id, '5432/tcp').split('\n')[0]!.split(':').pop()!;
  for (let i = 0; i < 60; i++) {
    try {
      docker('exec', id, 'pg_isready', '-U', 'postgres', '-h', '127.0.0.1');
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  process.env.UIM_TEST_DB_URL = `postgres://postgres:test@127.0.0.1:${port}/postgres`;
  return () => {
    try {
      // -v: the database's own volume goes too. Without it every run leaves about 50 MB in Docker.
      docker('rm', '-f', '-v', id);
    } catch {
      // already gone
    }
  };
}
