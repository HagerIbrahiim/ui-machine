import Docker from 'dockerode';
import { removeLabelled } from './leftovers.ts';

/** Where Claude Code keeps a person's login, in every box that uses it (CLAUDE_CONFIG_DIR). */
export const CLAUDE_DIR = '/claude';
const EGRESS_ALIAS = 'egress';
const LINK = /(https:\/\/(?:claude\.ai|claude\.com|platform\.claude\.com)\/\S+)\s/;

/** The sign-in did not work. The message is shown to the person as is. */
export class ClaudeLoginFailed extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClaudeLoginFailed';
  }
}

/** Anthropic's page to accept on, from what `claude auth login` printed so far; null until it is complete. */
export function loginLink(output: string): string | null {
  return LINK.exec(output)?.[1] ?? null;
}

/** Why Claude Code refused a sign-in, in its own words when it gave a reason. */
export function loginFailure(output: string): string {
  const said = /Couldn't log in: ([^\r\n]+)/.exec(output)?.[1]?.trim();
  return said ? said.slice(0, 300) : 'Claude did not accept the sign-in. Press Connect to try again.';
}

/** `claude auth status`: null when nobody is logged in. */
export function loginStatus(output: string): { expiresAt: Date | null } | null {
  try {
    const s = JSON.parse(output) as { loggedIn?: boolean; loginExpiresAt?: string | null };
    if (s.loggedIn !== true) return null;
    const at = s.loginExpiresAt ? new Date(s.loginExpiresAt) : null;
    return { expiresAt: at && !Number.isNaN(at.getTime()) ? at : null };
  } catch {
    return null;
  }
}

export interface ClaudeLoginOptions {
  docker?: Docker;
  /** The agent image: the unmodified Claude Code. */
  image: string;
  egressContainer: string;
  egressPort: number;
  /** Volumes are named `<prefix><space>`; two machines on one PC use different prefixes. */
  volumePrefix: string;
  timeoutMs?: number;
}

/**
 * Signs people in to their own Claude. Claude Code itself does the sign-in, in a small box that reaches only
 * Anthropic, and keeps the login in that person's volume. This code only shows its link and passes the code on.
 */
export class ClaudeLoginBoxes {
  private readonly docker: Docker;

  constructor(private readonly o: ClaudeLoginOptions) {
    this.docker = o.docker ?? new Docker();
  }

  volume(space: string): string {
    return `${this.o.volumePrefix}${space}`;
  }

  /** One whole sign-in. `code` resolves when the person has pasted it. Throws ClaudeLoginFailed. */
  async login(
    space: string,
    onLink: (url: string) => Promise<void>,
    code: Promise<string>,
    signal: AbortSignal,
  ): Promise<{ expiresAt: Date | null }> {
    await this.docker.createVolume({
      Name: this.volume(space),
      Labels: { 'uim.claude': this.o.volumePrefix },
    });
    return this.withBox(space, signal, async (box) => {
      const run = await this.exec(box, ['claude', 'auth', 'login', '--claudeai']);
      let shown = false;
      run.onOutput(() => {
        const url = shown ? null : loginLink(run.output());
        if (!url) return;
        shown = true;
        void onLink(url);
      });
      // Never closed: closing it can close the whole connection, and Claude Code's last words with it.
      void code.then((c) => run.stdin.write(`${c}\n`)).catch(() => undefined);
      const exit = await run.ended;
      if (signal.aborted) throw new ClaudeLoginFailed(String(signal.reason));
      if (exit !== 0) throw new ClaudeLoginFailed(loginFailure(run.output()));
      const status = await this.exec(box, ['claude', 'auth', 'status']);
      await status.ended;
      const ok = loginStatus(status.output());
      if (!ok) throw new ClaudeLoginFailed(loginFailure(''));
      return ok;
    });
  }

  /**
   * Logs out and deletes every login volume of this machine that `inUse` does not name. Volumes are listed
   * first: a sign-in is in the database before its volume exists, so a new one is never taken for an old one.
   * A volume a job still uses is left for the next sweep.
   */
  async sweep(inUse: () => Promise<Set<string>>): Promise<void> {
    const label = `uim.claude=${this.o.volumePrefix}`;
    const { Volumes } = await this.docker.listVolumes({ filters: JSON.stringify({ label: [label] }) });
    const keep = await inUse();
    for (const { Name } of Volumes ?? []) {
      if (!Name.startsWith(this.o.volumePrefix)) continue;
      const space = Name.slice(this.o.volumePrefix.length);
      if (keep.has(space)) continue;
      const users = await this.docker.listContainers({ all: true, filters: { volume: [Name] } });
      if (users.length > 0) continue;
      await this.withBox(space, AbortSignal.timeout(30_000), async (box) => {
        const out = await this.exec(box, ['claude', 'auth', 'logout']);
        await out.ended;
      }).catch(() => undefined); // the login is deleted below in any case
      await this.docker.getVolume(Name).remove();
    }
  }

