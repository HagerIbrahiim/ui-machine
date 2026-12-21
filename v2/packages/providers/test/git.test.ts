import { describe, expect, it } from 'vitest';
import { ProviderAuthError, bitbucketGit, githubGit, repoGit, type Fetch } from '@uim/providers';

const TOKEN = 'tok/with+odd=chars';

/** Answers every request with `status` and `body`, and records what was sent. */
function fakeHttp(status: number, body: unknown) {
  const calls: Array<{ url: string; method?: string; auth: string | null; body: unknown }> = [];
  const fn: Fetch = async (input, init) => {
    calls.push({
      url: String(input),
      method: init?.method,
      auth: new Headers(init?.headers).get('authorization'),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { fn, calls };
}

const PR = {
  repo: 'team/app',
  source: 'ui-machine/card-abc123',
  target: 'release-18',
  title: 'UI: Card',
  body: '# r',
};

describe('GitHub git', () => {
  it('clones with the token as an x-access-token password', async () => {
    expect(await githubGit(TOKEN).remoteUrl('team/app')).toBe(
      `https://x-access-token:${encodeURIComponent(TOKEN)}@github.com/team/app.git`,
    );
  });

  it('opens the pull request with the token, from the branch into the base', async () => {
    const http = fakeHttp(201, { html_url: 'https://github.com/team/app/pull/7' });
    const pr = await githubGit(TOKEN, http.fn).openPullRequest(PR);
    expect(pr.url).toBe('https://github.com/team/app/pull/7');
    expect(http.calls).toEqual([
      {
        url: 'https://api.github.com/repos/team/app/pulls',
        method: 'POST',
        auth: `Bearer ${TOKEN}`,
        body: { title: 'UI: Card', head: 'ui-machine/card-abc123', base: 'release-18', body: '# r' },
      },
    ]);
  });

  it('links pictures on a branch with a slash in its name', () => {
    expect(githubGit(TOKEN).fileUrl('team/app', 'ui-machine/reports', 'job 1/a.png')).toBe(
      'https://github.com/team/app/raw/ui-machine/reports/job%201/a.png',
    );
  });

  it("shows GitHub's own reason when it refuses", async () => {
    const http = fakeHttp(422, {
      message: 'Validation Failed',
      errors: [{ message: 'A pull request already exists for team:ui-machine/card-abc123.' }],
    });
    await expect(githubGit(TOKEN, http.fn).openPullRequest(PR)).rejects.toThrow(
      /github refused \(422\): Validation Failed; A pull request already exists/,
    );
  });
});

describe('Bitbucket git', () => {
  it('clones with the token as an x-token-auth password', async () => {
    expect(await bitbucketGit(TOKEN).remoteUrl('team/app')).toBe(
      `https://x-token-auth:${encodeURIComponent(TOKEN)}@bitbucket.org/team/app.git`,
    );
  });

  it('opens the pull request with the token, from the branch into the base', async () => {
    const http = fakeHttp(201, {
      links: { html: { href: 'https://bitbucket.org/team/app/pull-requests/3' } },
    });
    const pr = await bitbucketGit(TOKEN, http.fn).openPullRequest(PR);
    expect(pr.url).toBe('https://bitbucket.org/team/app/pull-requests/3');
    expect(http.calls[0]).toEqual({
      url: 'https://api.bitbucket.org/2.0/repositories/team/app/pullrequests',
      method: 'POST',
      auth: `Bearer ${TOKEN}`,
      body: {
        title: 'UI: Card',
        description: '# r',
        source: { branch: { name: 'ui-machine/card-abc123' } },
        destination: { branch: { name: 'release-18' } },
        close_source_branch: false,
      },
    });
  });

  it('asks to connect again when the token is refused', async () => {
    await expect(bitbucketGit(TOKEN, fakeHttp(401, {}).fn).openPullRequest(PR)).rejects.toBeInstanceOf(
      ProviderAuthError,
    );
  });

  it("shows Bitbucket's own reason, never the token", async () => {
    const http = fakeHttp(403, {
      error: { message: 'Your credentials lack one or more required privilege scopes.' },
    });
    const err = await bitbucketGit(TOKEN, http.fn)
      .openPullRequest(PR)
      .catch((e: Error) => e);
    expect((err as Error).message).toMatch(/bitbucket refused \(403\): Your credentials lack/);
    expect((err as Error).message).not.toContain(TOKEN);
  });
});

describe('repo names', () => {
  it('refuses a name that could change the URL', async () => {
    await expect(repoGit('github', TOKEN).remoteUrl('team/app@evil.com')).rejects.toThrow(/not a repo name/);
    await expect(repoGit('bitbucket', TOKEN).remoteUrl('../x')).rejects.toThrow(/not a repo name/);
  });
});
