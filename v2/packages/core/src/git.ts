import { execFile } from 'node:child_process';
import { appendFile, cp, mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Hides credentials in URLs such as https://x-token:SECRET@host/... */
export function redactUrls(text: string): string {
  return text.replace(/(\w+:\/\/)[^/\s:@]+(:[^/\s@]+)?@/g, '$1••••@');
}

export const MACHINE_AUTHOR = { name: 'UI Machine', email: 'ui-machine@localhost' };

/**
 * Credentials of cloned repos, kept in this process only. A clone URL with a token would otherwise stay in
 * `<repo>/.git/config`, and the build and agent boxes mount that folder. So after a clone `origin` points to
 * the URL without the token, and a command that talks to `origin` is given the full URL just for that run.
 */
const credentials = new Map<string, string>();
const NETWORK = new Set(['push', 'fetch', 'pull', 'ls-remote']);

/** The URL without user and password, or null when it has none. */
export function withoutCredentials(remote: string): string | null {
  if (!/^https?:\/\//i.test(remote)) return null;
  const u = new URL(remote);
  if (!u.username && !u.password) return null;
  u.username = '';
  u.password = '';
  return u.toString();
}

/** A login lives an hour or two, and a job can take longer: a new one for a cloned repo, before its push. */
export function renewCredentials(repoDir: string, remote: string): void {
  if (withoutCredentials(remote)) credentials.set(resolve(repoDir), remote);
}

/** Drops a cloned repo's credentials (when its job ends). */
export function forgetCredentials(repoDir: string): void {
  credentials.delete(resolve(repoDir));
}

/** True when a commit after `base` adds or removes a Claude login or key, in any file or in its message. */
export async function addsClaudeLogin(repoDir: string, base: string): Promise<boolean> {
  const range = `${base}..HEAD`;
  const shape = 'sk-ant-[A-Za-z0-9]';
  const inFiles = await git(repoDir, ['log', '--format=%H', '--text', `-G${shape}`, range]);
  const inMessages = await git(repoDir, ['log', '--format=%H', `--grep=${shape}`, range]);
  return inFiles !== '' || inMessages !== '';
}

export async function git(cwd: string, args: string[]): Promise<string> {
  const secret = NETWORK.has(args[0] ?? '') ? credentials.get(resolve(cwd)) : undefined;
  if (secret) args = args.map((a) => (a === 'origin' ? secret : a));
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
  const plain = withoutCredentials(remote);
  if (plain) {
    await git(dir, ['remote', 'set-url', 'origin', plain]);
    credentials.set(resolve(dir), remote);
  }
}

/** Every changed path since `base`, tracked or new, ignoring what .gitignore and info/exclude hide. */
export async function changedPaths(repoDir: string, base: string): Promise<string[]> {
  const tracked = await git(repoDir, ['diff', '--name-only', base]);
  const untracked = await git(repoDir, ['ls-files', '--others', '--exclude-standard']);
  return [...new Set([...tracked.split('\n'), ...untracked.split('\n')].filter(Boolean))].sort();
}

/** The files as they are now, to go back to with `restoreFiles`. Files the machine keeps out of commits are not in it. */
export async function saveFiles(repoDir: string): Promise<string> {
  await git(repoDir, ['add', '--all']);
  return git(repoDir, ['write-tree']);
}

export async function restoreFiles(repoDir: string, tree: string): Promise<void> {
  await git(repoDir, ['add', '--all']);
  await git(repoDir, ['read-tree', '--reset', '-u', tree]);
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
