import { NextResponse, type NextRequest } from 'next/server';
import { isUuid } from '@uim/store';
import { CONNECT_COOKIE } from '@/lib/connect-cookie';
import { onPublicAddress } from '@/lib/public-address';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';

/** Not logged in yet: remembers the request, so the login comes back to it. */
export async function GET(req: NextRequest) {
  const { publicUrl } = machine();
  const moved = onPublicAddress(req, publicUrl);
  if (moved) return NextResponse.redirect(moved);

  const id = req.nextUrl.searchParams.get('id');
  if (!isUuid(id)) return NextResponse.redirect(new URL('/login', publicUrl));
  // Not logged in on the address they came from, but logged in here.
  if (await currentUser()) return NextResponse.redirect(new URL(`/connect-figma?id=${id}`, publicUrl));

  const res = NextResponse.redirect(new URL('/login', publicUrl));
  res.cookies.set(CONNECT_COOKIE, id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: publicUrl.protocol === 'https:',
    path: '/auth',
    maxAge: 600,
  });
  return res;
}