  /** Sign-in boxes left by a worker that stopped in the middle. */
  async removeLeftovers(): Promise<void> {
    await removeLabelled(this.docker, `uim.claude-box=${this.o.volumePrefix}`);
  }

  private async withBox<T>(
    space: string,
    signal: AbortSignal,
    work: (box: Docker.Container) => Promise<T>,
  ): Promise<T> {
    const o = this.o;
    const name = `${o.volumePrefix}${space}-login`;
    const Labels = { 'uim.claude-box': o.volumePrefix };
    const network = await this.docker.createNetwork({ Name: name, Internal: true, Labels });
    let box: Docker.Container | null = null;
    const stop = () => void box?.remove({ force: true }).catch(() => undefined);
    const timer = setTimeout(stop, o.timeoutMs ?? 10 * 60_000);
    signal.addEventListener('abort', stop, { once: true });
    try {
      box = await this.docker.createContainer({
        name,
        Image: o.image,
        User: 'root',
        Labels,
        Cmd: ['sleep', 'infinity'],
        WorkingDir: '/tmp',
        Env: claudeEnv(o.egressPort),
        HostConfig: {
          Mounts: [{ Type: 'volume', Source: this.volume(space), Target: CLAUDE_DIR, ReadOnly: false }],
          NetworkMode: name,
          Memory: 1024 ** 3,
          Init: true,
        },
      });
      await network.connect({ Container: o.egressContainer, EndpointConfig: { Aliases: [EGRESS_ALIAS] } });
      if (signal.aborted) throw new ClaudeLoginFailed(String(signal.reason));
      await box.start();
      return await work(box);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      await box?.remove({ force: true }).catch(() => undefined);
      await network.disconnect({ Container: o.egressContainer, Force: true }).catch(() => undefined);
      await network.remove().catch(() => undefined);
    }
  }

  private async exec(box: Docker.Container, Cmd: string[]) {
    const exec = await box.exec({ Cmd, AttachStdin: true, AttachStdout: true, AttachStderr: true });
    const stream = await exec.start({ hijack: true, stdin: true });
    let text = '';
    let listener = () => {};
    const sink = { write: (chunk: Buffer) => ((text += chunk.toString('utf8')), listener(), true) };
    this.docker.modem.demuxStream(
      stream,
      sink as unknown as NodeJS.WritableStream,
      sink as unknown as NodeJS.WritableStream,
    );
    // The exit code is asked for until the command has really ended: the stream can close a moment earlier.
    const ended = (async () => {
      await new Promise<void>((resolve) => {
        for (const event of ['end', 'close', 'error']) stream.on(event, () => resolve());
      });
      for (;;) {
        const i = await exec.inspect().catch(() => null);
        if (!i) return 1; // the box was removed: cancelled, or out of time
        if (!i.Running) return i.ExitCode ?? 1;
        await new Promise((r) => setTimeout(r, 100));
      }
    })();
    return {
      stdin: stream,
      ended,
      output: () => text,
      onOutput: (l: () => void) => {
        listener = l;
        l();
      },
    };
  }
}

/** Settings of every box that runs Claude Code. Its only way out is the proxy. */
export function claudeEnv(egressPort: number): string[] {
  return [
    `CLAUDE_CONFIG_DIR=${CLAUDE_DIR}`,
    `HTTPS_PROXY=http://${EGRESS_ALIAS}:${egressPort}`,
    `HTTP_PROXY=http://${EGRESS_ALIAS}:${egressPort}`,
    'IS_SANDBOX=1',
    'DISABLE_AUTOUPDATER=1',
    'DISABLE_TELEMETRY=1',
    'DISABLE_ERROR_REPORTING=1',
    // A person's own claude.ai connectors (their mail, their files) must never be open to a job.
    'ENABLE_CLAUDEAI_MCP_SERVERS=false',
  ];
}
