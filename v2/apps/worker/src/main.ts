#!/usr/bin/env -S npx tsx
import { readdir, rm, statfs } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { composeAdapter } from '@uim/adapter-compose';
import { providerToken, providersFromEnv, type Providers } from '@uim/auth';
import {
  StopError,
  forgetCredentials,
  runJob,
  type ClaudeAuth,
  type DesignSource,
  type GitProvider,
} from '@uim/core';
import { DesignTwinSource } from '@uim/design-twin';
import { ClaudeLoginBoxes, DockerSandbox } from '@uim/docker-boxes';
import { LocalGitProvider } from '@uim/git-local';
import { FileClaudeAuth } from '@uim/cli/local';
import { ProviderAuthError, ProviderUnavailableError, repoGit, type ProviderId } from '@uim/providers';
import {
  KeyRing,
  SecretStore,
  connect,
  databaseUrl,
  deleteOldReads,
  deleteOldLogs,
  migrate,
  secretsKeySetting,
  type Sql,
} from '@uim/store';
import { ClaudeLogins, claudeFor } from './claude.ts';
import { figmaFor } from './figma.ts';
import { Worker } from './worker.ts';

/** Every setting comes from the environment, so the same image runs on a PC or a server. */
const env = (name: string, fallback?: string): string => {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`environment variable ${name} is not set`);
  return v;
};

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9-]*$/;
const KEEP_DAYS = 90;
/** Enough for one clone, push or pull request. */
const TOKEN_LEFT_MS = 30 * 60_000;

async function main(): Promise<void> {
  const sql = connect(databaseUrl());
  await migrate(sql);
  const keys = new KeyRing(secretsKeySetting());
  const store = new SecretStore(sql, keys);
  // Only used to refresh tokens: the callback URL never matters here.
  const providers = providersFromEnv(new URL('http://localhost'));
  const timeLimitMs = Number(env('UIM_JOB_MINUTES', '90')) * 60_000;
  const jobsRoot = env('UIM_JOBS_ROOT', '/jobs');
  // Only for command line jobs. Website jobs run on their requester's own Claude.
  const machineClaude = new FileClaudeAuth(env('UIM_CLAUDE_TOKEN_FILE', '/run/secrets/claude-token'));
  const agentImage = env('UIM_AGENT_IMAGE', 'uim-agent');
  const egressContainer = env('UIM_EGRESS_CONTAINER', 'uim-egress');
  const egressPort = Number(env('UIM_EGRESS_PORT', '3128'));
  const claudeBoxes = new ClaudeLoginBoxes({
    image: agentImage,
    egressContainer,
    egressPort,
    volumePrefix: env('UIM_CLAUDE_VOLUME_PREFIX', 'uim-claude-'),
  });
  const claudeLogins = new ClaudeLogins({ sql, keys, boxes: claudeBoxes });
  // Only for command line jobs. Website jobs use the plugin in their requester's Figma.
  const machineFigma = new DesignTwinSource(env('UIM_FIGMA_BOX_URL', 'http://figma:7080'));
  const diskPath = env('UIM_DISK_CHECK_PATH', jobsRoot);
  const gradlePrefix = env('UIM_GRADLE_VOLUME_PREFIX', 'uim-gradle-w');

  const worker = new Worker({
    sql,
    store,
    name: env('UIM_WORKER_NAME', hostname()),
    slots: Number(env('UIM_SLOTS', '2')),
    alwaysMasked: await machineClaude.env().then(Object.values<string>, () => []),
    timeLimitMs,
    minFreeBytes: Number(env('UIM_MIN_FREE_GB', '20')) * 1e9,
    freeBytes: async () => {
      const s = await statfs(diskPath);
      return s.bavail * s.bsize;
    },
    run: async (job, ctx) => {
      // A job that runs again (after a restart) starts from a clean folder.
      if (job.attempt > 1) await removeJobFolder(jobsRoot, job.id);
      let git: Awaited<ReturnType<typeof gitFor>>;
      let claude: ClaudeAuth;
      let figma: DesignSource | null;
      try {
        git = await gitFor(sql, keys, providers, job, jobsRoot, (t) => ctx.maskAlso([t]));
        claude = await claudeFor(sql, job, git.website && job.userId === null, machineClaude, (s) =>
          claudeBoxes.volume(s),
        );
        figma = figmaFor(sql, job);
      } catch (e) {
        if (!(e instanceof StopError)) throw e;
        ctx.log.step(`STOPPED: ${e.reason}`);
        return { status: 'stopped', reason: e.reason, states: [], decisions: '', costUsd: null, minutes: 0 };
      }
      try {
        return await runJob(job.request, {
          jobsRoot,
          log: ctx.log,
          signal: ctx.signal,
          secrets: { forProject: async () => ctx.secrets },
          design: figma ?? machineFigma,
          git: git.provider,
          adapters: [composeAdapter],
          claude,
          // The machine's own box has one fixed file open.
          openFigmaFileKey: figma ? undefined : () => machineFigma.openFileKey(),
          sandbox: new DockerSandbox({
            log: ctx.log,
            mask: ctx.mask,
            jobsRoot,
            jobsVolume: env('UIM_JOBS_VOLUME', 'uim-jobs'),
            gradleVolume: `${gradlePrefix}${ctx.slot}`,
            gradleReadOnlyCache: process.env.UIM_GRADLE_RO_CACHE || undefined,
            agentImage,
            agentModel: process.env.UIM_CLAUDE_MODEL || undefined,
            egressContainer,
            egressPort,
            onBuildTime: ctx.buildTime,
            selfContainer: process.env.UIM_SELF_CONTAINER || hostname(),
          }),
        });
      } finally {
        forgetCredentials(join(jobsRoot, job.id, 'repo'));
      }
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
      void claudeLogins.stop();
    });
  }
  await claudeLogins.start();
  await worker.start();
  clearInterval(daily);
  await claudeLogins.stop();
  await sql.end();
}

