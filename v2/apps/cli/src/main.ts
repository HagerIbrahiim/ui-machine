#!/usr/bin/env -S npx tsx
import { hostname, userInfo } from 'node:os';
import { join } from 'node:path';
import { composeAdapter } from '@uim/adapter-compose';
import { Masker, MaskedLogger, UsageLimitError, consoleSink, maskedValues, runJob } from '@uim/core';
import { DesignTwinSource } from '@uim/design-twin';
import { DockerSandbox } from '@uim/docker-boxes';
import { LocalGitProvider } from '@uim/git-local';
import { KeyRing, SecretStore, connect, databaseUrl, migrate, secretsKeySetting } from '@uim/store';
import { USAGE, newJobId, parseRunArgs } from './args.ts';
import {
  QUEUE_USAGE,
  cancelCommand,
  enqueueCommand,
  logsCommand,
  secretsCommand,
  statusCommand,
  type Io,
} from './commands.ts';
import { FileClaudeAuth, FileSecretsBox } from './local.ts';

/** Every setting comes from the environment, so the same image runs on a PC or a server. */
const env = (name: string, fallback?: string): string => {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`environment variable ${name} is not set`);
  return v;
};

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const command = argv[0];
  if (command === 'run') return runNow(argv);
  if (command === 'keygen') {
    console.log(KeyRing.generate());
    return 0;
  }
  if (!command || !['enqueue', 'status', 'logs', 'cancel', 'secrets'].includes(command)) {
    console.error(`${USAGE}\n\n${QUEUE_USAGE}`);
    return 1;
  }

  const sql = connect(databaseUrl(), { max: 2 });
  try {
    await migrate(sql);
    const io: Io = {
      out: (l) => console.log(l),
      readSecret,
      user: process.env.UIM_USER || userInfo().username,
    };
    const [, first, ...rest] = argv;
    if (command === 'enqueue') await enqueueCommand(sql, argv, io);
    else if (command === 'status') await statusCommand(sql, first, io);
    else if (command === 'logs') await logsCommand(sql, need(first, 'job id'), rest.includes('--follow'), io);
    else if (command === 'cancel') await cancelCommand(sql, need(first, 'job id'), io);
    else await secretsCommand(sql, new SecretStore(sql, new KeyRing(secretsKeySetting())), argv.slice(1), io);
    return 0;
  } finally {
    await sql.end();
  }
}

const need = (v: string | undefined, what: string) => {
  if (!v) throw new Error(`give the ${what}`);
  return v;
};

/**
 * A secret value: typed without being shown, or piped in (`Get-Content f | ui-machine secrets set ...`).
 * Never from the command line, where it would stay in the shell history.
 */
async function readSecret(prompt: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    let all = '';
    for await (const chunk of stdin) all += chunk;
    return all.replace(/\r?\n$/, '');
  }
  process.stderr.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  return new Promise((resolve, reject) => {
    let value = '';
    const done = (err?: Error) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off('data', onData);
      process.stderr.write('\n');
      if (err) reject(err);
      else resolve(value);
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done();
        if (ch === '\u0003') return done(new Error('cancelled'));
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

/** Phase 1's direct run: one job, now, without the queue. */
async function runNow(argv: string[]): Promise<number> {
  const request = parseRunArgs(argv, newJobId());
  const jobsRoot = env('UIM_JOBS_ROOT', '/jobs');
  const secrets = new FileSecretsBox(process.env.UIM_SECRETS_FILE || null);
  const claude = new FileClaudeAuth(env('UIM_CLAUDE_TOKEN_FILE', '/run/secrets/claude-token'));
  // The Claude login is masked too: users watch these logs.
  const masker = new Masker([
    ...maskedValues(await secrets.forProject()),
    ...Object.values(await claude.env()),
  ]);
  const log = new MaskedLogger(masker, consoleSink);
  const design = new DesignTwinSource(env('UIM_FIGMA_BOX_URL', 'http://figma:7080'));

  log.info(`job ${request.id}`);
  try {
    const result = await runJob(request, {
      jobsRoot,
      log,
      secrets,
      design,
      git: new LocalGitProvider(join(jobsRoot, request.id, 'pull-request')),
      adapters: [composeAdapter],
      claude,
      openFigmaFileKey: () => design.openFileKey(),
      sandbox: new DockerSandbox({
        log,
        mask: (s) => masker.mask(s),
        jobsRoot,
        jobsVolume: env('UIM_JOBS_VOLUME', 'uim-jobs'),
        gradleVolume: env('UIM_GRADLE_VOLUME', 'uim-gradle-w1'),
        gradleReadOnlyCache: process.env.UIM_GRADLE_RO_CACHE || undefined,
        agentImage: env('UIM_AGENT_IMAGE', 'uim-agent'),
        agentModel: process.env.UIM_CLAUDE_MODEL || undefined,
        egressContainer: env('UIM_EGRESS_CONTAINER', 'uim-egress'),
        egressPort: Number(env('UIM_EGRESS_PORT', '3128')),
        selfContainer: process.env.UIM_SELF_CONTAINER || hostname(),
      }),
    });
    console.log(masker.mask(JSON.stringify(result, null, 2)));
    return result.status === 'done' ? 0 : 2;
  } catch (e) {
    if (e instanceof UsageLimitError) {
      log.step(`PAUSED: ${e.message}`);
      return 3;
    }
    throw e;
  }
}

main().then(
  (code) => process.exit(code),
  (e: Error) => {
    console.error(e.message);
    process.exit(1);
  },
);
