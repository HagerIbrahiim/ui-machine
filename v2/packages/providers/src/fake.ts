import {
  ProviderAuthError,
  ProviderUnavailableError,
  type OAuthLogin,
  type Permission,
  type PersonalTokenLogin,
  type ProviderId,
  type ProviderUser,
  type RepoInfo,
  type RepoProvider,
} from './types.ts';

/** An in-memory GitHub/Bitbucket for tests. `codes` maps an OAuth code to the user it logs in. */
export class FakeProvider implements RepoProvider {
  readonly label: string;
  readonly users = new Map<string, ProviderUser>();
  /** token → user id */
  readonly tokens = new Map<string, string>();
  readonly codes = new Map<string, string>();
  /** user id → repo full name → permission */
  readonly access = new Map<string, Map<string, Permission>>();
  readonly repoBranches = new Map<string, string[]>();
  calls = 0;
  /** true: the provider answers nothing. */
  down = false;
  /** Scopes a personal token lacks. */
  missing: string[] = [];
  readonly oauth: OAuthLogin = {
    authorizationUrl: (state) => new URL(`https://${this.id}.example/authorize?state=${state}`),
    exchangeCode: (code) => this.exchangeCode(code),
    refresh: (refreshToken) => this.refresh(refreshToken),
  };
  /** Only Bitbucket has them, like the real ones. */
  readonly personalToken?: PersonalTokenLogin;
  private n = 0;

  constructor(readonly id: ProviderId) {
    this.label = id === 'github' ? 'GitHub' : 'Bitbucket';
    if (id === 'bitbucket')
      this.personalToken = {
        createUrl: 'https://bitbucket.example/tokens',
        scopes: ['read:user:bitbucket'],
        missingScopes: async (token) => {
          this.who(token);
          return this.missing;
        },
      };
  }

  addUser(u: ProviderUser, repos: Record<string, Permission> = {}): string {
    this.users.set(u.id, u);
    this.access.set(u.id, new Map(Object.entries(repos)));
    const code = `code-${u.id}`;
    this.codes.set(code, u.id);
    return code;
  }

  private async exchangeCode(code: string) {
    const userId = this.codes.get(code);
    if (!userId) throw new Error('bad code');
    const token = `${this.id}-token-${++this.n}`;
    this.tokens.set(token, userId);
    return {
      accessToken: token,
      refreshToken: `refresh-${token}`,
      expiresAt: new Date(Date.now() + 3600_000),
    };
  }

  private async refresh(refreshToken: string) {
    this.mustBeUp();
    const old = refreshToken.replace(/^refresh-/, '');
    const userId = this.tokens.get(old);
    if (!userId) throw new ProviderAuthError(this.id);
    const token = `${this.id}-token-${++this.n}`;
    this.tokens.set(token, userId);
    return {
      accessToken: token,
      refreshToken: `refresh-${token}`,
      expiresAt: new Date(Date.now() + 3600_000),
    };
  }

  private mustBeUp(): void {
    if (this.down) throw new ProviderUnavailableError(this.id, 'down');
  }

  private who(token: string): string {
    this.calls++;
    this.mustBeUp();
    const id = this.tokens.get(token);
    if (!id) throw new ProviderAuthError(this.id);
    return id;
  }

  async user(token: string) {
    return this.users.get(this.who(token))!;
  }

  private info(fullName: string): RepoInfo {
    return { provider: this.id, fullName, private: true, defaultBranch: 'main', updatedAt: null };
  }

  async repos(token: string) {
    return [...(this.access.get(this.who(token)) ?? new Map()).keys()].map((r) => this.info(r));
  }

  async repo(token: string, fullName: string) {
    const p = this.access.get(this.who(token))?.get(fullName);
    return p ? { info: this.info(fullName), permission: p } : null;
  }

  async branches(token: string, fullName: string, query?: string) {
    this.who(token);
    return (this.repoBranches.get(fullName) ?? ['main']).filter((b) => !query || b.includes(query));
  }
}
