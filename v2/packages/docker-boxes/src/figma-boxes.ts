import { randomInt } from 'node:crypto';
import Docker from 'dockerode';
import { StopError } from '@uim/core';
import { removeLabelled } from './leftovers.ts';

/** Where the Figma app keeps a person's login, in the Figma box. */
const CONFIG_DIR = '/home/app/.config';
const EXPORT_PORT = 7080;
const SCREEN_PORT = 6080;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/** The sign-in did not work. The message is shown to the person as is. */
export class FigmaLoginFailed extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FigmaLoginFailed';
  }
}

/** Figma no longer accepts this person's saved login. */
export class FigmaSignedOut extends StopError {
  constructor() {
    super('Figma asks you to sign in again. Connect Figma on the Accounts page, then run again.');
  }
}

/** What the box says it is doing (images/figma/server.mjs). */
export type FigmaPhase = 'starting' | 'login' | 'saving' | 'signed-in' | 'ready' | 'failed';

/** VNC takes 8 characters at most. */
export const screenPassword = (): string =>
  Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

/**
 * The address of a box's screen. The password is after the #, so it is never sent in a request or written in a
 * log. 127.0.0.1, not localhost: the website's login cookie is for localhost, and must not go to the box.
 */
export function screenUrl(port: string, password: string): string {
  return `http://127.0.0.1:${port}/vnc.html?autoconnect=1&reconnect=1&resize=scale#password=${password}`;
}

/** Only the file, without what people paste after it. */
export function figmaFile(link: string): string {
  const u = new URL(link);
  return `${u.origin}${u.pathname}`;
}

export interface FigmaBoxesOptions {
  docker?: Docker;
  image: string;
  /** Volumes are named `<prefix><space>`; two machines on one PC use different prefixes. */
  volumePrefix: string;
  /** This process's own container, joined to the box's network to talk to it. */
  selfContainer: string;
  loginTimeoutMs?: number;
  openTimeoutMs?: number;
  pollMs?: number;
}

/**
 * One Figma box per person and only while it is needed: to sign in, or to take a design out. The login stays in
 * that person's volume. Each box has a network of its own, so it reaches Figma but no other part of the machine.
 */
export class FigmaBoxes {
  private readonly docker: Docker;

  constructor(private readonly o: FigmaBoxesOptions) {
    this.docker = o.docker ?? new Docker();
  }

  volume(space: string): string {
    return `${this.o.volumePrefix}${space}`;
  }

  /** One whole sign-in: the person does it on the box's screen. Throws FigmaLoginFailed. */
  async login(
    space: string,
    on: { screen: (url: string) => Promise<void>; saving: () => Promise<void> },
    signal: AbortSignal,
  ): Promise<void> {
    await this.docker.createVolume({
      Name: this.volume(space),
      Labels: { 'uim.figma': this.o.volumePrefix },
    });
    const timeout = AbortSignal.timeout(this.o.loginTimeoutMs ?? 10 * 60_000);
    const password = screenPassword();
    try {
      await this.withBox(
        `${this.volume(space)}-login`,
        space,
        { env: [`VNC_PASSWORD=${password}`], screen: true },
        AbortSignal.any([signal, timeout]),
        async (box, host, stopped) => {
          await this.until(stopped, async () => (await fetch(`http://${host}:${SCREEN_PORT}/vnc.html`)).ok);
          const { Ports } = (await box.inspect()).NetworkSettings;
          const port = Ports[`${SCREEN_PORT}/tcp`]?.[0]?.HostPort;
          if (!port) throw new Error('the Figma screen has no port');
          await on.screen(screenUrl(port, password));
          let saving = false;
          await this.until(stopped, async () => {
            const phase = await this.phase(host);
            if (phase === 'saving' && !saving) {
              saving = true;
              await on.saving();
            }
            return phase === 'signed-in';
          });
        },
      );
    } catch (e) {
      if (signal.aborted) throw new FigmaLoginFailed(String(signal.reason));
      if (timeout.aborted)
        throw new FigmaLoginFailed('The sign-in took too long. Press Connect to try again.');
      throw e;
    }
  }

  /** Opens the design file with this person's Figma, for as long as `work` takes. */
  async open<T>(
    space: string,
    figmaUrl: string,
    signal: AbortSignal,
    work: (baseUrl: string) => Promise<T>,
  ): Promise<T> {
    const timeout = AbortSignal.timeout(this.o.openTimeoutMs ?? 6 * 60_000);
    const env = [`FIGMA_FILE_URL=${figmaFile(figmaUrl)}`, 'ONE_TRY=1'];
    const name = `${this.volume(space)}-job`;
    return this.withBox(name, space, { env }, signal, async (_box, host, stopped) => {
      const late = new Promise<never>((_, reject) =>
        timeout.addEventListener('abort', () =>
          reject(new StopError('Figma did not open in time. Run again.')),
        ),
      );
      const ready = this.until(stopped, async () => {
        const phase = await this.phase(host);
        if (phase === 'login') throw new FigmaSignedOut();
        if (phase === 'failed')
          throw new StopError(
            'Figma could not open this file with your account. Use a file you can edit, or your own copy of it.',
          );
        return phase === 'ready';
      });
      await Promise.race([ready, late]);
      return Promise.race([work(`http://${host}:${EXPORT_PORT}`), stopped]);
    });
  }

