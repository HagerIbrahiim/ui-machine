import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function sh(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 't',
      GIT_AUTHOR_EMAIL: 't@t',
      GIT_COMMITTER_NAME: 't',
      GIT_COMMITTER_EMAIL: 't@t',
    },
  }).trim();
}

export function tempDir(prefix = 'uim-test-'): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

/** A bare "remote" repo with one branch and the given files. */
export function makeRemote(files: Record<string, string>, branch = 'main'): string {
  const root = tempDir();
  const work = join(root, 'seed');
  const bare = join(root, 'remote.git');
  mkdirSync(work);
  sh(work, 'init', '--quiet', '-b', branch);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(work, path, '..'), { recursive: true });
    writeFileSync(join(work, path), content);
  }
  sh(work, 'add', '--all');
  sh(work, 'commit', '--quiet', '-m', 'seed');
  sh(root, 'clone', '--quiet', '--bare', work, bare);
  return bare;
}
