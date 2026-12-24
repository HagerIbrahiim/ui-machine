import { GitHub } from 'arctic';
import {
  checkFullName,
  getJson,
  type Fetch,
  type Permission,
  type RepoInfo,
  type RepoProvider,
} from './types.ts';
import { refreshOrExplain } from './refresh.ts';

const API = 'https://api.github.com';
const HEADERS = { 'x-github-api-version': '2022-11-28' };
const MAX_PAGES = 10;

interface GhRepo {
  full_name: string;
  private: boolean;
  default_branch: string;
  pushed_at: string | null;
  permissions?: { admin: boolean; push: boolean; pull: boolean };
}

interface Installation {
  id: number;
}

/**
 * GitHub through a **GitHub App** (the "ui-machine[bot]"), used to log users in. Its permissions are set on
 * the app (phase 3: Contents read, Metadata read), and each organisation installs it once and picks the
 * repos. A user sees a repo only if both the user and the app can: the token can never do more than the
 * app is allowed, and it expires after 8 hours (refreshed automatically).
 */
export function githubProvider(o: {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  /** The app's URL name, for the "install it on your organisation" link. */
  appSlug?: string;
  fetch?: Fetch;
}): RepoProvider {
  const client = new GitHub(o.clientId, o.clientSecret, o.redirectUri);
  const f = o.fetch ?? fetch;
  const get = <T>(path: string, token: string) => getJson<T>(f, 'github', `${API}${path}`, token, HEADERS);

  /** Every page of a list. `key` picks the list out of an object answer ({ installations: [...] }). */
  async function pages<T>(path: string, token: string, key?: string): Promise<T[]> {
    const all: T[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const sep = path.includes('?') ? '&' : '?';
      const body = await get<unknown>(`${path}${sep}per_page=100&page=${page}`, token);
      const items = ((key ? (body as Record<string, unknown> | null)?.[key] : body) ?? []) as T[];
      all.push(...items);
      if (items.length < 100) break;
    }
    return all;
  }

  const info = (r: GhRepo): RepoInfo => ({
    provider: 'github',
    fullName: r.full_name,
    private: r.private,
    defaultBranch: r.default_branch,
    updatedAt: r.pushed_at,
  });

  const tokens = (t: Awaited<ReturnType<GitHub['validateAuthorizationCode']>>) => ({
    accessToken: t.accessToken(),
    refreshToken: t.hasRefreshToken() ? t.refreshToken() : null,
    // Apps that do not expire user tokens give no expiry.
    expiresAt: 'expires_in' in t.data ? t.accessTokenExpiresAt() : null,
  });

  return {
    id: 'github',
    label: 'GitHub',
    installUrl: o.appSlug
      ? `https://github.com/apps/${encodeURIComponent(o.appSlug)}/installations/new`
      : undefined,
    // A GitHub App takes no scopes: what it may do is set on the app itself.
    oauth: {
      authorizationUrl: (state) => client.createAuthorizationURL(state, []),
      exchangeCode: async (code) => tokens(await client.validateAuthorizationCode(code)),
      refresh: (refreshToken) =>
        refreshOrExplain('github', async () => tokens(await client.refreshAccessToken(refreshToken))),
    },
    async user(token) {
      const u = (await get<{ id: number; login: string; name: string | null; avatar_url: string }>(
        '/user',
        token,
      ))!;
      return { id: String(u.id), username: u.login, name: u.name || u.login, avatarUrl: u.avatar_url };
    },
    async repos(token) {
      const installs = await pages<Installation>('/user/installations', token, 'installations');
      const seen = new Map<string, RepoInfo>();
      for (const i of installs) {
        for (const r of await pages<GhRepo>(
          `/user/installations/${i.id}/repositories`,
          token,
          'repositories',
        )) {
          seen.set(r.full_name, info(r));
        }
      }
      return [...seen.values()].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
    },
    async repo(token, fullName) {
      const r = await get<GhRepo>(`/repos/${checkFullName(fullName)}`, token);
      if (!r?.permissions?.pull) return null;
      const permission: Permission = r.permissions.admin ? 'admin' : r.permissions.push ? 'write' : 'read';
      return { info: info(r), permission };
    },
    async branches(token, fullName, query) {
      const list = await pages<{ name: string }>(`/repos/${checkFullName(fullName)}/branches`, token);
      const q = query?.toLowerCase();
      return list.map((b) => b.name).filter((n) => !q || n.toLowerCase().includes(q));
    },
  };
}
