import { describe, expect, it } from 'vitest';
import type { JobRequest } from '@uim/core';
import {
  CHANNEL,
  KeyRing,
  SecretStore,
  StoreSecretsBox,
  appendLog,
  currentPause,
  deleteOldLogs,
  enqueue,
  ensureProject,
  finish,
  getJob,
  heartbeat,
  lockKeyFor,
  migrate,
  pauseMachine,
  readLogs,
  recoverStale,
  requestCancel,
  requeue,
  takeNext,
} from '@uim/store';
import { freshDb, hasDb } from './helpers.ts';

describe('KeyRing', () => {
  const ring = new KeyRing(KeyRing.generate('k1'));

  it('opens what it sealed', () => {
    const s = ring.seal('s3cr3t', 'ctx');
    expect(s.keyId).toBe('k1');
    expect(s.ciphertext.toString('utf8')).not.toContain('s3cr3t');
    expect(ring.open(s, 'ctx')).toBe('s3cr3t');
  });

  it('never reuses an IV', () => {
    const ivs = new Set(Array.from({ length: 200 }, () => ring.seal('x', 'ctx').iv.toString('hex')));
    expect(ivs.size).toBe(200);
  });

  it('fails on a changed value, a moved value, or the wrong key', () => {
    const s = ring.seal('s3cr3t', 'project:1:TOKEN');
    expect(() =>
      ring.open({ ...s, ciphertext: Buffer.from(s.ciphertext).fill(0) }, 'project:1:TOKEN'),
    ).toThrow();
    expect(() => ring.open(s, 'project:2:TOKEN')).toThrow();
    const other = new KeyRing(KeyRing.generate('k1'));
    expect(() => other.open(s, 'project:1:TOKEN')).toThrow();
  });

  it('decrypts with an older key after a new one is added', () => {
    const k1 = KeyRing.generate('k1');
    const old = new KeyRing(k1).seal('v', 'c');
    const rotated = new KeyRing(`${KeyRing.generate('k2')},${k1}`);
    expect(rotated.currentId).toBe('k2');
    expect(rotated.open(old, 'c')).toBe('v');
  });

  it('refuses a bad setting without echoing the key', () => {
    expect(() => new KeyRing('')).toThrow('empty');
    expect(() => new KeyRing('k1:c2hvcnQ=')).toThrow('32 bytes');
    expect(() => new KeyRing('nocolon')).toThrow('must look like');
  });
});

const request = (over: Partial<JobRequest> = {}): JobRequest => ({
  id: `job-${Math.random().toString(36).slice(2, 10)}`,
  repo: '/repos/app.git',
  requester: 'ahmed',
  target: { kind: 'new-branch', base: 'main' },
  figmaUrl: 'https://www.figma.com/design/K/x',
  frames: [{ nodeId: '1:2', state: 'A', isDefault: true }],
  screenName: 'Card',
  ...over,
});

