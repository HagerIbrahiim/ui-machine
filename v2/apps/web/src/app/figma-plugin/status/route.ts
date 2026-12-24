import { hasPlugin } from '@uim/store';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** The connect page asks until the plugin is connected. */
export async function GET() {
  const user = await currentUser();
  if (!user) return new Response('Log in first.', { status: 401 });
  const connected = await hasPlugin(machine().sql, user.id);
  return Response.json({ connected }, { headers: { 'cache-control': 'no-store' } });
}
