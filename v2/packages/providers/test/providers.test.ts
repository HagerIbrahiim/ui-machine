import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ProviderAuthError,
  ProviderUnavailableError,
  bitbucketProvider,
  checkFullName,
  githubProvider,
  type Fetch,
} from '@uim/providers';
import { newPendingLogin, readPendingLogin, sameState } from '@uim/auth';

/** A fake HTTP server: path (with query) → JSON body or status. Records every call. */
function fakeHttp(routes: Record<string, unknown>) {
  const calls: Array<{ url: string; auth: string | null }> = [];
  const fn: Fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, auth: new Headers(init?.headers).get('authorization') });
    const u = new URL(url);
    const key = `${u.pathname}${u.search}`;
    const hit = Object.entries(routes).find(
      ([k]) => key === k || (k.endsWith('*') && key.startsWith(k.slice(0, -1))),
    );
    if (!hit) return new Response('{}', { status: 404 });
    const body = hit[1];
    if (typeof body === 'number') return new Response('{}', { status: body });
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { fn, calls };
}

const app = { clientId: 'id', clientSecret: 'secret', redirectUri: 'http://localhost:3000/cb' };
const options = (fetch: Fetch) => ({ app, fetch });
const githubOptions = (fetch: Fetch) => ({ ...app, fetch });

describe('when a provider refuses or does not answer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** The login library calls the global fetch. */
  const refreshWith = (answer: () => Promise<Response>) => {
    vi.stubGlobal('fetch', answer);
    return bitbucketProvider(options(fetch)).oauth!.refresh('old');
  };
  const json = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

  it('asks to connect again only when the refresh is refused', async () => {
    await expect(refreshWith(json(400, { error: 'invalid_grant' }))).rejects.toThrow(ProviderAuthError);
    await expect(refreshWith(json(401, {}))).rejects.toThrow(ProviderAuthError);
  });

  it('does not blame the login when the refresh gets no real answer', async () => {
    const offline = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(refreshWith(offline)).rejects.toThrow(ProviderUnavailableError);
    await expect(refreshWith(json(503, {}))).rejects.toThrow(ProviderUnavailableError);
  });

  it('stops waiting for a refresh that never answers', async () => {
    vi.useFakeTimers();
    const waiting = expect(refreshWith(() => new Promise(() => {}))).rejects.toThrow(
      ProviderUnavailableError,
    );
    await vi.advanceTimersByTimeAsync(60_000);
    await waiting;
  });

  it('says the provider is unavailable for a broken answer, and gives every read a time limit', async () => {
    const signals: unknown[] = [];
    const down: Fetch = async (_url, init) => {
      signals.push(init?.signal);
      return new Response('<html>', { status: signals.length === 1 ? 503 : 200 });
    };
    const bb = bitbucketProvider(options(down));
    await expect(bb.user('t')).rejects.toThrow(ProviderUnavailableError);
    await expect(bb.user('t')).rejects.toThrow(ProviderUnavailableError);
    expect(signals.every((s) => s instanceof AbortSignal)).toBe(true);
  });
});

