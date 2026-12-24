import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import Docker from 'dockerode';
import {
  AGENT_OUT_DIR,
  AGENT_REPO_DIR,
  BUILD_OUT_DIR,
  BUILD_SERVER_PORT,
  BUILD_SHARED_REPO_DIR,
  type AgentResult,
  type JobBoxes,
  type Logger,
  type RenderOutcome,
  type Sandbox,
} from '@uim/core';
import { parseAgentStream } from './agent-stream.ts';
import { CLAUDE_DIR, claudeEnv as claudeBoxEnv } from './claude-login.ts';
import { removeLeftovers } from './leftovers.ts';

export { parseAgentStream } from './agent-stream.ts';
export { ClaudeLoginBoxes, ClaudeLoginFailed } from './claude-login.ts';

export interface DockerSandboxOptions {
  docker?: Docker;
  log: Logger;
  /** Hides secrets in everything Claude writes: its saved log and its final message. */
  mask: (text: string) => string;
  /** Named volume holding every job folder. */
  jobsVolume: string;
  /** Where this process sees that volume (the runner's jobsRoot). */
  jobsRoot: string;
  /** Writable Gradle home for this worker (named volume). */
  gradleVolume: string;
  /** Optional read-only shared Gradle dependency cache (host path or volume name). */
  gradleReadOnlyCache?: string;
  agentImage: string;
  /** Claude model for `--model`. Empty: Claude Code's own default for the login. */
  agentModel?: string;
  /** Long-lived proxy container that lets the agent reach only Anthropic. */
  egressContainer: string;
  egressPort: number;
  /** This worker's own container, joined to each job network to reach the build box. */
  selfContainer?: string;
  buildMemoryBytes?: number;
  /** Told every few seconds how long this job has been building in all, so that a slow PC is not counted against Claude. */
  onBuildTime?: (totalMs: number) => void;
}

const BUILD_ALIAS = 'build';
const EGRESS_ALIAS = 'egress';

/**
 * Two containers per job, on a private network with no internet:
 *  - build box: the adapter's image, the project's secrets as env vars, its own copy of the repo,
 *    internet for downloading libraries (also on the default bridge network);
 *  - agent box: Claude Code, the repo, the requester's own Claude login, no secrets, no git credentials,
 *    internet only through the proxy.
 * Both are removed at the end.
 */
export class DockerSandbox implements Sandbox {
  private readonly docker: Docker;

  constructor(private readonly o: DockerSandboxOptions) {
    this.docker = o.docker ?? new Docker();
  }

