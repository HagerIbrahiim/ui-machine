export type ProviderId = 'github' | 'bitbucket';

export interface Tokens {
  accessToken: string;
  refreshToken?: string | null;
  /** null: the token does not expire (GitHub OAuth Apps). */
  expiresAt?: Date | null;
}

export interface ProviderUser {
  /** Stable id at the provider (never the username, which can change). */
  id: string;
  username: string;
  name: string;
  avatarUrl: string | null;
}

export interface RepoInfo {
  provider: ProviderId;
  /** "owner/name" (GitHub) or "workspace/slug" (Bitbucket). */
  fullName: string;
  private: boolean;
  defaultBranch: string | null;
  updatedAt: string | null;
}

export type Permission = 'admin' | 'write' | 'read';

/** One code host. Everything the website needs from GitHub or Bitbucket, and nothing more. */
export interface RepoProvider {
  id: ProviderId;
  label: string;
  /** Where an organisation admin installs the app, when the provider needs that (GitHub Apps). */
  installUrl?: string;
  authorizationUrl(state: string): URL;
  exchangeCode(code: string): Promise<Tokens>;
  refresh(refreshToken: string): Promise<Tokens>;
  user(token: string): Promise<ProviderUser>;
  /** Repos the user can read, newest first. */
  repos(token: string): Promise<RepoInfo[]>;
  /** null when the user cannot read the repo (or it does not exist: the provider does not say which). */
  repo(token: string, fullName: string): Promise<{ info: RepoInfo; permission: Permission } | null>;
  branches(token: string, fullName: string, query?: string): Promise<string[]>;
}

/** The provider refused the token (revoked or expired): the user must connect that account again. */
export class ProviderAuthError extends Error {
  constructor(readonly provider: ProviderId) {
    super(`${provider} refused the saved login; connect the account again`);
    this.name = 'ProviderAuthError';
  }
}

export type Fetch = typeof fetch;

/** A JSON GET with the user's token. 401 → ProviderAuthError, 404 → null. */
export async function getJson<T>(
  fetchFn: Fetch,
  provider: ProviderId,
  url: string,
  token: string,
  extraHeaders: Record<string, string> = {},
): Promise<T | null> {
  const res = await fetchFn(url, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      'user-agent': 'ui-machine',
      ...extraHeaders,
    },
  });
  if (res.status === 401) throw new ProviderAuthError(provider);
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) throw new Error(`${provider} answered ${res.status} for ${new URL(url).pathname}`);
  return (await res.json()) as T;
}

/** Repo names are passed into URLs: only allow what the providers allow. */
export function checkFullName(fullName: string): string {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(fullName) || fullName.includes('..')) {
    throw new Error(`"${fullName}" is not a repo name`);
  }
  return fullName;
}