describe('GitHub (GitHub App)', () => {
  it('asks for no scopes (the app sets its permissions) and maps the user', async () => {
    const http = fakeHttp({ '/user': { id: 42, login: 'hager', name: null, avatar_url: 'a.png' } });
    const gh = githubProvider({ ...githubOptions(http.fn), appSlug: 'ui-machine' });
    const url = gh.oauth!.authorizationUrl('st4te');
    expect(url.host).toBe('github.com');
    expect(url.searchParams.has('scope')).toBe(false);
    expect(url.searchParams.get('state')).toBe('st4te');
    expect(gh.installUrl).toBe('https://github.com/apps/ui-machine/installations/new');
    expect(await gh.user('tok')).toEqual({ id: '42', username: 'hager', name: 'hager', avatarUrl: 'a.png' });
    expect(http.calls[0]!.auth).toBe('Bearer tok');
  });

  it('maps repo permissions, and hides repos the user cannot read', async () => {
    const repo = (permissions: object) => ({
      full_name: 'o/r',
      private: true,
      default_branch: 'main',
      pushed_at: null,
      permissions,
    });
    const cases: Array<[object, string | null]> = [
      [{ admin: true, push: true, pull: true }, 'admin'],
      [{ admin: false, push: true, pull: true }, 'write'],
      [{ admin: false, push: false, pull: true }, 'read'],
    ];
    for (const [perms, expected] of cases) {
      const gh = githubProvider(githubOptions(fakeHttp({ '/repos/o/r': repo(perms) }).fn));
      expect((await gh.repo('t', 'o/r'))?.permission).toBe(expected);
    }
    expect(await githubProvider(githubOptions(fakeHttp({}).fn)).repo('t', 'o/r')).toBeNull();
  });

  it('lists only repos of the app installations the user can see, without repeats, every page', async () => {
    const repos = (n: number, from: number, pushed: string) =>
      Array.from({ length: n }, (_, i) => ({
        full_name: `o/r${from + i}`,
        private: true,
        default_branch: 'main',
        pushed_at: pushed,
      }));
    const http = fakeHttp({
      '/user/installations?per_page=100&page=1': { installations: [{ id: 1 }, { id: 2 }] },
      '/user/installations/1/repositories?per_page=100&page=1': { repositories: repos(100, 0, '2026-01-01') },
      '/user/installations/1/repositories?per_page=100&page=2': { repositories: repos(2, 100, '2026-01-01') },
      '/user/installations/2/repositories?per_page=100&page=1': {
        repositories: [...repos(1, 0, '2026-01-01'), ...repos(1, 500, '2026-12-01')],
      },
    });
    const list = await githubProvider(githubOptions(http.fn)).repos('t');
    expect(list).toHaveLength(103);
    expect(list[0]!.fullName).toBe('o/r500');
  });

  it('sees nothing when the app is installed nowhere', async () => {
    const http = fakeHttp({ '/user/installations?per_page=100&page=1': { installations: [] } });
    expect(await githubProvider(githubOptions(http.fn)).repos('t')).toEqual([]);
  });

  it('turns a refused token into "connect again"', async () => {
    const gh = githubProvider(githubOptions(fakeHttp({ '/user': 401 }).fn));
    await expect(gh.user('t')).rejects.toThrow(ProviderAuthError);
  });
});

describe('Bitbucket', () => {
  const API = 'https://api.bitbucket.org/2.0';

  it('lists repos of every workspace, newest first, following next pages', async () => {
    const http = fakeHttp({
      '/2.0/user/workspaces?pagelen=100': {
        values: [{ workspace: { slug: 'trianglz' } }, { workspace: { slug: 'me' } }],
      },
      '/2.0/repositories/trianglz?role=member&sort=-updated_on&pagelen=100': {
        values: [
          { full_name: 'trianglz/mobil-care', mainbranch: { name: 'develop' }, updated_on: '2026-12-01' },
        ],
        next: `${API}/repositories/trianglz?role=member&page=2`,
      },
      '/2.0/repositories/trianglz?role=member&page=2': {
        values: [{ full_name: 'trianglz/old', updated_on: '2025-01-01' }],
      },
      '/2.0/repositories/me?role=member&sort=-updated_on&pagelen=100': {
        values: [{ full_name: 'me/new', updated_on: '2026-12-19' }],
      },
    });
    const repos = await bitbucketProvider(options(http.fn)).repos('t');
    expect(repos.map((r) => r.fullName)).toEqual(['me/new', 'trianglz/mobil-care', 'trianglz/old']);
    expect(repos[1]!.defaultBranch).toBe('develop');
  });

  it('falls back to the older workspaces endpoint', async () => {
    const http = fakeHttp({
      '/2.0/workspaces?role=member&pagelen=100': { values: [{ slug: 'w' }] },
      '/2.0/repositories/w?role=member&sort=-updated_on&pagelen=100': { values: [{ full_name: 'w/r' }] },
    });
    expect((await bitbucketProvider(options(http.fn)).repos('t')).map((r) => r.fullName)).toEqual(['w/r']);
  });

  it('never follows a next page to another host (the token would leak)', async () => {
    const http = fakeHttp({
      '/2.0/user/workspaces?pagelen=100': {
        values: [{ workspace: { slug: 'w' } }],
        next: 'https://evil.example/2.0/x',
      },
    });
    await expect(bitbucketProvider(options(http.fn)).repos('t')).rejects.toThrow('another host');
    expect(http.calls.every((c) => c.url.startsWith(API))).toBe(true);
  });

  it('reads the permission from the workspace endpoint', async () => {
    const q = encodeURIComponent('repository.full_name="w/r"');
    const http = fakeHttp({
      '/2.0/repositories/w/r': { full_name: 'w/r', mainbranch: { name: 'main' } },
      [`/2.0/user/workspaces/w/permissions/repositories?q=${q}`]: { values: [{ permission: 'admin' }] },
    });
    expect(await bitbucketProvider(options(http.fn)).repo('t', 'w/r')).toMatchObject({ permission: 'admin' });
  });

  it('searches branches safely, one page only', async () => {
    const http = fakeHttp({
      '/2.0/repositories/w/r/refs/branches*': { values: [{ name: 'release-18' }], next: `${API}/x` },
    });
    expect(await bitbucketProvider(options(http.fn)).branches('t', 'w/r', 'rel"ease')).toEqual([
      'release-18',
    ]);
    expect(http.calls).toHaveLength(1);
    expect(decodeURIComponent(http.calls[0]!.url)).toContain('name ~ "release"');
  });
});