  /**
   * Deletes every login volume of this machine that `inUse` does not name. Volumes are listed first: a sign-in is
   * in the database before its volume exists, so a new one is never taken for an old one. A volume a box still
   * uses is left for the next sweep.
   */
  async sweep(inUse: () => Promise<Set<string>>): Promise<void> {
    const label = `uim.figma=${this.o.volumePrefix}`;
    const { Volumes } = await this.docker.listVolumes({ filters: JSON.stringify({ label: [label] }) });
    const keep = await inUse();
    for (const { Name } of Volumes ?? []) {
      if (!Name.startsWith(this.o.volumePrefix) || keep.has(Name.slice(this.o.volumePrefix.length))) continue;
      const users = await this.docker.listContainers({ all: true, filters: { volume: [Name] } });
      if (users.length === 0) await this.docker.getVolume(Name).remove();
    }
  }

  /** Boxes left by a worker that stopped in the middle. */
  async removeLeftovers(): Promise<void> {
    await removeLabelled(this.docker, `uim.figma-box=${this.o.volumePrefix}`);
  }

  private async phase(host: string): Promise<FigmaPhase> {
    const res = await fetch(`http://${host}:${EXPORT_PORT}/status`, { signal: AbortSignal.timeout(5000) });
    return ((await res.json()) as { phase: FigmaPhase }).phase;
  }

  /** Asks again until the answer is yes. A box that does not answer yet is only slow; other errors end it. */
  private async until(stopped: Promise<never>, check: () => Promise<boolean>): Promise<void> {
    let over = false;
    const loop = async () => {
      while (!over) {
        const yes = await check().catch((e: Error) => {
          if (e.name === 'TypeError' || e.name === 'TimeoutError') return false; // fetch: not reachable yet
          throw e;
        });
        if (yes) return;
        await new Promise((r) => setTimeout(r, this.o.pollMs ?? 1000));
      }
    };
    try {
      await Promise.race([loop(), stopped]);
    } finally {
      over = true;
    }
  }

  private async withBox<T>(
    name: string,
    space: string,
    how: { env: string[]; screen?: boolean },
    signal: AbortSignal,
    work: (box: Docker.Container, host: string, stopped: Promise<never>) => Promise<T>,
  ): Promise<T> {
    const o = this.o;
    const Labels = { 'uim.figma-box': o.volumePrefix, 'uim.figma-name': name };
    signal.throwIfAborted();
    // A person has one box of each kind, so one that is already there was left by a crash.
    await removeLabelled(this.docker, `uim.figma-name=${name}`);
    let onAbort = () => {};
    const stopped = new Promise<never>((_, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });
    stopped.catch(() => undefined);
    const network = await this.docker.createNetwork({ Name: name, Labels });
    let box: Docker.Container | null = null;
    try {
      box = await this.docker.createContainer({
        name,
        Image: o.image,
        Labels,
        Env: how.env,
        ExposedPorts: { [`${SCREEN_PORT}/tcp`]: {} },
        HostConfig: {
          Mounts: [{ Type: 'volume', Source: this.volume(space), Target: CONFIG_DIR, ReadOnly: false }],
          NetworkMode: name,
          Memory: 4 * 1024 ** 3,
          ShmSize: 1024 ** 3,
          CapDrop: ['ALL'],
          SecurityOpt: ['no-new-privileges'],
          Ulimits: [{ Name: 'core', Soft: 1, Hard: 1 }],
          // A free port, for this PC only.
          PortBindings: how.screen ? { [`${SCREEN_PORT}/tcp`]: [{ HostIp: '127.0.0.1', HostPort: '' }] } : {},
        },
      });
      await network.connect({ Container: o.selfContainer });
      signal.throwIfAborted();
      await box.start();
      return await work(box, name, stopped);
    } finally {
      signal.removeEventListener('abort', onAbort);
      // Stopped first, not killed: Figma saves its login when it closes.
      if (!how.screen) await box?.stop({ t: 15 }).catch(() => undefined);
      await box?.remove({ force: true }).catch(() => undefined);
      await network.disconnect({ Container: o.selfContainer, Force: true }).catch(() => undefined);
      await network.remove().catch(() => undefined);
    }
  }
}
