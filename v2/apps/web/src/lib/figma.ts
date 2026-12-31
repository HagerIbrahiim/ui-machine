import 'server-only';
import { NotAllowed } from '@uim/auth';
import { figmaAccount, figmaLogin, hasPlugin, type FigmaLoginState } from '@uim/store';
import { machine } from './server';

/** What the Accounts page shows. Plain values only: it goes to the browser. */
export interface FigmaView {
  connected: boolean;
  refused: boolean;
  login: {
    state: FigmaLoginState;
    /** The screen to sign in on. */
    screen: string | null;
    error: string | null;
  } | null;
}

/** The box is up in a few seconds. Longer means the worker is not running. */
const SILENT_MS = 60_000;

export async function figmaView(userId: number): Promise<FigmaView> {
  const { sql } = machine();
  const [account, login] = await Promise.all([figmaAccount(sql, userId), figmaLogin(sql, userId)]);
  const silent = login?.state === 'starting' && Date.now() - login.createdAt.getTime() > SILENT_MS;
  return {
    connected: !!account,
    refused: account?.refused ?? false,
    login: silent
      ? {
          state: 'failed',
          screen: null,
          error: 'The machine does not answer. Check that it is running, then try again.',
        }
      : login && { state: login.state, screen: login.screen, error: login.error },
  };
}

/** How a person's frames are read: with their Figma login on this machine, by their plugin, or not at all yet. */
export async function figmaWay(userId: number): Promise<'login' | 'plugin' | null> {
  const { sql } = machine();
  const account = await figmaAccount(sql, userId);
  if (account && !account.refused) return 'login';
  return (await hasPlugin(sql, userId)) ? 'plugin' : null;
}

/** A design is read only with its requester's own Figma, so there must be one before a job is queued. */
export async function requireFigma(userId: number): Promise<'login' | 'plugin'> {
  const way = await figmaWay(userId);
  if (!way) throw new NotAllowed('Connect Figma on the Accounts page first.');
  return way;
}
