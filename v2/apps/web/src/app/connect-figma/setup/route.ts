import { NextResponse, type NextRequest } from 'next/server';
import { claimFigma } from '@uim/store';
import { SETUP_COOKIE, SETUP_SECONDS, connectCookie } from '@/lib/connect-cookie';
import { onPublicAddress } from '@/lib/public-address';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';

/**
 * Opened by the setup script after its person signed in to Figma there: this website account gets that login. Not
 * logged in yet: remembers the key, and the login takes it (auth/[provider]/callback).
 */
export async function GET(req: NextRequest) {
  const { publicUrl, sql } = machine();
  const moved = onPublicAddress(req, publicUrl);
  if (moved) return NextResponse.redirect(moved);

  const key = req.nextUrl.searchParams.get('key') ?? '';
  const user = await currentUser();
  if (!user) {
    const res = NextResponse.redirect(new URL('/login', publicUrl));
    res.cookies.set(SETUP_COOKIE, key, connectCookie(publicUrl, SETUP_SECONDS));
    return res;
  }
  if (await claimFigma(sql, user.id, key)) return NextResponse.redirect(new URL('/', publicUrl));
  const error = 'This Figma sign-in is over. Press Connect next to Figma.';
  return NextResponse.redirect(new URL(`/accounts?error=${encodeURIComponent(error)}`, publicUrl));
}
