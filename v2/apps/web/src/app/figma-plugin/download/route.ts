import { pluginZip } from '@/lib/plugin-files';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await currentUser())) return new Response('Log in first.', { status: 401 });
  return new Response(await pluginZip(machine().publicUrl), {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': 'attachment; filename="ui-machine-figma.zip"',
      'cache-control': 'no-store',
    },
  });
}
