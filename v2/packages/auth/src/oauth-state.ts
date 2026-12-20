import { generateState } from 'arctic';
import type { ProviderId } from '@uim/providers';

export const OAUTH_COOKIE = 'uim_oauth';
export type Intent = 'login' | 'link';

export interface PendingLogin {
  state: string;
  provider: ProviderId;
  intent: Intent;
}

export function newPendingLogin(provider: ProviderId, intent: Intent): PendingLogin {
  return { state: generateState(), provider, intent };
}

export function readPendingLogin(raw: string | undefined): PendingLogin | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as PendingLogin;
    return typeof p.state === 'string' && (p.intent === 'login' || p.intent === 'link') ? p : null;
  } catch {
    return null;
  }
}

/** Constant-time compare, so the state cannot be guessed letter by letter. */
export function sameState(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
