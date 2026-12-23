import { StopError, type ClaudeAuth } from '@uim/core';
import type { ClaudeLoginBoxes } from '@uim/docker-boxes';
import {
  CHANNEL,
  claudeAccount,
  claudeSpacesInUse,
  failOpenClaudeLogins,
  finishClaudeLogin,
  markClaudeRefused,
  openClaudeCode,
  updateClaudeLogin,
  type ClaudeMessage,
  type JobRow,
  type KeyRing,
  type Sql,
} from '@uim/store';

/**
 * The Claude a job runs on. A website job uses only its requester's own login: with none it stops, and never
 * falls back to another one. The machine's own token is for command line jobs, which have no person.
 */
export async function claudeFor(
  sql: Sql,
  job: Pick<JobRow, 'userId'>,
  requesterGone: boolean,
  machine: ClaudeAuth,
  volume: (space: string) => string,
): Promise<ClaudeAuth> {
  if (requesterGone) throw new StopError('the person who asked for this screen no longer has an account.');
  if (job.userId === null) return machine;
  const account = await claudeAccount(sql, job.userId);
  if (!account) throw new StopError('connect Claude on the Accounts page, then run again.');
  if (account.refused)
    throw new StopError(
      'Claude refused the login. Connect Claude again on the Accounts page, then run again.',
    );
  return {
    env: async () => ({}),
    volume: volume(account.space),
    refused: () => markClaudeRefused(sql, account.space),
  };
}

export interface ClaudeLoginsOptions {
  sql: Sql;
  keys: KeyRing;
  boxes: Pick<ClaudeLoginBoxes, 'login' | 'sweep' | 'removeLeftovers'>;
  sweepMs?: number;
  print?: (line: string) => void;
}

interface Open {
  controller: AbortController;
  giveCode: (code: string) => void;
}

/** Runs the sign-ins people start on the Accounts page, and deletes logins nobody uses any more. */
export class ClaudeLogins {
  private readonly open = new Map<string, Open>();
  private readonly active = new Set<Promise<void>>();
  private sweeping: Promise<void> = Promise.resolve();
  private stopListening: () => Promise<void> = async () => undefined;
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly o: ClaudeLoginsOptions) {}

  private print(line: string): void {
    (this.o.print ?? console.log)(`claude: ${line}`);
  }

  async start(): Promise<void> {
    await this.o.boxes.removeLeftovers().catch((e: Error) => this.print(`cleanup failed: ${e.message}`));
    await failOpenClaudeLogins(this.o.sql, 'The machine restarted. Press Connect to try again.');
    const l = await this.o.sql.listen(CHANNEL.claude, (m) => this.handle(m));
    this.stopListening = () => l.unlisten().catch(() => undefined);
    this.sweep();
    this.timer = setInterval(() => this.sweep(), this.o.sweepMs ?? 10 * 60_000);
  }

  async stop(): Promise<void> {
    clearInterval(this.timer);
    await this.stopListening();
    for (const { controller } of this.open.values())
      controller.abort('The machine restarted. Press Connect to try again.');
    await Promise.all(this.active);
    await this.sweeping;
  }

  private handle(text: string): void {
    try {
      const m = JSON.parse(text) as ClaudeMessage;
      if (m.kind === 'login') {
        const p = this.login(m.space).finally(() => this.active.delete(p));
        this.active.add(p);
      } else if (m.kind === 'code') {
        this.open.get(m.space)?.giveCode(openClaudeCode(this.o.keys, m));
      }
    } catch (e) {
      this.print(`message ignored: ${(e as Error).message}`);
    }
    // A new sign-in replaces the person's earlier one, and a cancelled one must stop.
    this.sweep();
  }

  private async login(space: string): Promise<void> {
    if (this.open.has(space)) return;
    const { sql, boxes } = this.o;
    const controller = new AbortController();
    let giveCode: (code: string) => void = () => undefined;
    const code = new Promise<string>((resolve) => (giveCode = resolve));
    this.open.set(space, { controller, giveCode });
    try {
      const onLink = async (url: string) => {
        if (!(await updateClaudeLogin(sql, space, { state: 'waiting', url }))) controller.abort('cancelled');
      };
      const { expiresAt } = await boxes.login(space, onLink, code, controller.signal);
      if (await finishClaudeLogin(sql, space, expiresAt)) this.print('someone connected their Claude');
    } catch (e) {
      const known = (e as Error).name === 'ClaudeLoginFailed';
      if (!known) this.print(`sign-in failed: ${(e as Error).message}`);
      const error = known
        ? (e as Error).message
        : 'The sign-in could not start. Try again, or ask the admin.';
      await updateClaudeLogin(sql, space, { state: 'failed', error }).catch(() => undefined);
    } finally {
      this.open.delete(space);
      this.sweep();
    }
  }

  /** One at a time: stops sign-ins nobody waits for, then deletes unused volumes. */
  private sweep(): void {
    this.sweeping = this.sweeping
      .then(async () => {
        const inUse = await claudeSpacesInUse(this.o.sql);
        for (const [space, { controller }] of this.open) if (!inUse.has(space)) controller.abort('cancelled');
        await this.o.boxes.sweep(() => claudeSpacesInUse(this.o.sql));
      })
      .catch((e: Error) => this.print(`cleanup failed: ${e.message}`));
  }
}
