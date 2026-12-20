import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, validateSession, type SessionUser } from '@uim/auth';
import { machine } from './server';

export function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: machine().publicUrl.protocol === 'https:',
    path: '/',
    expires,
  };
}

/** The logged-in user, or null. */
export async function currentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  const found = await validateSession(machine().sql, token);
  if (!found) return null;
  if (found.renewedUntil && token) {
    // Cookies can only be set in actions and route handlers; a failure here just keeps the old expiry.
    try {
      jar.set(SESSION_COOKIE, token, cookieOptions(found.renewedUntil));
    } catch {
      /* read-only in pages */
    }
  }
  return found.user;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) redirect('/login');
  return user;
}
