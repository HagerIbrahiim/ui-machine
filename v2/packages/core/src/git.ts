import { execFile } from 'node:child_process';
import { appendFile, cp, mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Hides credentials in URLs such as https://x-token:SECRET@host/... */
export function redactUrls(text: string): string {
  return text.replace(/(\w+:\/\/)[^/\s:@]+(:[^/\s@]+)?@/g, '$1••••@');
}

export const MACHINE_AUTHOR = { name: 'UI Machine', email: 'ui-machine@localhost' };

export async function git(cwd: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await run('git', args, {
      cwd,
      maxBuffer: 64 * 1024 * 1024,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_AUTHOR_NAME: MACHINE_AUTHOR.name,
        GIT_AUTHOR_EMAIL: MACHINE_AUTHOR.email,
        GIT_COMMITTER_NAME: MACHINE_AUTHOR.name,
        GIT_COMMITTER_EMAIL: MACHINE_AUTHOR.email,
      },
    });
    return stdout.trim();
  } catch (e) {
    const err = e as { stderr?: string; message: string };
    throw new Error(redactUrls(`git ${args[0]} failed: ${err.stderr?.trim() || err.message}`));
  }
}

/** Clones one branch only: real repos can have thousands. */
export async function cloneBranch(remote: string, branch: string, dir: string): Promise<void> {
  await mkdir(dirname(dir), { recursive: true });
  await git(dirname(dir), ['clone', '--quiet', '--single-branch', '--branch', branch, remote, dir]);
}

/** Every changed path since `base`, tracked or new, ignoring what .gitignore and info/exclude hide. */
export async function changedPaths(repoDir: string, base: string): Promise<string[]> {
  const tracked = await git(repoDir, ['diff', '--name-only', base]);
  const untracked = await git(repoDir, ['ls-files', '--others', '--exclude-standard']);
  return [...new Set([...tracked.split('\n'), ...untracked.split('\n')].filter(Boolean))].sort();
}

/** Keeps machine files (design export, render test) out of every commit, without touching .gitignore. */
export async function excludeLocally(repoDir: string, patterns: readonly string[]): Promise<void> {
  await appendFile(join(repoDir, '.git', 'info', 'exclude'), `\n# UI Machine\n${patterns.join('\n')}\n`);
}

/**
 * Adds files under `<prefix>/` on a side branch (e.g. the report pictures), keeping what is there.
 * Works in a throw-away clone so the job's own checkout is never touched.
 */
export async function pushFilesToBranch(opts: {
  remote: string;
  branch: string;
  prefix: string;
  files: Array<{ from: string; to: string }>;
  message: string;
}): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'uim-side-'));
  try {
    await git(dir, ['init', '--quiet']);
    await git(dir, ['remote', 'add', 'origin', opts.remote]);
    const exists = (await git(dir, ['ls-remote', '--heads', 'origin', opts.branch])).length > 0;
    if (exists) {
      await git(dir, ['fetch', '--quiet', '--depth', '1', 'origin', opts.branch]);
      await git(dir, ['checkout', '--quiet', '-b', opts.branch, 'FETCH_HEAD']);
    } else {
      await git(dir, ['checkout', '--quiet', '--orphan', opts.branch]);
    }
    for (const f of opts.files) {
      const to = join(dir, opts.prefix, f.to);
      await mkdir(dirname(to), { recursive: true });
      await cp(f.from, to);
    }
    await git(dir, ['add', '--all']);
    await git(dir, ['commit', '--quiet', '-m', opts.message]);
    await git(dir, ['push', '--quiet', 'origin', `HEAD:refs/heads/${opts.branch}`]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
