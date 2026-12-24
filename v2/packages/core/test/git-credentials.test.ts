import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cloneBranch, forgetCredentials, git, renewCredentials, withoutCredentials } from '../src/git.ts';

const TOKEN = 'tok-0123456789-secret';
const REMOTE = `https://x-token-auth:${TOKEN}@example.invalid/team/app.git`;

describe('clone credentials', () => {
  let root: string;
  const saved = { ...process.env };

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'uim-cred-'));
    const bare = join(root, 'origin.git');
    const seed = join(root, 'seed');
    await git(root, ['init', '--quiet', '--bare', '--initial-branch', 'main', bare]);
    await git(root, ['init', '--quiet', '--initial-branch', 'main', seed]);
    await writeFile(join(seed, 'a.txt'), 'a\n');
    await git(seed, ['add', '.']);
    await git(seed, ['commit', '--quiet', '-m', 'seed']);
    await git(seed, ['push', '--quiet', bare, 'main']);
    // git turns the URL *with the token* into the local bare repo, so nothing goes online. The URL without
    // the token leads nowhere: a command reaches the repo only if the token was given to it.
    Object.assign(process.env, {
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: `url.${bare}.insteadOf`,
      GIT_CONFIG_VALUE_0: REMOTE,
    });
  });

  afterAll(async () => {
    process.env = saved;
    await rm(root, { recursive: true, force: true });
  });

  it('strips user and password from a URL', () => {
    expect(withoutCredentials(REMOTE)).toBe('https://example.invalid/team/app.git');
    expect(withoutCredentials('https://example.invalid/x.git')).toBeNull();
    expect(withoutCredentials('/repos/repo.git')).toBeNull();
  });

  it('keeps the token out of the repo folder, and still pushes with it', async () => {
    const dir = join(root, 'job', 'repo');
    await cloneBranch(REMOTE, 'main', dir);
    const config = await readFile(join(dir, '.git', 'config'), 'utf8');
    expect(config).not.toContain(TOKEN);
    expect(config).toContain('url = https://example.invalid/team/app.git');

    await git(dir, ['checkout', '--quiet', '-b', 'ui-machine/card-abc123']);
    await writeFile(join(dir, 'b.txt'), 'b\n');
    await git(dir, ['add', '.']);
    await git(dir, ['commit', '--quiet', '-m', 'card']);
    await git(dir, ['push', '--quiet', 'origin', 'HEAD:refs/heads/ui-machine/card-abc123']);
    const heads = await git(dir, ['ls-remote', '--heads', 'origin']);
    expect(heads).toContain('refs/heads/ui-machine/card-abc123');

    forgetCredentials(dir);
    // Forgotten: git now gets the plain URL, which cannot reach the repo.
    await expect(git(dir, ['ls-remote', '--heads', 'origin'])).rejects.toThrow();
  });

  it('pushes with a new login when the first one ran out', async () => {
    const dir = join(root, 'job3', 'repo');
    await cloneBranch(REMOTE, 'main', dir);
    renewCredentials(dir, REMOTE.replace(TOKEN, 'old'));
    await expect(git(dir, ['ls-remote', '--heads', 'origin'])).rejects.toThrow();
    renewCredentials(dir, REMOTE);
    expect(await git(dir, ['ls-remote', '--heads', 'origin'])).toContain('refs/heads/main');
    forgetCredentials(dir);
  });

  it('never shows the token in an error', async () => {
    const dir = join(root, 'job2', 'repo');
    await cloneBranch(REMOTE, 'main', dir);
    const err = await git(dir, ['push', 'origin', 'refs/heads/no-such-branch']).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toContain(TOKEN);
    forgetCredentials(dir);
  });
});