describe.skipIf(!hasDb)('store on PostgreSQL', async () => {
  const sql = hasDb ? await freshDb() : (null as never);
  const ring = new KeyRing(KeyRing.generate('k1'));
  const store = new SecretStore(sql, ring);

  it('runs migrations once, even when asked again', async () => {
    expect(await migrate(sql)).toEqual([]);
  });

  describe('secrets', () => {
    it('stores only ciphertext and gives values only to the build', async () => {
      const p = await ensureProject(sql, 'local', '/repos/secrets.git');
      await store.set(p.id, 'AUTH_TOKEN', 'tok-123456', 'secret', 'lead');
      await store.set(p.id, 'LIBS_USER', 'mobilawy', 'plain', 'lead');

      const raw = await sql`SELECT * FROM project_secrets`;
      expect(JSON.stringify(raw)).not.toContain('tok-123456');
      expect(await store.list(p.id)).toMatchObject([
        { name: 'AUTH_TOKEN', kind: 'secret', updatedBy: 'lead' },
        { name: 'LIBS_USER', kind: 'plain', updatedBy: 'lead' },
      ]);
      expect(JSON.stringify(await store.list(p.id))).not.toContain('tok-123456');
      expect(await store.forBuild(p.id)).toEqual({
        env: { AUTH_TOKEN: 'tok-123456', LIBS_USER: 'mobilawy' },
        masked: ['AUTH_TOKEN'],
      });
    });

    it('keeps who changed what and when, never the value', async () => {
      const p = await ensureProject(sql, 'local', '/repos/history.git');
      await store.set(p.id, 'T', 'first-value', 'secret', 'lead');
      await store.set(p.id, 'T', 'second-value', 'secret', 'other');
      expect(await store.delete(p.id, 'T', 'lead')).toBe(true);
      expect(await store.delete(p.id, 'T', 'lead')).toBe(false);
      const h = await store.history(p.id);
      expect(h.map((x) => `${x.action}:${x.by}`)).toEqual(['set:lead', 'set:other', 'delete:lead']);
      expect(JSON.stringify(h)).not.toMatch(/first-value|second-value/);
    });

    it('refuses bad names and empty values', async () => {
      const p = await ensureProject(sql, 'local', '/repos/bad.git');
      await expect(store.set(p.id, '1BAD', 'v', 'secret', 'x')).rejects.toThrow('not a valid name');
      await expect(store.set(p.id, 'GOOD', '', 'secret', 'x')).rejects.toThrow('empty');
    });

    it('gives a project only its own values', async () => {
      const a = await ensureProject(sql, 'local', '/repos/a.git');
      const b = await ensureProject(sql, 'local', '/repos/b.git');
      await store.set(a.id, 'ONLY_A', 'value-of-a', 'secret', 'x');
      const box = new StoreSecretsBox(sql, store, 'local');
      expect((await box.forProject('/repos/b.git')).env).not.toHaveProperty('ONLY_A');
      expect((await box.forProject('/repos/a.git')).env).toEqual({ ONLY_A: 'value-of-a' });
      expect(await box.forProject('/repos/unknown.git')).toEqual({ env: {}, masked: [] });
      expect(b.id).not.toBe(a.id);
    });
  });

  describe('queue', () => {
    async function freshQueue() {
      await sql`DELETE FROM jobs`;
      await sql`DELETE FROM machine_pause`;
      return ensureProject(sql, 'local', '/repos/app.git');
    }

    it('gives jobs out oldest first, each to one worker only', async () => {
      const p = await freshQueue();
      const a = request();
      const b = request();
      await enqueue(sql, { projectId: p.id, provider: 'local', request: a });
      await enqueue(sql, { projectId: p.id, provider: 'local', request: b });
      expect((await getJob(sql, b.id))!.position).toBe(2);
      const [x, y, z] = await Promise.all([takeNext(sql, 'w1'), takeNext(sql, 'w2'), takeNext(sql, 'w3')]);
      const ids = [x, y, z].filter(Boolean).map((j) => j!.id);
      expect(ids.sort()).toEqual([a.id, b.id].sort());
      expect((await getJob(sql, a.id))!).toMatchObject({ status: 'running', attempt: 1 });
    });

    it('runs one job at a time per existing branch, and new branches freely', async () => {
      const p = await freshQueue();
      const into = { kind: 'existing-branch' as const, branch: 'feature/x' };
      const first = request({ target: into });
      const second = request({ target: into });
      const other = request();
      for (const r of [first, second, other])
        await enqueue(sql, { projectId: p.id, provider: 'local', request: r });
      expect((await takeNext(sql, 'w1'))!.id).toBe(first.id);
      expect((await takeNext(sql, 'w2'))!.id).toBe(other.id); // second waits for the same branch
      expect(await takeNext(sql, 'w3')).toBeNull();
      await finish(sql, first.id, 'done');
      expect((await takeNext(sql, 'w3'))!.id).toBe(second.id);
      expect(lockKeyFor('local', other)).toBe(`job:${other.id}`);
    });

    it('cancels a queued job at once and asks a running one to stop', async () => {
      const p = await freshQueue();
      const queued = request();
      const running = request();
      await enqueue(sql, { projectId: p.id, provider: 'local', request: running });
      await enqueue(sql, { projectId: p.id, provider: 'local', request: queued });
      await takeNext(sql, 'w1');
      const told: string[] = [];
      const listener = await sql.listen(CHANNEL.cancel, (id) => told.push(id));
      expect(await requestCancel(sql, queued.id, 'ahmed')).toBe('cancelled');
      expect(await requestCancel(sql, running.id, 'ahmed')).toBe('cancel_requested');
      expect(await requestCancel(sql, queued.id, 'ahmed')).toBeNull();
      await new Promise((r) => setTimeout(r, 200));
      await listener.unlisten();
      expect(told).toEqual([running.id]);
      expect((await getJob(sql, queued.id))!.reason).toBe('cancelled by ahmed');
    });

    it('pauses the whole machine on a usage limit and resumes after', async () => {
      const p = await freshQueue();
      const r = request();
      await enqueue(sql, { projectId: p.id, provider: 'local', request: r });
      const job = (await takeNext(sql, 'w1'))!;
      await requeue(sql, job.id, new Date(Date.now() + 60_000), 'Claude usage limit');
      await pauseMachine(sql, new Date(Date.now() + 60_000), 'Claude usage limit');
      expect(await currentPause(sql)).toMatchObject({ reason: 'Claude usage limit' });
      expect(await takeNext(sql, 'w1')).toBeNull();
      await sql`UPDATE machine_pause SET until = now() - interval '1 second'`;
      await sql`UPDATE jobs SET not_before = now() WHERE id = ${r.id}`;
      expect(await currentPause(sql)).toBeNull();
      expect((await takeNext(sql, 'w1'))!).toMatchObject({ id: r.id, attempt: 2 });
    });

    it('puts back jobs of a worker that died, and fails them after 3 tries', async () => {
      const p = await freshQueue();
      const r = request();
      await enqueue(sql, { projectId: p.id, provider: 'local', request: r });
      for (let attempt = 1; attempt <= 3; attempt++) {
        expect((await takeNext(sql, 'w1'))!.attempt).toBe(attempt);
        await sql`UPDATE jobs SET heartbeat_at = now() - interval '10 minutes' WHERE id = ${r.id}`;
        await recoverStale(sql, 120);
      }
      expect((await getJob(sql, r.id))!).toMatchObject({
        status: 'failed',
        reason: 'the machine stopped during this job too many times',
      });
    });

    it('leaves alone jobs whose worker is alive', async () => {
      const p = await freshQueue();
      const r = request();
      await enqueue(sql, { projectId: p.id, provider: 'local', request: r });
      await takeNext(sql, 'w1');
      expect(await heartbeat(sql, r.id, 'w1')).toBe('running');
      expect(await recoverStale(sql, 120)).toEqual([]);
      expect(await heartbeat(sql, r.id, 'someone-else')).toBeNull();
    });
  });

  describe('logs', () => {
    it('keeps lines in order and deletes them 90 days after the job', async () => {
      const p = await ensureProject(sql, 'local', '/repos/logs.git');
      const r = request();
      await enqueue(sql, { projectId: p.id, provider: 'local', request: r });
      await appendLog(sql, r.id, 'step', 'started');
      await appendLog(sql, r.id, 'info', 'token ••••');
      const lines = await readLogs(sql, r.id);
      expect(lines.map((l) => `${l.kind}:${l.line}`)).toEqual(['step:started', 'info:token ••••']);
      expect(await readLogs(sql, r.id, lines[0]!.seq)).toHaveLength(1);
      await finish(sql, r.id, 'done');
      expect(await deleteOldLogs(sql, 90)).toBe(0);
      await sql`UPDATE jobs SET finished_at = now() - interval '91 days' WHERE id = ${r.id}`;
      expect(await deleteOldLogs(sql, 90)).toBe(2);
    });
  });
});
