import { NextResponse, type NextRequest } from 'next/server';
import type { ProviderId } from '@uim/providers';
import { onPublicAddress } from '@/lib/public-address';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';
import { OAUTH_COOKIE, newPendingLogin } from '@uim/auth';

export async function GET(req: NextRequest, ctx: { params: Promise<{ provider: string }> }) {
  const { provider: id } = await ctx.params;
  const m = machine();
  const moved = onPublicAddress(req, m.publicUrl);
  if (moved) return NextResponse.redirect(moved);
  const provider = m.providers[id as ProviderId];
  if (!provider) return NextResponse.redirect(new URL('/login?error=unknown', m.publicUrl));
  const intent = req.nextUrl.searchParams.get('intent') === 'link' ? 'link' : 'login';
  if (intent === 'link' && !(await currentUser()))
    return NextResponse.redirect(new URL('/login', m.publicUrl));

  const pending = newPendingLogin(provider.id, intent);
  const res = NextResponse.redirect(provider.authorizationUrl(pending.state));
  res.cookies.set(OAUTH_COOKIE, JSON.stringify(pending), {
    httpOnly: true,
    sameSite: 'lax',
    secure: m.publicUrl.protocol === 'https:',
    path: '/auth',
    maxAge: 600,
  });
  return res;
}
