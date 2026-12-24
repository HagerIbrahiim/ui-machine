import { describe, expect, it } from 'vitest';
import { CancelledError, UsageLimitError, type JobRequest, type JobResult } from '@uim/core';
import {
  KeyRing,
  SecretStore,
  claudeAccount,
  currentPause,
  enqueue,
  ensureProject,
  finishClaudeLogin,
  getJob,
  readLogs,
  requestCancel,
  startClaudeLogin,
  type JobStatus,
  type Sql,
} from '@uim/store';
import { Worker, type JobRunner, type WorkerOptions } from '../src/worker.ts';
import { resetTime } from '../src/usage.ts';
import { freshDb, hasDb } from '../../../packages/store/test/helpers.ts';

describe('resetTime', () => {
  const now = new Date('2026-12-20T10:00:00Z');

  it('reads a Unix time', () => {
    expect(resetTime('Claude AI usage limit reached|1797768000', now).toISOString()).toBe(
      '2026-12-20T12:02:00.000Z',
    );
  });

  it('reads "resets 3pm (Africa/Cairo)" in that time zone', () => {
    // Cairo is UTC+2 in December: 3pm there is 13:00 UTC.
    expect(resetTime("You've hit your limit · resets 3pm (Africa/Cairo)", now).toISOString()).toBe(
      '2026-12-20T13:02:00.000Z',
    );
  });

  it('rolls to tomorrow when the time already passed today', () => {
    expect(resetTime('resets 9am (UTC)', now).toISOString()).toBe('2026-12-21T09:02:00.000Z');
  });

  it('waits 30 minutes when it cannot tell', () => {
    expect(resetTime('limit reached', now).toISOString()).toBe('2026-12-20T10:30:00.000Z');
    expect(resetTime('resets 3pm (Not/AZone)', now).toISOString()).toBe('2026-12-20T10:30:00.000Z');
    expect(resetTime('|1000000000', now).toISOString()).toBe('2026-12-20T10:30:00.000Z');
  });
});

const SECRET = 'tok-very-secret-123';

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

const done = (over: Partial<JobResult> = {}): JobResult => ({
  status: 'done',
  branch: 'ui-machine/card-x',
  prUrl: 'file:///pr.md',
  states: [],
  decisions: '',
  costUsd: 0.5,
  minutes: 1,
  ...over,
});

/** A job that runs until it is told to stop. */
const untilAborted = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    const fail = () => reject(new CancelledError(String(signal.reason)));
    if (signal.aborted) fail();
    signal.addEventListener('abort', fail, { once: true });
  });

async function waitFor<T>(check: () => Promise<T | undefined | null | false>, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 50));
  }
}

const statusIs = (sql: Sql, id: string, status: JobStatus) => async () =>
  (await getJob(sql, id))?.status === status ? await getJob(sql, id) : null;

