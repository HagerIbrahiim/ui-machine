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
import { SignIns } from './sign-ins.ts';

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

/** Sign-ins to Claude. The person pastes a code, which comes here encrypted. */
export class ClaudeLogins extends SignIns<ClaudeMessage> {
  private readonly codes = new Map<string, (code: string) => void>();

  constructor(private readonly o: ClaudeLoginsOptions) {
    const { sql, boxes, sweepMs, print } = o;
    super({
      name: 'claude',
      sql,
      channel: CHANNEL.claude,
      boxes,
      failOpen: (error) => failOpenClaudeLogins(sql, error),
      inUse: () => claudeSpacesInUse(sql),
      sweepMs,
      print,
    });
  }

  protected override other(m: ClaudeMessage): void {
    if (m.kind === 'code') this.codes.get(m.space)?.(openClaudeCode(this.o.keys, m));
  }

  protected async signIn(space: string, controller: AbortController): Promise<void> {
    const { sql, boxes } = this.o;
    const code = new Promise<string>((resolve) => this.codes.set(space, resolve));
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
      await updateClaudeLogin(sql, space, { state: 'failed', error });
    } finally {
      this.codes.delete(space);
    }
  }
}
