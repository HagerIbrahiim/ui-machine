import { beforeEach, describe, expect, it } from 'vitest';
import type { JobRequest } from '@uim/core';
import {
  CHANNEL,
  KeyRing,
  cancelClaudeLogin,
  claudeAccount,
  claudeLogin,
  claudeSpacesInUse,
  disconnectClaude,
  enqueue,
  ensureProject,
  failOpenClaudeLogins,
  finish,
  finishClaudeLogin,
  getJob,
  markClaudeRefused,
  openClaudeCode,
  pauseClaude,
  requeue,
  sendClaudeCode,
  startClaudeLogin,
  takeNext,
  updateClaudeLogin,
  type ClaudeMessage,
} from '../src/index.ts';
import { freshDb, hasDb } from './helpers.ts';

const URL = 'https://claude.ai/oauth/authorize?x';

describe.skipIf(!hasDb)('personal Claude', async () => {
  const sql = hasDb ? await freshDb() : (null as never);
  const keys = new KeyRing(KeyRing.generate());
  const project = hasDb ? await ensureProject(sql, 'local', '/repos/app.git') : (null as never);
  let mona = 0;
  let omar = 0;

  const user = async (name: string) =>
    (await sql<Array<{ id: number }>>`INSERT INTO users (name) VALUES (${name}) RETURNING id::int`)[0]!.id;
  const connect = async (userId: number) => {
    const space = await startClaudeLogin(sql, userId);
    await finishClaudeLogin(sql, space, null);
    return space;
  };
  const add = async (userId?: number) => {
    const request: JobRequest = {
      id: `job-${Math.random().toString(36).slice(2, 10)}`,
      repo: '/repos/app.git',
      requester: 'x',
      target: { kind: 'new-branch', base: 'main' },
      figmaUrl: 'https://www.figma.com/design/K/x',
      frames: [{ nodeId: '1:2', state: 'A', isDefault: true }],
      screenName: 'Card',
    };
    await enqueue(sql, { projectId: project.id, provider: 'local', request, userId });
    return request.id;
  };

  beforeEach(async () => {
    await sql`DELETE FROM jobs`;
    await sql`DELETE FROM users`;
    mona = await user('Mona');
    omar = await user('Omar');
  });

  it('connects: starting, waiting with a link, checking, connected', async () => {
    const space = await startClaudeLogin(sql, mona);
    expect(await claudeLogin(sql, mona)).toMatchObject({ state: 'starting', url: null });
    expect(await sendClaudeCode(sql, keys, mona, 'a#b')).toBe(false); // too early
    await updateClaudeLogin(sql, space, { state: 'waiting', url: URL });
    expect(await claudeLogin(sql, mona)).toMatchObject({ state: 'waiting', url: URL });
    expect(await sendClaudeCode(sql, keys, mona, 'a#b')).toBe(true);
    expect(await claudeLogin(sql, mona)).toMatchObject({ state: 'checking' });
    const expires = new Date('2027-01-21T06:46:18Z');
    expect(await finishClaudeLogin(sql, space, expires)).toBe(true);
    expect(await claudeLogin(sql, mona)).toBeNull();
    expect(await claudeAccount(sql, mona)).toMatchObject({ space, loginExpiresAt: expires, refused: false });
    expect(await claudeAccount(sql, omar)).toBeNull();
  });

  it('sends the code encrypted, and keeps it in no table', async () => {
    const got: ClaudeMessage[] = [];
    const listening = await sql.listen(CHANNEL.claude, (m) => void got.push(JSON.parse(m) as ClaudeMessage));
    const space = await startClaudeLogin(sql, mona);
    await updateClaudeLogin(sql, space, { state: 'waiting', url: URL });
    await sendClaudeCode(sql, keys, mona, 'one-time#code');
    await expect.poll(() => got.length).toBe(2);
    await listening.unlisten();
    expect(JSON.stringify(got)).not.toContain('one-time');
    expect(JSON.stringify(await sql`SELECT * FROM claude_logins`)).not.toContain('one-time');
    const message = got[1] as Extract<ClaudeMessage, { kind: 'code' }>;
    expect(openClaudeCode(keys, message)).toBe('one-time#code');
    expect(() => openClaudeCode(keys, { ...message, space: 'other' })).toThrow();
  });

  it('lets the last Connect win, and keeps a working login until the new one works', async () => {
    const working = await connect(mona);
    const first = await startClaudeLogin(sql, mona);
    const second = await startClaudeLogin(sql, mona);
    expect(await updateClaudeLogin(sql, first, { state: 'waiting', url: URL })).toBe(false);
    expect(await finishClaudeLogin(sql, first, null)).toBe(false);
    expect((await claudeAccount(sql, mona))!.space).toBe(working);
    expect(await claudeSpacesInUse(sql)).toEqual(new Set([working, second]));
    await finishClaudeLogin(sql, second, null);
    expect(await claudeSpacesInUse(sql)).toEqual(new Set([second]));
  });

  it('fails open sign-ins after a restart, and forgets a cancelled one', async () => {
    const space = await startClaudeLogin(sql, mona);
    await failOpenClaudeLogins(sql, 'try again');
    expect(await claudeLogin(sql, mona)).toMatchObject({ state: 'failed', error: 'try again' });
    expect(await claudeSpacesInUse(sql)).toEqual(new Set());
    await cancelClaudeLogin(sql, mona);
    expect(await updateClaudeLogin(sql, space, { state: 'waiting', url: URL })).toBe(false);
  });

  it('runs one job per person, and different people together', async () => {
    const m1 = await add(mona);
    const m2 = await add(mona);
    const o1 = await add(omar);
    expect((await takeNext(sql, 'w1'))!).toMatchObject({ id: m1, userId: mona });
    expect((await takeNext(sql, 'w2'))!.id).toBe(o1);
    expect(await takeNext(sql, 'w3')).toBeNull();
    await finish(sql, m1, 'done');
    expect((await takeNext(sql, 'w1'))!.id).toBe(m2);
  });

  it('never gives two slots two jobs of one person at the same moment', async () => {
    for (let i = 0; i < 10; i++) {
      await sql`DELETE FROM jobs`;
      await add(mona);
      await add(mona);
      const taken = await Promise.all([takeNext(sql, 'w1'), takeNext(sql, 'w2'), takeNext(sql, 'w3')]);
      expect(taken.filter(Boolean)).toHaveLength(1);
    }
  });

  it('does not limit jobs whose person has no account any more', async () => {
    await add();
    await add();
    expect(await takeNext(sql, 'w1')).not.toBeNull();
    expect(await takeNext(sql, 'w2')).not.toBeNull();
  });

  it("pauses one person's jobs only, until they connect another Claude", async () => {
    await connect(mona);
    await connect(omar);
    const later = new Date(Date.now() + 3600_000);
    const m = await add(mona);
    await takeNext(sql, 'w1');
    await pauseClaude(sql, mona, later);
    await requeue(sql, m, later, 'limit');
    const waiting = await add(mona);
    const o = await add(omar);
    expect((await takeNext(sql, 'w1'))!.id).toBe(o);
    expect(await takeNext(sql, 'w2')).toBeNull();
    expect((await claudeAccount(sql, mona))!.pausedUntil).toEqual(later);
    await connect(mona);
    expect((await takeNext(sql, 'w2'))!.id).toBe(m);
    expect((await getJob(sql, waiting))!.status).toBe('queued');
  });

  it('marks only the refused login, not a newer one', async () => {
    const old = await connect(mona);
    await markClaudeRefused(sql, old);
    expect((await claudeAccount(sql, mona))!.refused).toBe(true);
    await connect(mona);
    await markClaudeRefused(sql, old);
    expect((await claudeAccount(sql, mona))!.refused).toBe(false);
  });

  it('refuses to disconnect while a job runs', async () => {
    const space = await connect(mona);
    const id = await add(mona);
    await takeNext(sql, 'w1');
    expect(await disconnectClaude(sql, mona)).toBe(false);
    expect((await claudeAccount(sql, mona))!.space).toBe(space);
    await finish(sql, id, 'done');
    expect(await disconnectClaude(sql, mona)).toBe(true);
    expect(await claudeAccount(sql, mona)).toBeNull();
  });
});
