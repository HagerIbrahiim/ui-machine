#!/usr/bin/env -S npx tsx
import { hostname } from 'node:os';
import { join } from 'node:path';
import { composeAdapter } from '@uim/adapter-compose';
import { Masker, MaskedLogger, UsageLimitError, consoleSink, runJob } from '@uim/core';
import { DesignTwinSource } from '@uim/design-twin';
import { DockerSandbox } from '@uim/docker-boxes';
import { LocalGitProvider } from '@uim/git-local';
import { newJobId, parseRunArgs } from './args.ts';
import { FileClaudeAuth, FileSecretsBox } from './local.ts';

/** Every setting comes from the environment, so the same image runs on a PC or a server. */
const env = (name: string, fallback?: string): string => {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`environment variable ${name} is not set`);
  return v;
};

async function main(): Promise<number> {
  const request = parseRunArgs(process.argv.slice(2), newJobId());
  const jobsRoot = env('UIM_JOBS_ROOT', '/jobs');
  const secrets = new FileSecretsBox(process.env.UIM_SECRETS_FILE || null);
  const claude = new FileClaudeAuth(env('UIM_CLAUDE_TOKEN_FILE', '/run/secrets/claude-token'));
  // The Claude login is masked too: users watch these logs.
  const masker = new Masker([
    ...Object.values(await secrets.forProject()),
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
        jobsRoot,
        jobsVolume: env('UIM_JOBS_VOLUME', 'uim-jobs'),
        gradleVolume: env('UIM_GRADLE_VOLUME', 'uim-gradle-w1'),
        gradleReadOnlyCache: process.env.UIM_GRADLE_RO_CACHE || undefined,
        agentImage: env('UIM_AGENT_IMAGE', 'uim-agent'),
        egressContainer: env('UIM_EGRESS_CONTAINER', 'uim-egress'),
        egressPort: Number(env('UIM_EGRESS_PORT', '3128')),
        selfContainer: process.env.UIM_SELF_CONTAINER ?? hostname(),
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