describe('Bitbucket with a personal token', () => {
  const WORKSPACES = '/2.0/user/workspaces?pagelen=1';
  const REPOS = '/2.0/repositories/w?role=member&pagelen=1';
  const good = {
    '/2.0/user': { uuid: '{u}' },
    [WORKSPACES]: { values: [{ workspace: { slug: 'w' } }] },
    [REPOS]: { values: [] },
  };
  const missing = (routes: Record<string, unknown>) =>
    bitbucketProvider({ fetch: fakeHttp(routes).fn }).personalToken!.missingScopes('t');

  it('needs no app: there is no OAuth login without one', () => {
    const bb = bitbucketProvider({});
    expect(bb.oauth).toBeUndefined();
    expect(bb.personalToken!.createUrl).toMatch(/^https:\/\/id\.atlassian\.com\//);
  });

  it('names the read scopes a token does not have', async () => {
    expect(await missing(good)).toEqual([]);
    expect(await missing({ ...good, '/2.0/user': 403 })).toEqual(['read:user:bitbucket']);
    expect(await missing({ ...good, [WORKSPACES]: 403 })).toEqual(['read:workspace:bitbucket']);
    expect(await missing({ ...good, [REPOS]: 403 })).toEqual(['read:repository:bitbucket']);
  });

  it('accepts a person who is in no workspace', async () => {
    expect(await missing({ ...good, [WORKSPACES]: { values: [] } })).toEqual([]);
  });

  it('does not take a refused token for a missing scope', async () => {
    await expect(missing({ ...good, '/2.0/user': 401 })).rejects.toThrow(ProviderAuthError);
  });
});

describe('safety helpers', () => {
  it('accepts only real repo names', () => {
    expect(checkFullName('trianglz/mobil-care_2.0')).toBe('trianglz/mobil-care_2.0');
    for (const bad of ['a/b/c', '../x', 'a/..', 'a b/c', 'a/b?x=1', 'a'])
      expect(() => checkFullName(bad)).toThrow();
  });

  it('checks the login state', () => {
    const p = newPendingLogin('github', 'link');
    expect(readPendingLogin(JSON.stringify(p))).toEqual(p);
    expect(readPendingLogin('{"state":1}')).toBeNull();
    expect(readPendingLogin('not json')).toBeNull();
    expect(readPendingLogin(undefined)).toBeNull();
    expect(sameState(p.state, p.state)).toBe(true);
    expect(sameState(p.state, `${p.state}x`)).toBe(false);
    expect(
      sameState(
        p.state,
        p.state.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a')),
      ),
    ).toBe(false);
  });
});
