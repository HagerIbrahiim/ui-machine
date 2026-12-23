import 'server-only';
import { NotAllowed } from '@uim/auth';
import { claudeAccount, claudeLogin } from '@uim/store';
import { machine } from './server';

/** What the Accounts page shows. Plain values only: it goes to the browser. */
export interface ClaudeView {
  connected: boolean;
  refused: boolean;
  loginExpiresAt: string | null;
  /** The login ends within 5 days, or already has. */
  endsSoon: boolean;
  pausedUntil: string | null;
  login: {
    state: 'starting' | 'waiting' | 'checking' | 'failed';
    url: string | null;
    error: string | null;
  } | null;
}

const WARN_MS = 5 * 24 * 60 * 60_000;
/** The worker answers in a few seconds. Longer means it is not running. */
const SILENT_MS = 60_000;

const day = (d: Date) =>
  d.toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long' });
const time = (d: Date) =>
  d.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });

export async function claudeView(userId: number): Promise<ClaudeView> {
  const { sql } = machine();
  const [account, login] = await Promise.all([claudeAccount(sql, userId), claudeLogin(sql, userId)]);
  const silent = login?.state === 'starting' && Date.now() - login.createdAt.getTime() > SILENT_MS;
  return {
    connected: !!account,
    refused: account?.refused ?? false,
    loginExpiresAt: account?.loginExpiresAt ? day(account.loginExpiresAt) : null,
    endsSoon: !!account?.loginExpiresAt && account.loginExpiresAt.getTime() - Date.now() < WARN_MS,
    pausedUntil: account?.pausedUntil ? time(account.pausedUntil) : null,
    login: silent
      ? {
          state: 'failed',
          url: null,
          error: 'The machine does not answer. Check that it is running, then try again.',
        }
      : login && { state: login.state, url: login.url, error: login.error },
  };
}

/** A job runs only on its requester's own Claude, so there must be one before it is queued. */
export async function hasClaude(userId: number): Promise<boolean> {
  const account = await claudeAccount(machine().sql, userId);
  return !!account && !account.refused;
}

export async function requireClaude(userId: number): Promise<void> {
  if (!(await hasClaude(userId))) throw new NotAllowed('Connect Claude on the Accounts page first.');
}