  async start(opts: Parameters<Sandbox['start']>[0]): Promise<JobBoxes> {
    const { jobId, adapter, secrets, claudeEnv, claudeVolume } = opts;
    const o = this.o;
    const name = `uim-${jobId}`.toLowerCase().replace(/[^a-z0-9_.-]/g, '-');
    // The worker joins every running job's network, where each build box is called `build`. So the worker
    // must use the box's unique container name; only the agent (on one network) uses the short alias.
    const buildHost = `${name}-build`;
    const token = randomBytes(32).toString('hex');
    const jobDir = join(o.jobsRoot, jobId);
    await mkdir(join(jobDir, 'out'), { recursive: true, mode: 0o777 });

    const sub = (path: string, target: string, readOnly: boolean): Docker.MountSettings => ({
      Type: 'volume',
      Source: o.jobsVolume,
      Target: target,
      ReadOnly: readOnly,
      // Only this job's folder is visible: never the other jobs'.
      VolumeOptions: { Subpath: `${jobId}/${path}` } as Docker.MountSettings['VolumeOptions'],
    });

    await removeLeftovers(this.docker, jobId);
    const network = await this.docker.createNetwork({
      Name: name,
      Internal: true,
      Labels: { 'uim.job': jobId },
    });
    const created: Docker.Container[] = [];
    const joined: string[] = [];

    // Safe to call twice (a cancel and the job's own end can both call it).
    let disposing: Promise<void> | null = null;
    let clockTimer: NodeJS.Timeout | undefined;
    const dispose = () =>
      (disposing ??= (async () => {
        clearInterval(clockTimer);
        for (const c of created) await c.remove({ force: true }).catch(() => undefined);
        for (const c of joined)
          await network.disconnect({ Container: c, Force: true }).catch(() => undefined);
        await network.remove().catch(() => undefined);
      })());

    try {
      const buildMounts: Docker.MountSettings[] = [
        sub('repo', BUILD_SHARED_REPO_DIR, true),
        sub('out', BUILD_OUT_DIR, false),
        { Type: 'volume', Source: o.gradleVolume, Target: '/gradle', ReadOnly: false },
      ];
      if (o.gradleReadOnlyCache) {
        const isPath = /[\\/]/.test(o.gradleReadOnlyCache);
        buildMounts.push({
          Type: isPath ? 'bind' : 'volume',
          Source: isPath ? hostPath(o.gradleReadOnlyCache) : o.gradleReadOnlyCache,
          Target: '/ro/modules-2',
          ReadOnly: true,
        });
      }
      const build = await this.docker.createContainer({
        name: `${name}-build`,
        Image: adapter.buildImage,
        User: 'root',
        Labels: { 'uim.job': jobId, 'uim.role': 'build' },
        Env: [
          ...Object.entries(secrets.env).map(([k, v]) => `${k}=${v}`),
          // Only real secrets are masked by the build box; plain values (usernames) are not.
          `SECRET_NAMES=${secrets.masked.join(',')}`,
          `BUILD_TOKEN=${token}`,
          `ADAPTER=${adapter.id}`,
          'GRADLE_USER_HOME=/gradle',
          ...(o.gradleReadOnlyCache ? ['GRADLE_RO_DEP_CACHE=/ro'] : []),
        ],
        HostConfig: {
          Mounts: buildMounts,
          NetworkMode: 'bridge',
          Memory: o.buildMemoryBytes ?? 9 * 1024 ** 3,
          Init: false, // the build image already starts with tini
        },
      });
      created.push(build);
      await network.connect({ Container: build.id, EndpointConfig: { Aliases: [BUILD_ALIAS] } });

      const agent = await this.docker.createContainer({
        name: `${name}-agent`,
        Image: o.agentImage,
        User: 'root',
        Labels: { 'uim.job': jobId, 'uim.role': 'agent' },
        Cmd: ['sleep', 'infinity'],
        WorkingDir: AGENT_REPO_DIR,
        Env: [
          ...Object.entries(claudeEnv).map(([k, v]) => `${k}=${v}`),
          ...claudeBoxEnv(o.egressPort),
          `NO_PROXY=${BUILD_ALIAS}`,
          `BUILD_URL=http://${BUILD_ALIAS}:${BUILD_SERVER_PORT}`,
          `BUILD_TOKEN=${token}`,
          // Longer than the build box lets one build run, so that Claude gets its answer.
          'BASH_DEFAULT_TIMEOUT_MS=7200000',
          'BASH_MAX_TIMEOUT_MS=7200000',
        ],
        HostConfig: {
          Mounts: [
            sub('repo', AGENT_REPO_DIR, false),
            sub('out', AGENT_OUT_DIR, true),
            ...(claudeVolume
              ? [{ Type: 'volume' as const, Source: claudeVolume, Target: CLAUDE_DIR, ReadOnly: false }]
              : []),
          ],
          NetworkMode: name,
          Memory: 4 * 1024 ** 3,
          Init: true,
        },
      });
      created.push(agent);

      await network.connect({ Container: o.egressContainer, EndpointConfig: { Aliases: [EGRESS_ALIAS] } });
      joined.push(o.egressContainer);
      if (o.selfContainer) {
        await network.connect({ Container: o.selfContainer });
        joined.push(o.selfContainer);
      }
      await build.start();
      await agent.start();
      if (claudeVolume) await keepOnlyLogin(agent);
      await waitForBuildBox();
      const clock = new BuildClock();
      clockTimer = setInterval(
        () => void buildHealth(buildHost).then((h) => o.onBuildTime?.(clock.read(h, Date.now()))),
        5000,
      );
    } catch (e) {
      await dispose();
      throw e;
    }

    const agentContainer = created[1]!;
    const docker = this.docker;
    const log = o.log;

    function callBuild(path: string): Promise<RenderOutcome> {
      return new Promise((resolve, reject) => {
        const req = request(
          {
            host: buildHost,
            port: BUILD_SERVER_PORT,
            path,
            method: 'POST',
            headers: { authorization: `Bearer ${token}` },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (c: Buffer) => chunks.push(c));
            res.on('end', () => {
              const text = Buffer.concat(chunks).toString('utf8');
              if (res.statusCode !== 200)
                return reject(new Error(`build box answered ${res.statusCode}: ${text.slice(0, 500)}`));
              resolve(JSON.parse(text) as RenderOutcome);
            });
          },
        );
        req.on('error', reject);
        req.end();
      });
    }

    async function waitForBuildBox(): Promise<void> {
      for (let i = 0; i < 60; i++) {
        if (await buildHealth(buildHost)) return;
        await new Promise((r) => setTimeout(r, 1000));
      }
      throw new Error('the build box did not start within 60 seconds');
    }

    const modelArgs = o.agentModel ? ['--model', o.agentModel] : [];

