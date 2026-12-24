import {
  CancelledError,
  Masker,
  MaskedLogger,
  UsageLimitError,
  maskedValues,
  type JobResult,
  type Logger,
  type ProjectSecrets,
} from '@uim/core';
import {
  CHANNEL,
  appendLog,
  finish,
  getJob,
  heartbeat,
  pauseClaude,
  pauseMachine,
  recoverStale,
  requeue,
  setStep,
  takeNext,
  type JobRow,
  type SecretStore,
  type Sql,
} from '@uim/store';
import { resetTime } from './usage.ts';

/** What one slot gives the job it runs. */
export interface SlotContext {
  /** 1-based. Each slot has its own writable Gradle cache. */
  slot: number;
  signal: AbortSignal;
  /** Masked, and stored line by line. */
  log: Logger;
  /** Hides every secret known so far, for text that does not go through `log`. */
  mask: (text: string) => string;
  /** Masks more values in this job's logs from now on (e.g. the requester's git token). */
  maskAlso: (values: string[]) => void;
  /** How long the job has been building in all: that is the PC's speed, so it does not count for the time limit. */
  buildTime: (totalMs: number) => void;
  /** Decrypted for this job's build box only. */
  secrets: ProjectSecrets;
}

export type JobRunner = (job: JobRow, ctx: SlotContext) => Promise<JobResult>;

export interface WorkerOptions {
  sql: Sql;
  store: SecretStore;
  /** This machine's name; slots are `<name>/w1`, `<name>/w2`… */
  name: string;
  slots: number;
  run: JobRunner;
  /** Values masked in every job's logs on top of the project's secrets (the machine's own Claude token). */
  alwaysMasked?: string[];
  /** The longest a job may work. The time it spends building does not count. */
  timeLimitMs: number;
  /** A slot takes no new job while free disk is under this. */
  minFreeBytes: number;
  freeBytes: () => Promise<number>;
  heartbeatMs?: number;
  pollMs?: number;
  staleSeconds?: number;
  print?: (line: string) => void;
  /** Called after each job, whatever the outcome, e.g. to delete its big folders. */
  afterJob?: (job: JobRow) => Promise<void>;
}

type Why = 'user' | 'timeout' | 'shutdown' | 'lost';

interface Running {
  controller: AbortController;
  why: Why | null;
}

/**
 * Takes jobs from the queue and runs up to `slots` at once. Every rule that keeps jobs safe lives here or in the
 * store: one owner per job, heartbeats, cancel, time limit, the usage-limit pause, and a clean restart.
 */
export class Worker {
  private readonly running = new Map<string, Running>();
  private readonly free: number[];
  private readonly active = new Set<Promise<void>>();
  private stopping = false;
  private wake: (() => void) | null = null;
  private lowDisk = false;
  private stopped: Promise<void> | null = null;

  constructor(private readonly o: WorkerOptions) {
    this.free = Array.from({ length: o.slots }, (_, i) => i + 1);
  }

  private print(line: string): void {
    (this.o.print ?? console.log)(`${new Date().toISOString().slice(11, 19)} [${this.o.name}] ${line}`);
  }

