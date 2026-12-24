import { Bitbucket } from 'arctic';
import {
  checkFullName,
  getJson,
  type Fetch,
  type OAuthLogin,
  type Permission,
  type RepoInfo,
  type RepoProvider,
} from './types.ts';
import { refreshOrExplain } from './refresh.ts';

const API = 'https://api.bitbucket.org/2.0';
const MAX_PAGES = 10;

interface BbRepo {
  full_name: string;
  is_private?: boolean;
  mainbranch?: { name: string } | null;
  updated_on?: string | null;
}

interface Page<T> {
  values: T[];
  next?: string;
}

interface OAuthApp {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

/** Read and write are separate here: a write scope does not include the read one. */
const TOKEN_SCOPES = [
  'read:user:bitbucket',
  'read:workspace:bitbucket',
  'read:repository:bitbucket',
  'write:repository:bitbucket',
  'read:pullrequest:bitbucket',
  'write:pullrequest:bitbucket',
] as const;

/** Access tokens last about 2 hours and are refreshed with the refresh token. */
function oauthLogin(app: OAuthApp): OAuthLogin {
  const client = new Bitbucket(app.clientId, app.clientSecret, app.redirectUri);
  const tokens = (t: Awaited<ReturnType<Bitbucket['validateAuthorizationCode']>>) => ({
    accessToken: t.accessToken(),
    refreshToken: t.hasRefreshToken() ? t.refreshToken() : null,
    expiresAt: t.accessTokenExpiresAt(),
  });
  return {
    authorizationUrl: (state) => client.createAuthorizationURL(state),
    exchangeCode: async (code) => tokens(await client.validateAuthorizationCode(code)),
    refresh: (refreshToken) =>
      refreshOrExplain('bitbucket', async () => tokens(await client.refreshAccessToken(refreshToken))),
  };
}

/**
 * Bitbucket Cloud. A person logs in with a personal API token, or, when this machine has an OAuth app, on
 * Bitbucket's own page. Bitbucket takes both kinds of token the same way, so nothing else has to know which.
 */
export function bitbucketProvider(o: { app?: OAuthApp; fetch?: Fetch }): RepoProvider {
  const f = o.fetch ?? fetch;

  /** Follows `next` links, which Bitbucket gives as full URLs on its own API host only. */
  async function all<T>(first: string, token: string, maxPages = MAX_PAGES): Promise<T[] | null> {
    const out: T[] = [];
    let url: string | undefined = `${API}${first}`;
    for (let i = 0; url && i < maxPages; i++) {
      if (!url.startsWith(`${API}/`)) throw new Error('Bitbucket gave a next page on another host');
      const page: Page<T> | null = await getJson<Page<T>>(f, 'bitbucket', url, token);
      if (!page) return i === 0 ? null : out;
      out.push(...page.values);
      url = page.next;
    }
    return out;
  }

  const info = (r: BbRepo): RepoInfo => ({
    provider: 'bitbucket',
    fullName: r.full_name,
    private: r.is_private ?? true,
    defaultBranch: r.mainbranch?.name ?? null,
    updatedAt: r.updated_on ?? null,
  });

  async function missingScopes(token: string): Promise<string[]> {
    const get = <T>(path: string) => getJson<T>(f, 'bitbucket', `${API}${path}`, token);
    const missing: string[] = [];
    if (!(await get('/user'))) missing.push('read:user:bitbucket');
    const mine = await get<Page<{ workspace: { slug: string } }>>('/user/workspaces?pagelen=1');
    if (!mine) missing.push('read:workspace:bitbucket');
    const ws = mine?.values[0]?.workspace.slug;
    if (ws && !(await get(`/repositories/${encodeURIComponent(ws)}?role=member&pagelen=1`)))
      missing.push('read:repository:bitbucket');
    return missing;
  }

  async function workspaces(token: string): Promise<string[]> {
    // The newer per-user endpoint first; the older one as a fallback.
    const mine = await all<{ workspace: { slug: string } }>('/user/workspaces?pagelen=100', token);
    if (mine) return mine.map((w) => w.workspace.slug);
    const old = await all<{ slug: string }>('/workspaces?role=member&pagelen=100', token);
    return (old ?? []).map((w) => w.slug);
  }

  async function permission(token: string, fullName: string): Promise<Permission | null> {
    const ws = fullName.split('/')[0]!;
    const q = encodeURIComponent(`repository.full_name="${fullName}"`);
    const scoped = await all<{ permission: Permission }>(
      `/user/workspaces/${ws}/permissions/repositories?q=${q}`,
      token,
    );
    const rows =
      scoped ?? (await all<{ permission: Permission }>(`/user/permissions/repositories?q=${q}`, token)) ?? [];
    return rows[0]?.permission ?? null;
  }

  return {
    id: 'bitbucket',
    label: 'Bitbucket',
    oauth: o.app && oauthLogin(o.app),
    personalToken: {
      createUrl: 'https://id.atlassian.com/manage-profile/security/api-tokens',
      scopes: TOKEN_SCOPES,
      missingScopes,
    },
    async user(token) {
      const u = (await getJson<{
        uuid: string;
        username?: string;
        nickname?: string;
        display_name?: string;
        links?: { avatar?: { href?: string } };
      }>(f, 'bitbucket', `${API}/user`, token))!;
      const username = u.username || u.nickname || u.uuid;
      return {
        id: u.uuid,
        username,
        name: u.display_name || username,
        avatarUrl: u.links?.avatar?.href ?? null,
      };
    },
    async repos(token) {
      const out: RepoInfo[] = [];
      for (const ws of await workspaces(token)) {
        const list = await all<BbRepo>(
          `/repositories/${encodeURIComponent(ws)}?role=member&sort=-updated_on&pagelen=100`,
          token,
        );
        out.push(...(list ?? []).map(info));
      }
      return out.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
    },
    async repo(token, fullName) {
      const r = await getJson<BbRepo>(
        f,
        'bitbucket',
        `${API}/repositories/${checkFullName(fullName)}`,
        token,
      );
      if (!r) return null;
      const p = await permission(token, fullName);
      if (!p) return null;
      return { info: info(r), permission: p };
    },
    async branches(token, fullName, query) {
      const q = query ? `&q=${encodeURIComponent(`name ~ "${query.replace(/["\\]/g, '')}"`)}` : '';
      const list = await all<{ name: string }>(
        `/repositories/${checkFullName(fullName)}/refs/branches?sort=-target.date&pagelen=100${q}`,
        token,
        1, // the 100 newest (or best matches); big repos have over a thousand branches
      );
      return (list ?? []).map((b) => b.name);
    },
  };
}