    let agentRuns = 0;
    async function runAgent(prompt: string): Promise<AgentResult> {
      // The screen can go back to be fixed: each run keeps its own files.
      const run = ++agentRuns === 1 ? '' : `-${agentRuns}`;
      await writeFile(join(jobDir, `prompt${run}.md`), prompt);
      const exec = await agentContainer.exec({
        Cmd: [
          'claude',
          '-p',
          prompt,
          '--output-format',
          'stream-json',
          '--verbose',
          '--strict-mcp-config',
          ...modelArgs,
          '--permission-mode',
          'acceptEdits',
          '--add-dir',
          AGENT_OUT_DIR,
          '--allowedTools',
          'Read',
          'Glob',
          'Grep',
          'Edit',
          'Write',
          'Bash',
          'Skill',
          'TodoWrite',
          '--disallowedTools',
          'WebFetch',
          'WebSearch',
          'AskUserQuestion',
          `Edit(${AGENT_REPO_DIR}/design/export/**)`,
          `Write(${AGENT_REPO_DIR}/design/export/**)`,
        ],
        AttachStdout: true,
        AttachStderr: true,
        WorkingDir: AGENT_REPO_DIR,
      });
      const stream = await exec.start({ hijack: true, stdin: false });
      const lines: string[] = [];
      let buffered = '';
      const stdout = {
        write: (chunk: Buffer) => {
          buffered += chunk.toString('utf8');
          let nl: number;
          while ((nl = buffered.indexOf('\n')) >= 0) {
            const line = buffered.slice(0, nl);
            buffered = buffered.slice(nl + 1);
            lines.push(o.mask(line));
            const shown = describeEvent(line);
            if (shown) log.info(shown);
          }
          return true;
        },
      };
      const stderr = {
        write: (chunk: Buffer) => (log.info(`claude: ${chunk.toString('utf8').trim()}`), true),
      };
      docker.modem.demuxStream(stream, stdout as NodeJS.WritableStream, stderr as NodeJS.WritableStream);
      // The job's time limit removes the box, which ends this too.
      await new Promise<void>((resolve) => stream.on('end', resolve));
      if (buffered) lines.push(o.mask(buffered));
      await writeFile(join(jobDir, `claude${run}.jsonl`), lines.join('\n'));
      const { ExitCode } = await exec.inspect();
      return parseAgentStream(lines, ExitCode ?? 1);
    }

    return {
      firstBuild: () => callBuild('/first-build'),
      render: () => callBuild('/render'),
      runAgent,
      dispose,
    };
  }
}

/** What the build box is doing, or null when it does not answer. */
function buildHealth(host: string): Promise<BuildHealth | null> {
  return new Promise((resolve) => {
    const req = request({ host, port: BUILD_SERVER_PORT, path: '/health', timeout: 5000 }, (res) => {
      let text = '';
      res.on('data', (c: Buffer) => (text += c.toString('utf8')));
      res.on('error', () => resolve(null));
      res.on('end', () => {
        try {
          resolve(res.statusCode === 200 ? (JSON.parse(text) as BuildHealth) : null);
        } catch {
          resolve(null);
        }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
    req.end();
  });
}

export interface BuildHealth {
  building: boolean;
  buildMs: number;
}

/**
 * The time spent building so far. A busy PC can leave the build box too slow to answer: a build that was running then
 * is taken to be running still, until the box says otherwise.
 */
export class BuildClock {
  private last: BuildHealth & { at: number } = { building: false, buildMs: 0, at: 0 };

  read(health: BuildHealth | null, now: number): number {
    if (health) this.last = { ...health, at: now };
    return this.last.buildMs + (this.last.building ? now - this.last.at : 0);
  }
}

/**
 * A person's volume outlives the job. Only the login may: settings, hooks and chats an earlier job left there
 * must not reach this one.
 */
async function keepOnlyLogin(agent: Docker.Container): Promise<void> {
  const exec = await agent.exec({
    Cmd: [
      'find',
      ...[CLAUDE_DIR, '-mindepth', '1', '-maxdepth', '1', '!', '-name', '.credentials.json'],
      ...['-exec', 'rm', '-rf', '{}', '+'],
    ],
    AttachStdout: true,
    AttachStderr: true,
  });
  const stream = await exec.start({});
  await new Promise<void>((resolve, reject) => {
    stream.on('end', resolve);
    stream.on('error', reject);
    stream.resume();
  });
  const { ExitCode } = await exec.inspect();
  if (ExitCode !== 0) throw new Error("could not clean the person's Claude folder");
}

/** A short line for the live log per Claude event: what it says and which tool it uses. */
function describeEvent(line: string): string | null {
  try {
    const e = JSON.parse(line) as {
      type?: string;
      message?: {
        content?: Array<{ type: string; text?: string; name?: string; input?: Record<string, unknown> }>;
      };
    };
    if (e.type !== 'assistant') return null;
    return (
      (e.message?.content ?? [])
        .map((c) => {
          if (c.type === 'text' && c.text) return `claude: ${c.text.trim().slice(0, 300)}`;
          if (c.type === 'tool_use') {
            const arg = c.input?.command ?? c.input?.file_path ?? c.input?.pattern ?? c.input?.skill ?? '';
            return `claude → ${c.name} ${String(arg).slice(0, 200)}`;
          }
          return '';
        })
        .filter(Boolean)
        .join('\n') || null
    );
  } catch {
    return null;
  }
}

/**
 * A Windows path such as C:/Users/x, as Docker Desktop's Linux engine sees it. The worker talks to the
 * engine directly, so the translation the docker command line does on Windows does not happen.
 */
export function hostPath(p: string): string {
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(p);
  return m ? `/run/desktop/mnt/host/${m[1]!.toLowerCase()}/${m[2]!.replace(/\\/g, '/')}` : p;
}
