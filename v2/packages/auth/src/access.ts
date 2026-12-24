import {
  ProviderAuthError,
  ProviderUnavailableError,
  type Permission,
  type ProviderId,
  type RepoInfo,
  type RepoProvider,
} from '@uim/providers';
import { ensureProject, type KeyRing, type Sql } from '@uim/store';
import { providerToken } from './accounts.ts';

export type Providers = Partial<Record<ProviderId, RepoProvider>>;

export interface ProjectView {
  id: number;
  provider: ProviderId;
  repo: string;
  defaultBranch: string | null;
  permission: Permission;
}

/** Providers whose repos or projects are missing from a list, and why. */
export interface ProviderProblems {
  /** The saved login was refused: the user must connect the account again. */
  reconnect: ProviderId[];
  /** No answer right now: worth trying again in a minute. */
  unavailable: ProviderId[];
}

export const hasProblems = (p: ProviderProblems): boolean => p.reconnect.length + p.unavailable.length > 0;

/** Notes a provider's problem, so a list can still show the rest. Any other error is a bug: thrown on. */
function noteProblem(problems: ProviderProblems, id: ProviderId, e: unknown): void {
  const list =
    e instanceof ProviderAuthError
      ? problems.reconnect
      : e instanceof ProviderUnavailableError
        ? problems.unavailable
        : null;
  if (!list) throw e;
  if (list.includes(id)) return;
  list.push(id);
  console.warn((e as Error).message);
}

/** The user may not do this. The message is shown as is. */
export class NotAllowed extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotAllowed';
  }
}

/**
 * Who may see and do what, always asked from GitHub/Bitbucket (cached for a minute), so the website's
 * access is exactly the repo's access. Every page and action goes through here, on the server.
 */
export class Access {
  private readonly cache = new Map<string, { at: number; value: unknown }>();

  constructor(
    private readonly sql: Sql,
    private readonly keys: KeyRing,
    readonly providers: Providers,
    private readonly ttlMs = 60_000,
  ) {}