describe.skipIf(!hasDb)('Worker', async () => {
  const sql = hasDb ? await freshDb() : (null as never);
  const store = new SecretStore(sql, new KeyRing(KeyRing.generate()));
  const project = hasDb ? await ensureProject(sql, 'local', '/repos/app.git') : (null as never);
  if (hasDb) {
    await store.set(project.id, 'AUTH_TOKEN', SECRET, 'secret', 'lead');
    await store.set(project.id, 'LIBS_USER', 'mobilawy', 'plain', 'lead');
  }

  /** Starts a worker for one test, with a clean queue, and stops it at the end. */
  async function withWorker(
    run: JobRunner,
    over: Partial<WorkerOptions>,
    body: (w: Worker) => Promise<void>,
  ) {
    await sql`DELETE FROM jobs`;
    await sql`DELETE FROM machine_pause`;
    const w = new Worker({
      sql,
      store,
      name: 'test',
      slots: 2,
      run,
      alwaysMasked: ['claude-login-token'],
      timeLimitMs: 60_000,
      minFreeBytes: 0,
      freeBytes: async () => 1e12,
      heartbeatMs: 100,
      pollMs: 200,
      print: () => undefined,
      ...over,
    });
    const running = w.start();
    try {
      await body(w);
    } finally {
      await w.stop();
      await running;
    }
  }

  const add = async (over: Partial<JobRequest> = {}) => {
    const r = request(over);
    await enqueue(sql, { projectId: project.id, provider: 'local', request: r });
    return r.id;
  };

  it('runs two jobs at the same time, and stores the result', async () => {
    let inside = 0;
    let most = 0;
    const run: JobRunner = async () => {
      inside++;
      most = Math.max(most, inside);
      await new Promise((r) => setTimeout(r, 300));
      inside--;
      return done();
    };
    await withWorker(run, {}, async () => {
      const a = await add();
      const b = await add();
      await waitFor(statusIs(sql, a, 'done'));
      const job = await waitFor(statusIs(sql, b, 'done'));
      expect(most).toBe(2);
      expect(job).toMatchObject({ costEstimateUsd: 0.5, result: { branch: 'ui-machine/card-x' } });
    });
  });

  it('gives the job its secrets, and stores logs with only real secrets masked', async () => {
    const run: JobRunner = async (_job, ctx) => {
      expect(ctx.secrets.env).toEqual({ AUTH_TOKEN: SECRET, LIBS_USER: 'mobilawy' });
      ctx.log.step('building');
      ctx.log.info(`folder mobilawy_wallet, token ${SECRET}, login claude-login-token`);
      return done();
    };
    await withWorker(run, {}, async () => {
      const id = await add();
      const job = await waitFor(statusIs(sql, id, 'done'));
      const lines = (await readLogs(sql, id)).map((l) => l.line);
      expect(lines).toEqual(['building', 'folder mobilawy_wallet, token ••••, login ••••']);
      expect(job.step).toBe('building');
    });
  });

  it('cancels a running job at once', async () => {
    let saw: AbortSignal | null = null;
    const run: JobRunner = async (_job, ctx) => {
      saw = ctx.signal;
      return untilAborted(ctx.signal);
    };
    await withWorker(run, {}, async () => {
      const id = await add();
      await waitFor(statusIs(sql, id, 'running'));
      await waitFor(async () => saw);
      await requestCancel(sql, id, 'ahmed');
      const job = await waitFor(statusIs(sql, id, 'cancelled'));
      expect(job.reason).toBe('cancelled by ahmed');
      expect((await readLogs(sql, id)).at(-1)!.line).toBe('CANCELLED: cancelled by ahmed');
    });
  });

  it('stops a job that runs past the time limit', async () => {
    await withWorker(
      async (_j, ctx) => untilAborted(ctx.signal),
      { timeLimitMs: 300 },
      async () => {
        const id = await add();
        const job = await waitFor(statusIs(sql, id, 'stopped'));
        expect(job.reason).toMatch(/took longer than/);
      },
    );
  });

  it('does not count the time a job spends building', async () => {
    const run: JobRunner = async (_j, ctx) => {
      for (let ms = 0; ms < 900; ms += 50) {
        ctx.buildTime(ms);
        await new Promise((r) => setTimeout(r, 50));
      }
      ctx.signal.throwIfAborted();
      return done();
    };
    await withWorker(run, { timeLimitMs: 400 }, async () => {
      const id = await add();
      await waitFor(statusIs(sql, id, 'done'));
    });
  });

  it('pauses every job on a usage limit and puts the job back', async () => {
    const run: JobRunner = async () => {
      throw new UsageLimitError('resets 3pm (Africa/Cairo)');
    };
    await withWorker(run, {}, async () => {
      const id = await add();
      const job = await waitFor(async () => {
        const j = await getJob(sql, id);
        return j?.status === 'queued' && j.attempt === 1 ? j : null;
      });
      expect(job.notBefore.getTime()).toBeGreaterThan(Date.now());
      expect(await currentPause(sql)).toMatchObject({ reason: expect.stringContaining('usage limit') });
    });
  });

  it("pauses only the requester's jobs when their own usage limit is reached", async () => {
    const user = async (name: string) =>
      (await sql<Array<{ id: number }>>`INSERT INTO users (name) VALUES (${name}) RETURNING id::int`)[0]!.id;
    const [mona, omar] = [await user('Mona'), await user('Omar')];
    for (const id of [mona, omar]) await finishClaudeLogin(sql, await startClaudeLogin(sql, id), null);
    const addFor = async (userId: number) => {
      const r = request();
      await enqueue(sql, { projectId: project.id, provider: 'local', request: r, userId });
      return r.id;
    };
    const run: JobRunner = async (job) => {
      if (job.userId === mona) throw new UsageLimitError('resets 3pm (Africa/Cairo)');
      return done();
    };
    await withWorker(run, {}, async () => {
      const m = await addFor(mona);
      await waitFor(async () => (await claudeAccount(sql, mona))!.pausedUntil);
      const o = await addFor(omar);
      await waitFor(statusIs(sql, o, 'done'));
      expect(await getJob(sql, m)).toMatchObject({ status: 'queued', attempt: 1 });
      expect((await getJob(sql, m))!.reason).toContain('your Claude usage limit');
      expect(await currentPause(sql)).toBeNull();
    });
  });

  it('puts running jobs back in the queue when the machine stops', async () => {
    let started = false;
    const run: JobRunner = async (_j, ctx) => {
      started = true;
      return untilAborted(ctx.signal);
    };
    const id = await (async () => {
      let id = '';
      await withWorker(run, {}, async () => {
        id = await add();
        await waitFor(async () => started);
      });
      return id;
    })();
    expect(await getJob(sql, id)).toMatchObject({ status: 'queued', attempt: 1, worker: null });
  });

  it('takes no job while the disk is nearly full', async () => {
    let free = 1e9;
    let ran = false;
    const run: JobRunner = async () => {
      ran = true;
      return done();
    };
    await withWorker(run, { freeBytes: async () => free, minFreeBytes: 20e9 }, async () => {
      const id = await add();
      await new Promise((r) => setTimeout(r, 600));
      expect(ran).toBe(false);
      free = 100e9;
      await waitFor(statusIs(sql, id, 'done'));
    });
  });

  it('marks an unexpected error as failed, with secrets masked', async () => {
    const run: JobRunner = async () => {
      throw new Error(`docker said no for ${SECRET}`);
    };
    await withWorker(run, {}, async () => {
      const id = await add();
      const job = await waitFor(statusIs(sql, id, 'failed'));
      expect(job.reason).toBe('docker said no for ••••');
    });
  });
});
