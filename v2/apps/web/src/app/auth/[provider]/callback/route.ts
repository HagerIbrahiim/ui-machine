import { NextResponse, type NextRequest } from 'next/server';
import { LoginRefused, SESSION_COOKIE, completeLogin, createSession } from '@uim/auth';
import type { ProviderId } from '@uim/providers';
import { claimFigma, isUuid } from '@uim/store';
import { CONNECT_COOKIE, SETUP_COOKIE } from '@/lib/connect-cookie';
import { machine } from '@/lib/server';
import { cookieOptions, currentUser } from '@/lib/session';
import { OAUTH_COOKIE, readPendingLogin, sameState } from '@uim/auth';

export async function GET(req: NextRequest, ctx: { params: Promise<{ provider: string }> }) {
  const { provider: id } = await ctx.params;
  const m = machine();
  const fail = (reason: string, to = '/login') => {
    const res = NextResponse.redirect(new URL(`${to}?error=${encodeURIComponent(reason)}`, m.publicUrl));
    res.cookies.delete({ name: OAUTH_COOKIE, path: '/auth' });
    return res;
  };

  const provider = m.providers[id as ProviderId];
  const pending = readPendingLogin(req.cookies.get(OAUTH_COOKIE)?.value);
  const state = req.nextUrl.searchParams.get('state') ?? '';
  const code = req.nextUrl.searchParams.get('code');
  if (!provider || !pending || pending.provider !== id || !sameState(pending.state, state)) {
    return fail('The login expired or did not start here. Try again.');
  }
  if (!code) return fail(`${provider.label} did not allow the login.`);

  const me = pending.intent === 'link' ? await currentUser() : null;
  if (pending.intent === 'link' && !me) return fail('Log in first, then connect the other account.');
  try {
    const tokens = await provider.exchangeCode(code);
    const { userId } = await completeLogin(m.sql, m.keys, provider, tokens, me?.id ?? null);
    // They signed in to Figma in the setup script just before. A key that is over changes nothing: the home page
    // then asks for Figma.
    const setup = req.cookies.get(SETUP_COOKIE)?.value;
    if (setup) await claimFigma(m.sql, userId, setup);
    // The login started at the Figma plugin's page: back to it.
    const connect = req.cookies.get(CONNECT_COOKIE)?.value;
    const next = me ? '/accounts' : isUuid(connect) ? `/connect-figma?id=${connect}` : '/';
    const res = NextResponse.redirect(new URL(next, m.publicUrl));
    res.cookies.delete({ name: OAUTH_COOKIE, path: '/auth' });
    res.cookies.delete({ name: CONNECT_COOKIE, path: '/auth' });
    res.cookies.delete({ name: SETUP_COOKIE, path: '/auth' });
    if (!me) {
      const session = await createSession(m.sql, userId);
      res.cookies.set(SESSION_COOKIE, session.token, cookieOptions(session.expiresAt));
    }
    return res;
  } catch (e) {
    if (e instanceof LoginRefused) return fail(e.message, me ? '/accounts' : '/login');
    console.error(`login with ${id} failed: ${(e as Error).message}`);
    return fail(`The login with ${provider.label} failed. Try again.`, me ? '/accounts' : '/login');
  }
}
