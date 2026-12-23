import { NextResponse, type NextRequest } from 'next/server';
import { isUuid } from '@uim/store';
import { CONNECT_COOKIE } from '@/lib/connect-cookie';
import { machine } from '@/lib/server';

/** Not logged in yet: remembers the request, so the login comes back to it. */
export function GET(req: NextRequest) {
  const { publicUrl } = machine();
  const res = NextResponse.redirect(new URL('/login', publicUrl));
  const id = req.nextUrl.searchParams.get('id');
  if (isUuid(id))
    res.cookies.set(CONNECT_COOKIE, id, {
      httpOnly: true,
      sameSite: 'lax',
      secure: publicUrl.protocol === 'https:',
      path: '/auth',
      maxAge: 600,
    });
  return res;
}