  /** Runs until `stop()`. */
  async start(): Promise<void> {
    const { sql } = this.o;
    const onJobs = await sql.listen(CHANNEL.jobs, () => this.poke());
    const onCancel = await sql.listen(CHANNEL.cancel, (id) => this.abort(id, 'user', 'cancelled'));
    const staleSeconds = this.o.staleSeconds ?? 120;
    const recover = async () => {
      const back = await recoverStale(sql, staleSeconds).catch(() => []);
      if (back.length) this.print(`jobs back in the queue after a stop: ${back.join(', ')}`);
    };
    await recover();
    const recoverTimer = setInterval(() => void recover(), (staleSeconds / 2) * 1000);
    this.print(`ready, ${this.o.slots} slot(s)`);
    try {
      while (!this.stopping) {
        await this.fill().catch((e: Error) => this.print(`cannot take jobs now: ${e.message}`));
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, this.o.pollMs ?? 15_000);
          this.wake = () => {
            clearTimeout(t);
            resolve();
          };
        });
        this.wake = null;
      }
      await Promise.all(this.active);
    } finally {
      clearInterval(recoverTimer);
      await onJobs.unlisten().catch(() => undefined);
      await onCancel.unlisten().catch(() => undefined);
    }
  }

  /** Takes no new job; running jobs are stopped and put back in the queue to start again later. */
  stop(): Promise<void> {
    this.stopping = true;
    for (const id of this.running.keys()) this.abort(id, 'shutdown', 'the machine is shutting down');
    this.poke();
    return (this.stopped ??= Promise.all(this.active).then(() => undefined));
  }

  private poke(): void {
    this.wake?.();
  }

  private abort(id: string, why: Why, text: string): void {
    const r = this.running.get(id);
    if (!r || r.controller.signal.aborted) return;
    r.why = why;
    r.controller.abort(text);
  }

  private async fill(): Promise<void> {
    while (this.free.length > 0 && !this.stopping) {
      const free = await this.o.freeBytes();
      if (free < this.o.minFreeBytes) {
        if (!this.lowDisk)
          this.print(`low disk (${gb(free)} GB free, needs ${gb(this.o.minFreeBytes)} GB): no new jobs`);
        this.lowDisk = true;
        return;
      }
      if (this.lowDisk) this.print('disk space is back: taking jobs again');
      this.lowDisk = false;
      const slot = this.free[0]!;
      const job = await takeNext(this.o.sql, slotName(this.o.name, slot));
      if (!job) return;
      this.free.shift();
      const p = this.runOne(job, slot).finally(() => {
        this.active.delete(p);
        this.free.push(slot);
        this.free.sort((a, b) => a - b);
        this.poke();
      });
      this.active.add(p);
    }
  }

  private async runOne(job: JobRow, slot: number): Promise<void> {
    const { sql } = this.o;
    const owner = slotName(this.o.name, slot);
    const entry: Running = { controller: new AbortController(), why: null };
    this.running.set(job.id, entry);
    const { signal } = entry.controller;
    this.print(`slot ${slot}: job ${job.id} (try ${job.attempt})`);

    const writer = new LogWriter(sql, job.id, (l) => this.print(`${job.id} ${l}`));
    let maskList = [...(this.o.alwaysMasked ?? [])];
    let masker = new Masker(maskList);
    // The project's secrets are known only once decrypted, so the masker is swapped in then.
    const log = new MaskedLogger({ mask: (s) => masker.mask(s) }, (kind, line) => writer.push(kind, line));

    const minutes = Math.round(this.o.timeLimitMs / 60_000);
    const began = Date.now();
    let builtMs = 0;
    const timer = setInterval(
      () => {
        if (Date.now() - began - builtMs > this.o.timeLimitMs)
          this.abort(job.id, 'timeout', `the job took longer than ${minutes} minutes, without its builds`);
      },
      Math.min(10_000, this.o.timeLimitMs / 5),
    );
    const beat = setInterval(() => {
      void heartbeat(sql, job.id, owner).then(
        (status) => {
          if (status === null) this.abort(job.id, 'lost', 'this job was given to another worker');
          else if (status === 'cancel_requested') this.abort(job.id, 'user', 'cancelled');
        },
        () => undefined, // a missed beat is fine; three in a row put the job back in the queue
      );
    }, this.o.heartbeatMs ?? 30_000);

    try {
      const secrets = await this.o.store.forBuild(job.projectId);
      maskList = [...maskedValues(secrets), ...maskList];
      masker = new Masker(maskList);
      const maskAlso = (values: string[]) => {
        maskList = [...maskList, ...values];
        masker = new Masker(maskList);
      };
      const result = await this.o.run(job, {
        slot,
        signal,
        log,
        mask: (s) => masker.mask(s),
        maskAlso,
        buildTime: (totalMs) => (builtMs = totalMs),
        secrets,
      });
      await writer.flush();
      await finish(
        sql,
        job.id,
        result.status,
        { reason: result.reason ?? null, result, costEstimateUsd: result.costUsd },
        owner,
      );
      this.print(`slot ${slot}: job ${job.id} ${result.status}`);
    } catch (e) {
      await this.settle(job, owner, entry, e as Error, log, masker);
      await writer.flush();
    } finally {
      clearInterval(timer);
      clearInterval(beat);
      this.running.delete(job.id);
      await this.o
        .afterJob?.(job)
        .catch((e: Error) => this.print(`cleanup of ${job.id} failed: ${e.message}`));
    }
  }

  /** Decides what a job that did not end normally becomes. */
  private async settle(
    job: JobRow,
    owner: string,
    entry: Running,
    e: Error,
    log: Logger,
    masker: Masker,
  ): Promise<void> {
    const { sql } = this.o;
    if (entry.controller.signal.aborted || e instanceof CancelledError) {
      switch (entry.why) {
        case 'shutdown':
          log.step('the machine is shutting down: the job goes back to the queue and starts again later');
          await requeue(sql, job.id, new Date(), 'the machine restarted; the job starts again', owner);
          return;
        case 'lost':
          this.print(`job ${job.id} was given to another worker; dropped here`);
          return;
        case 'timeout': {
          const reason = String(entry.controller.signal.reason);
          log.step(`STOPPED: ${reason}`);
          await finish(sql, job.id, 'stopped', { reason }, owner);
          return;
        }
        default: {
          const now = await getJob(sql, job.id);
          log.step(`CANCELLED: ${now?.reason ?? 'cancelled'}`);
          await finish(sql, job.id, 'cancelled', { reason: now?.reason ?? 'cancelled' }, owner);
          return;
        }
      }
    }
    if (e instanceof UsageLimitError) {
      const until = resetTime(e.detail);
      const own = job.userId !== null;
      const note = own
        ? `your Claude usage limit is reached; your screens wait until ${until.toISOString()}`
        : `Claude usage limit reached; every job waits until ${until.toISOString()}`;
      log.step(`PAUSED: ${note}`);
      if (own) await pauseClaude(sql, job.userId!, until);
      else await pauseMachine(sql, until, note);
      await requeue(sql, job.id, until, note, owner);
      return;
    }
    const reason = masker.mask(e.message || String(e));
    log.step(`FAILED: ${reason}`);
    await finish(sql, job.id, 'failed', { reason }, owner);
  }
}

/** Writes log lines in order, without making the job wait for the database. */
class LogWriter {
  private chain: Promise<void> = Promise.resolve();

  constructor(
    private readonly sql: Sql,
    private readonly jobId: string,
    private readonly print: (line: string) => void,
  ) {}

  push(kind: 'step' | 'info', line: string): void {
    this.print(kind === 'step' ? `▶ ${line}` : `  ${line}`);
    this.chain = this.chain
      .then(() => appendLog(this.sql, this.jobId, kind, line))
      .then(() => (kind === 'step' ? setStep(this.sql, this.jobId, line) : undefined))
      .catch((e: Error) => this.print(`(log not saved: ${e.message})`));
  }

  flush(): Promise<void> {
    return this.chain;
  }
}

const slotName = (name: string, slot: number) => `${name}/w${slot}`;
const gb = (bytes: number) => (bytes / 1e9).toFixed(1);
