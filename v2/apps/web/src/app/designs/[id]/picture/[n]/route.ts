import { designPicture } from '@uim/store';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** The picture of one sent frame, only for the person who sent it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const user = await currentUser();
  if (!user) return new Response('Log in first.', { status: 401 });
  const { id, n } = await params;
  const picture = await designPicture(machine().sql, user.id, id, Number(n));
  if (!picture) return new Response('Not found.', { status: 404 });
  return new Response(new Uint8Array(picture), {
    headers: { 'content-type': 'image/png', 'cache-control': 'private, max-age=86400, immutable' },
  });
}
