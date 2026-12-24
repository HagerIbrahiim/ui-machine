import { describe, expect, it } from 'vitest';
import { FakeProvider, ProviderAuthError, ProviderUnavailableError } from '@uim/providers';
import { KeyRing } from '@uim/store';
import {
  Access,
  LoginRefused,
  NotAllowed,
  completeLogin,
  createSession,
  deleteSession,
  disconnect,
  linkedAccounts,
  providerToken,
  validateSession,
} from '@uim/auth';
import { freshDb, hasDb } from '../../store/test/helpers.ts';

describe.skipIf(!hasDb)('auth', async () => {
  const sql = hasDb ? await freshDb() : (null as never);
  const keys = new KeyRing(KeyRing.generate());

  const setup = () => {
    const github = new FakeProvider('github');
    const bitbucket = new FakeProvider('bitbucket');
    return { github, bitbucket, access: new Access(sql, keys, { github, bitbucket }) };
  };
  let n = 0;
  const person = (p: FakeProvider, repos: Record<string, 'admin' | 'write' | 'read'> = {}) => {
    const id = `u${++n}`;
    const code = p.addUser({ id, username: `${p.id}-${id}`, name: `Person ${id}`, avatarUrl: null }, repos);
    return {
      id,
      login: async (current: number | null = null) =>
        completeLogin(sql, keys, p, await p.exchangeCode(code), current),
    };
  };

  describe('sessions', () => {
    it('logs in with a token whose hash only is stored, and logs out', async () => {
      const { github } = setup();
      const { userId } = await person(github).login();
      const { token } = await createSession(sql, userId);
      expect((await validateSession(sql, token))!.user.id).toBe(userId);
      const stored = await sql`SELECT id_hash FROM sessions`;
      expect(JSON.stringify(stored)).not.toContain(token);
      await deleteSession(sql, token);
      expect(await validateSession(sql, token)).toBeNull();
      expect(await validateSession(sql, 'made-up')).toBeNull();
      expect(await validateSession(sql, undefined)).toBeNull();
    });

    it('ends expired sessions and extends active ones', async () => {
      const { github } = setup();
      const { userId } = await person(github).login();
      const old = await createSession(sql, userId);
      await sql`UPDATE sessions SET expires_at = now() - interval '1 minute'`;
      expect(await validateSession(sql, old.token)).toBeNull();
      const active = await createSession(sql, userId);
      await sql`UPDATE sessions SET expires_at = now() + interval '3 days'`;
      expect((await validateSession(sql, active.token))!.renewedUntil).not.toBeNull();
    });
  });

  describe('login and linking', () => {
    it('creates a user, then opens the same user with either linked provider', async () => {
      const { github, bitbucket } = setup();
      const gh = person(github);
      const bb = person(bitbucket);
      const first = await gh.login();
      expect(first.created).toBe(true);
      const linked = await bb.login(first.userId);
      expect(linked).toMatchObject({ userId: first.userId, linked: true });
      expect((await bb.login()).userId).toBe(first.userId);
      expect((await gh.login()).userId).toBe(first.userId);
      expect((await linkedAccounts(sql, first.userId)).map((a) => a.provider)).toEqual([
        'bitbucket',
        'github',
      ]);
    });

    it('refuses an account that belongs to someone else', async () => {
      const { github } = setup();
      const a = await person(github).login();
      const bAccount = person(github);
      const b = await bAccount.login();
      await expect(bAccount.login(a.userId)).rejects.toThrow(LoginRefused);
      expect((await bAccount.login()).userId).toBe(b.userId);
    });

    it('refuses a second account of the same provider', async () => {
      const { github } = setup();
      const me = await person(github).login();
      await expect(person(github).login(me.userId)).rejects.toThrow(/already connected another GitHub/);
    });

    it('stores provider tokens encrypted and keeps at least one account', async () => {
      const { github } = setup();
      const me = await person(github).login();
      const raw = JSON.stringify(await sql`SELECT * FROM accounts WHERE user_id = ${me.userId}`);
      expect(raw).not.toMatch(/github-token-/);
      await expect(disconnect(sql, me.userId, 'github')).rejects.toThrow(/only connected account/);
    });

    it('refreshes an expiring Bitbucket token, and asks to reconnect when refresh is refused', async () => {
      const { bitbucket } = setup();
      const me = await person(bitbucket).login();
      await sql`UPDATE accounts SET access_expires_at = now() WHERE user_id = ${me.userId}`;
      const fresh = await providerToken(sql, keys, me.userId, bitbucket);
      expect(await bitbucket.user(fresh!)).toBeTruthy();
      bitbucket.tokens.clear();
      await sql`UPDATE accounts SET access_expires_at = now() WHERE user_id = ${me.userId}`;
      await expect(providerToken(sql, keys, me.userId, bitbucket)).rejects.toThrow(ProviderAuthError);
    });

    it('keeps the saved login when the provider does not answer the refresh', async () => {
      const { bitbucket } = setup();
      const me = await person(bitbucket).login();
      await sql`UPDATE accounts SET access_expires_at = now() WHERE user_id = ${me.userId}`;
      bitbucket.down = true;
      await expect(providerToken(sql, keys, me.userId, bitbucket)).rejects.toThrow(ProviderUnavailableError);
      bitbucket.down = false;
      expect(await bitbucket.user((await providerToken(sql, keys, me.userId, bitbucket))!)).toBeTruthy();
    });

    it('renews the only connected account by connecting it again', async () => {
      const { bitbucket } = setup();
      const account = person(bitbucket);
      const me = await account.login();
      bitbucket.tokens.clear(); // revoked at Bitbucket
      await account.login(me.userId);
      expect(await bitbucket.user((await providerToken(sql, keys, me.userId, bitbucket))!)).toBeTruthy();
    });

    it('gives a job a token that lasts its whole run', async () => {
      const { bitbucket } = setup();
      const me = await person(bitbucket).login();
      await sql`UPDATE accounts SET access_expires_at = now() + interval '30 minutes' WHERE user_id = ${me.userId}`;
      const page = await providerToken(sql, keys, me.userId, bitbucket);
      expect(await providerToken(sql, keys, me.userId, bitbucket)).toBe(page); // 30 minutes are enough for a page
      const job = await providerToken(sql, keys, me.userId, bitbucket, 105 * 60_000);
      expect(job).not.toBe(page); // not for a 90-minute job
    });

    it('refreshes only once when the website and a worker ask at the same moment', async () => {
      const { bitbucket } = setup();
      const me = await person(bitbucket).login();
      await sql`UPDATE accounts SET access_expires_at = now() WHERE user_id = ${me.userId}`;
      let refreshes = 0;
      const real = bitbucket.refresh.bind(bitbucket);
      bitbucket.refresh = async (t: string) => {
        refreshes++;
        return real(t);
      };
      const [a, b] = await Promise.all([
        providerToken(sql, keys, me.userId, bitbucket),
        providerToken(sql, keys, me.userId, bitbucket),
      ]);
      expect(a).toBe(b);
      expect(refreshes).toBe(1);
    });
  });

  describe('access', () => {
    it('merges repos from both providers', async () => {
      const { github, bitbucket, access } = setup();
      const me = await person(github, { 'me/app': 'admin' }).login();
      await person(bitbucket, { 'company/mobil-care': 'read' }).login(me.userId);
      const { repos } = await access.myRepos(me.userId);
      expect(repos.map((r) => `${r.provider}:${r.fullName}`).sort()).toEqual([
        'bitbucket:company/mobil-care',
        'github:me/app',
      ]);
    });

    it('shows a project to teammates with repo access only', async () => {
      const { bitbucket, access } = setup();
      const lead = await person(bitbucket, { 'company/shared': 'admin' }).login();
      const mate = await person(bitbucket, { 'company/shared': 'read' }).login();
      const stranger = await person(bitbucket, {}).login();
      const id = await access.addProject(lead.userId, 'bitbucket', 'company/shared');
      expect((await access.myProjects(mate.userId)).projects.map((p) => p.id)).toContain(id);
      expect((await access.myProjects(stranger.userId)).projects.map((p) => p.id)).not.toContain(id);
      await expect(access.project(stranger.userId, id)).rejects.toThrow('Project not found.');
      await expect(access.addProject(stranger.userId, 'bitbucket', 'company/shared')).rejects.toThrow(
        NotAllowed,
      );
    });

    it('says which provider did not answer, and still shows the other one', async () => {
      const { github, bitbucket, access } = setup();
      const me = await person(github, { 'me/up': 'admin' }).login();
      await person(bitbucket, { 'company/down': 'write' }).login(me.userId);
      const up = await access.addProject(me.userId, 'github', 'me/up');
      await access.addProject(me.userId, 'bitbucket', 'company/down');
      bitbucket.down = true;
      const mine = await access.myProjects(me.userId);
      expect(mine.projects.map((p) => p.id)).toEqual([up]);
      expect(mine).toMatchObject({ reconnect: [], unavailable: ['bitbucket'] });
      const all = await access.myRepos(me.userId);
      expect(all.repos.map((r) => r.fullName)).toEqual(['me/up']);
      expect(all).toMatchObject({ reconnect: [], unavailable: ['bitbucket'] });
    });

    it('says when a provider must be connected again, asking it only once', async () => {
      const { bitbucket, access } = setup();
      const me = await person(bitbucket, { 'company/a': 'write', 'company/b': 'write' }).login();
      await access.addProject(me.userId, 'bitbucket', 'company/a');
      await access.addProject(me.userId, 'bitbucket', 'company/b');
      await sql`UPDATE accounts SET access_expires_at = now() WHERE user_id = ${me.userId}`;
      bitbucket.tokens.clear();
      let refreshes = 0;
      const real = bitbucket.refresh.bind(bitbucket);
      bitbucket.refresh = async (t: string) => {
        refreshes++;
        return real(t);
      };
      expect(await access.myProjects(me.userId)).toEqual({
        projects: [],
        reconnect: ['bitbucket'],
        unavailable: [],
      });
      expect(refreshes).toBe(1);
    });

    it('skips projects of a provider that is not set up on this machine', async () => {
      const { github, bitbucket, access } = setup();
      const me = await person(github, { 'me/off': 'admin' }).login();
      await access.addProject(me.userId, 'github', 'me/off');
      const bitbucketOnly = new Access(sql, keys, { bitbucket });
      expect(await bitbucketOnly.myProjects(me.userId)).toEqual({
        projects: [],
        reconnect: [],
        unavailable: [],
      });
    });

    it('lets only repo admins change build values, asking the provider again each time', async () => {
      const { github, access } = setup();
      const owner = person(github, { 'team/app': 'admin' });
      const ownerUser = await owner.login();
      const dev = await person(github, { 'team/app': 'write' }).login();
      const id = await access.addProject(ownerUser.userId, 'github', 'team/app');
      await expect(access.requireAdmin(dev.userId, id)).rejects.toThrow(/Only admins of team\/app/);
      expect((await access.requireAdmin(ownerUser.userId, id)).permission).toBe('admin');
      github.access.get(owner.id)!.set('team/app', 'read'); // lost admin on GitHub a moment ago
      await expect(access.requireAdmin(ownerUser.userId, id)).rejects.toThrow(NotAllowed);
    });

    it('lets only people who can push queue a screen', async () => {
      const { bitbucket, access } = setup();
      const dev = await person(bitbucket, { 'company/app': 'write' }).login();
      const viewer = await person(bitbucket, { 'company/app': 'read' }).login();
      const id = await access.addProject(dev.userId, 'bitbucket', 'company/app');
      expect((await access.requireWriter(dev.userId, id)).permission).toBe('write');
      await expect(access.requireWriter(viewer.userId, id)).rejects.toThrow(/not push to it/);
    });

    it('caches provider answers for a minute', async () => {
      const { github, access } = setup();
      const me = await person(github, { 'me/cached': 'read' }).login();
      const id = await access.addProject(me.userId, 'github', 'me/cached');
      await access.project(me.userId, id);
      const before = github.calls;
      await access.project(me.userId, id);
      await access.branches(me.userId, id);
      await access.branches(me.userId, id);
      expect(github.calls - before).toBe(1);
    });
  });
});