  private async cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.value as T;
    const value = await load();
    this.cache.set(key, { at: Date.now(), value });
    if (this.cache.size > 5000) this.cache.delete(this.cache.keys().next().value!);
    return value;
  }

  private provider(id: string): RepoProvider {
    const p = this.providers[id as ProviderId];
    if (!p) throw new NotAllowed(`${id} is not set up on this machine`);
    return p;
  }

  async token(userId: number, provider: ProviderId): Promise<string | null> {
    return providerToken(this.sql, this.keys, userId, this.provider(provider));
  }

  /** null: no access (or no account on that provider). */
  async permission(userId: number, provider: ProviderId, fullName: string): Promise<Permission | null> {
    return this.cached(`perm:${userId}:${provider}:${fullName}`, async () => {
      const token = await this.token(userId, provider);
      if (!token) return null;
      return (await this.provider(provider).repo(token, fullName))?.permission ?? null;
    });
  }

  /** Every repo the user can read, from every connected provider, newest first. */
  async myRepos(userId: number): Promise<{ repos: RepoInfo[] } & ProviderProblems> {
    const repos: RepoInfo[] = [];
    const problems: ProviderProblems = { reconnect: [], unavailable: [] };
    for (const id of Object.keys(this.providers) as ProviderId[]) {
      try {
        const token = await this.token(userId, id);
        if (!token) continue;
        repos.push(...(await this.cached(`repos:${userId}:${id}`, () => this.provider(id).repos(token))));
      } catch (e) {
        noteProblem(problems, id, e);
      }
    }
    repos.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
    return { repos, ...problems };
  }

  /** Anyone who can read the repo can add it; it then appears for every teammate with access. */
  async addProject(userId: number, provider: ProviderId, fullName: string): Promise<number> {
    const token = await this.token(userId, provider);
    const found = token ? await this.provider(provider).repo(token, fullName) : null;
    if (!found) throw new NotAllowed(`You cannot read ${fullName} on ${this.provider(provider).label}.`);
    const project = await ensureProject(this.sql, provider, found.info.fullName);
    await this.sql`
      UPDATE projects SET default_branch = ${found.info.defaultBranch}, added_by = COALESCE(added_by, ${userId})
      WHERE id = ${project.id}`;
    return project.id;
  }

  /** Projects on providers the user connected, that the user can read now. */
  async myProjects(userId: number): Promise<{ projects: ProjectView[] } & ProviderProblems> {
    const rows = await this.sql<
      Array<{ id: number; provider: ProviderId; repo: string; defaultBranch: string | null }>
    >`
      SELECT p.id::int, p.provider, p.repo, p.default_branch AS "defaultBranch"
      FROM projects p JOIN accounts a ON a.provider = p.provider AND a.user_id = ${userId}
      ORDER BY p.repo`;
    const problems: ProviderProblems = { reconnect: [], unavailable: [] };
    // The token first, once per provider: with a dead login, every project would try the same refresh in turn.
    const ready = new Set<ProviderId>();
    for (const id of new Set(rows.map((r) => r.provider))) {
      if (!this.providers[id]) continue;
      try {
        if (await this.token(userId, id)) ready.add(id);
      } catch (e) {
        noteProblem(problems, id, e);
      }
    }
    const views = await Promise.all(
      rows
        .filter((r) => ready.has(r.provider))
        .map(async (r) => {
          try {
            const permission = await this.permission(userId, r.provider, r.repo);
            return permission ? { ...r, permission } : null;
          } catch (e) {
            noteProblem(problems, r.provider, e);
            return null;
          }
        }),
    );
    return { projects: views.filter((v): v is ProjectView => v !== null), ...problems };
  }

  /** The project, if the user can read it. Otherwise "not found", so nobody learns which repos exist. */
  async project(userId: number, projectId: number): Promise<ProjectView> {
    const [r] = await this.sql<
      Array<{ id: number; provider: string; repo: string; defaultBranch: string | null }>
    >`
      SELECT id::int, provider, repo, default_branch AS "defaultBranch" FROM projects WHERE id = ${projectId}`;
    if (!r || r.provider === 'local') throw new NotAllowed('Project not found.');
    const permission = await this.permission(userId, r.provider as ProviderId, r.repo);
    if (!permission) throw new NotAllowed('Project not found.');
    return { ...r, provider: r.provider as ProviderId, permission };
  }

  /** The project with the permission asked from the provider again (not cached), at the moment of a change. */
  private async fresh(userId: number, projectId: number): Promise<ProjectView> {
    const p = await this.project(userId, projectId);
    this.cache.delete(`perm:${userId}:${p.provider}:${p.repo}`);
    const now = await this.permission(userId, p.provider, p.repo);
    if (!now) throw new NotAllowed('Project not found.');
    return { ...p, permission: now };
  }

  /** Repo admins only, checked fresh. */
  async requireAdmin(userId: number, projectId: number): Promise<ProjectView> {
    const p = await this.fresh(userId, projectId);
    if (p.permission !== 'admin')
      throw new NotAllowed(`Only admins of ${p.repo} can change its build values.`);
    return p;
  }

  /**
   * Repo write access, checked fresh. A job pushes a branch with the requester's own token, so a read-only
   * user would only learn at the very end that the push was refused.
   */
  async requireWriter(userId: number, projectId: number): Promise<ProjectView> {
    const p = await this.fresh(userId, projectId);
    if (p.permission === 'read')
      throw new NotAllowed(
        `You can read ${p.repo} but not push to it, and the screen arrives as a branch with a pull request. Ask a repo admin for write access.`,
      );
    return p;
  }

  /** True when `branch` exists on the repo right now (asked live, not cached). */
  async branchExists(userId: number, projectId: number, branch: string): Promise<boolean> {
    const p = await this.project(userId, projectId);
    const token = await this.token(userId, p.provider);
    const found = await this.provider(p.provider).branches(token!, p.repo, branch);
    return found.includes(branch);
  }

  async branches(userId: number, projectId: number, query?: string): Promise<string[]> {
    const p = await this.project(userId, projectId);
    const token = await this.token(userId, p.provider);
    return this.cached(`branches:${userId}:${projectId}:${query ?? ''}`, () =>
      this.provider(p.provider).branches(token!, p.repo, query),
    );
  }
}