/**
 * How a job reaches its repo. CLI jobs use the local test copy. Website jobs use the requester's own
 * GitHub/Bitbucket token, asked for again at each use: a slow job outlives one, and the push comes last.
 */
async function gitFor(
  sql: Sql,
  keys: KeyRing,
  providers: Providers,
  job: { id: string; projectId: number },
  jobsRoot: string,
  onToken: (token: string) => void,
): Promise<{ provider: GitProvider; website: boolean }> {
  const [row] = await sql<Array<{ provider: string; userId: number | null }>>`
    SELECT p.provider, j.user_id::int AS "userId" FROM jobs j JOIN projects p ON p.id = j.project_id
    WHERE j.id = ${job.id}`;
  if (!row || row.provider === 'local') {
    return { provider: new LocalGitProvider(join(jobsRoot, job.id, 'pull-request')), website: false };
  }
  const id = row.provider as ProviderId;
  const label = id === 'github' ? 'GitHub' : 'Bitbucket';
  const provider = providers[id];
  if (!provider) throw new StopError(`${label} is not set up on this machine.`);
  if (row.userId === null)
    throw new StopError('the person who asked for this screen no longer has an account.');
  const userId = row.userId;
  const now = async (): Promise<GitProvider> => {
    let token: string | null;
    try {
      token = await providerToken(sql, keys, userId, provider, TOKEN_LEFT_MS);
    } catch (e) {
      if (e instanceof ProviderAuthError)
        throw new StopError(
          `${label} refused the saved login. Connect ${label} again on the Accounts page, then run again.`,
        );
      if (e instanceof ProviderUnavailableError)
        throw new StopError(`${label} is not answering. Run again in a few minutes.`);
      throw e;
    }
    if (!token) throw new StopError(`connect ${label} on the Accounts page, then run again.`);
    onToken(token);
    return repoGit(id, token);
  };
  const first = await now(); // a login that does not work is told before the work starts
  return {
    provider: {
      id: first.id,
      remoteUrl: async (repo) => (await now()).remoteUrl(repo),
      openPullRequest: async (pr) => (await now()).openPullRequest(pr),
      fileUrl: (...args) => first.fileUrl(...args),
    },
    website: true,
  };
}

async function removeJobFolder(jobsRoot: string, id: string): Promise<void> {
  if (!SAFE_ID.test(id)) throw new Error(`unsafe job id "${id}"`);
  await rm(join(jobsRoot, id), { recursive: true, force: true });
}

/** Logs and job folders are kept 90 days after their job finished. */
async function cleanOld(sql: Sql, jobsRoot: string): Promise<void> {
  await deleteOldLogs(sql, KEEP_DAYS);
  await deleteOldReads(sql, KEEP_DAYS);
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
