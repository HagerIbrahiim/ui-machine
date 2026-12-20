#!/usr/bin/env -S npx tsx
import { readdir, rm, statfs } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { composeAdapter } from '@uim/adapter-compose';
import { runJob } from '@uim/core';
import { DesignTwinSource } from '@uim/design-twin';
import { DockerSandbox } from '@uim/docker-boxes';
import { LocalGitProvider } from '@uim/git-local';
import { FileClaudeAuth } from '@uim/cli/local';
import {
  KeyRing,
  SecretStore,
  connect,
  databaseUrl,
  deleteOldLogs,
  migrate,
  secretsKeySetting,
  type Sql,
} from '@uim/store';
import { Worker } from './worker.ts';

/** Every setting comes from the environment, so the same image runs on a PC or a server. */
const env = (name: string, fallback?: string): string => {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`environment variable ${name} is not set`);
  return v;
};

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9-]*$/;
const KEEP_DAYS = 90;

async function main(): Promise<void> {
  const sql = connect(databaseUrl());
  await migrate(sql);
  const store = new SecretStore(sql, new KeyRing(secretsKeySetting()));
  const jobsRoot = env('UIM_JOBS_ROOT', '/jobs');
  const claude = new FileClaudeAuth(env('UIM_CLAUDE_TOKEN_FILE', '/run/secrets/claude-token'));
  const design = new DesignTwinSource(env('UIM_FIGMA_BOX_URL', 'http://figma:7080'));
  const diskPath = env('UIM_DISK_CHECK_PATH', jobsRoot);
  const gradlePrefix = env('UIM_GRADLE_VOLUME_PREFIX', 'uim-gradle-w');

  const worker = new Worker({
    sql,
    store,
    name: env('UIM_WORKER_NAME', hostname()),
    slots: Number(env('UIM_SLOTS', '2')),
    alwaysMasked: Object.values(await claude.env()),
    timeLimitMs: Number(env('UIM_JOB_MINUTES', '90')) * 60_000,
    minFreeBytes: Number(env('UIM_MIN_FREE_GB', '20')) * 1e9,
    freeBytes: async () => {
      const s = await statfs(diskPath);
      return s.bavail * s.bsize;
    },
    run: async (job, ctx) => {
      // A job that runs again (after a restart) starts from a clean folder.
      if (job.attempt > 1) await removeJobFolder(jobsRoot, job.id);
      return runJob(job.request, {
        jobsRoot,
        log: ctx.log,
        signal: ctx.signal,
        secrets: { forProject: async () => ctx.secrets },
        design,
        git: new LocalGitProvider(join(jobsRoot, job.id, 'pull-request')),
        adapters: [composeAdapter],
        claude,
        openFigmaFileKey: () => design.openFileKey(),
        sandbox: new DockerSandbox({
          log: ctx.log,
          jobsRoot,
          jobsVolume: env('UIM_JOBS_VOLUME', 'uim-jobs'),
          gradleVolume: `${gradlePrefix}${ctx.slot}`,
          gradleReadOnlyCache: process.env.UIM_GRADLE_RO_CACHE || undefined,
          agentImage: env('UIM_AGENT_IMAGE', 'uim-agent'),
          egressContainer: env('UIM_EGRESS_CONTAINER', 'uim-egress'),
          egressPort: Number(env('UIM_EGRESS_PORT', '3128')),
          selfContainer: process.env.UIM_SELF_CONTAINER || hostname(),
        }),
      });
    },
    // The repo copy is the big part (hundreds of MB); the report, pictures and Claude's log stay.
    afterJob: async (job) => {
      if (SAFE_ID.test(job.id)) await rm(join(jobsRoot, job.id, 'repo'), { recursive: true, force: true });
    },
  });

  const cleanup = () =>
    void cleanOld(sql, jobsRoot).catch((e: Error) => console.error(`cleanup: ${e.message}`));
  cleanup();
  const daily = setInterval(cleanup, 24 * 60 * 60 * 1000);

  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      if (stopping) return;
      stopping = true;
      console.log(`${signal}: stopping; running jobs go back to the queue`);
      void worker.stop();
    });
  }
  await worker.start();
  clearInterval(daily);
  await sql.end();
}

async function removeJobFolder(jobsRoot: string, id: string): Promise<void> {
  if (!SAFE_ID.test(id)) throw new Error(`unsafe job id "${id}"`);
  await rm(join(jobsRoot, id), { recursive: true, force: true });
}

/** Logs and job folders are kept 90 days after their job finished. */
async function cleanOld(sql: Sql, jobsRoot: string): Promise<void> {
  await deleteOldLogs(sql, KEEP_DAYS);
  const old = new Set(
    (
      await sql<Array<{ id: string }>>`
        SELECT id FROM jobs WHERE finished_at < now() - make_interval(days => ${KEEP_DAYS})`
    ).map((r) => r.id),
  );
  for (const name of await readdir(jobsRoot)) {
    if (old.has(name)) await removeJobFolder(jobsRoot, name);
  }
}

main().then(
  () => process.exit(0),
  (e: Error) => {
    console.error(e.message);
    process.exit(1);
  },
);
