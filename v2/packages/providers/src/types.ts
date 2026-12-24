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

/** Logging in on the provider's own page. Needs an app registered at the provider. */
export interface OAuthLogin {
  authorizationUrl(state: string): URL;
  exchangeCode(code: string): Promise<Tokens>;
  refresh(refreshToken: string): Promise<Tokens>;
}

/** Logging in with a token the person makes in their own account. Needs no app. */
export interface PersonalTokenLogin {
  /** The provider's page where the person makes the token. */
  createUrl: string;
  /** What the token must be allowed to do. */
  scopes: readonly string[];
  /**
   * The scopes this token lacks, as far as reading can tell: a missing write scope only shows when something
   * is written. A token the provider does not know → ProviderAuthError.
   */
  missingScopes(token: string): Promise<string[]>;
}

/** One code host. Everything the website needs from GitHub or Bitbucket, and nothing more. */
export interface RepoProvider {
  id: ProviderId;
  label: string;
  /** Where an organisation admin installs the app, when the provider needs that (GitHub Apps). */
  installUrl?: string;
  /** Only when this machine has an app at the provider. */
  oauth?: OAuthLogin;
  /** Only when the provider has such tokens and we use them. */
  personalToken?: PersonalTokenLogin;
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

/** The provider gave no usable answer (offline, too slow, or broken). The saved login is still good. */
export class ProviderUnavailableError extends Error {
  constructor(
    readonly provider: ProviderId,
    reason: string,
    options?: ErrorOptions,
  ) {
    super(`${provider} did not answer (${reason}); try again in a minute`, options);
    this.name = 'ProviderUnavailableError';
  }
}

export type Fetch = typeof fetch;

/** How long to wait for an answer: a page must not hang because GitHub or Bitbucket does. */
export const ANSWER_MS = 15_000;

/**
 * A JSON GET with the user's token. 401 → ProviderAuthError, 403 and 404 → null, no usable answer →
 * ProviderUnavailableError.
 */
export async function getJson<T>(
  fetchFn: Fetch,
  provider: ProviderId,
  url: string,
  token: string,
  extraHeaders: Record<string, string> = {},
): Promise<T | null> {
  const unavailable = (cause: unknown) =>
    new ProviderUnavailableError(provider, (cause as Error).message, { cause });
  const res = await fetchFn(url, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      'user-agent': 'ui-machine',
      ...extraHeaders,
    },
    signal: AbortSignal.timeout(ANSWER_MS),
  }).catch((e: unknown) => {
    throw unavailable(e);
  });
  if (res.status === 401) throw new ProviderAuthError(provider);
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) throw new ProviderUnavailableError(provider, `${res.status} for ${new URL(url).pathname}`);
  return (await res.json().catch((e: unknown) => {
    throw unavailable(e);
  })) as T;
}

/** Repo names are passed into URLs: only allow what the providers allow. */
export function checkFullName(fullName: string): string {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(fullName) || fullName.includes('..')) {
    throw new Error(`"${fullName}" is not a repo name`);
  }
  return fullName;
}

/**
 * A JSON POST with the user's token. 401 → ProviderAuthError; any other failure throws with the provider's own
 * message (cut short), which never holds the token.
 */
export async function postJson<T>(
  fetchFn: Fetch,
  provider: ProviderId,
  url: string,
  token: string,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<T> {
  const res = await fetchFn(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      'content-type': 'application/json',
      'user-agent': 'ui-machine',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
  if (res.status === 401) throw new ProviderAuthError(provider);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`${provider} refused (${res.status}): ${providerMessage(text)}`);
  }
  return (await res.json()) as T;
}

/** The readable part of an error answer from GitHub or Bitbucket. */
function providerMessage(text: string): string {
  try {
    const j = JSON.parse(text) as {
      message?: string;
      errors?: Array<{ message?: string }>;
      error?: { message?: string };
    };
    const parts = [j.message, j.error?.message, ...(j.errors ?? []).map((e) => e.message)].filter(Boolean);
    if (parts.length > 0) return parts.join('; ').slice(0, 300);
  } catch {
    // not JSON
  }
  return text.slice(0, 300) || 'no details';
}
