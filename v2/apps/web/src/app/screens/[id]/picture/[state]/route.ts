import { readFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { jobForUser } from '@/lib/jobs';
import { currentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** A picture name as the adapters write it: `s1/side-by-side.png`. Nothing else is ever served. */
const PICTURE = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+\.png$/;

/**
 * The "Figma, then the app" picture of one state, for people who can read the job's repo. The state is
 * picked by its number in the job's result, never by a path from the browser.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; state: string }> }) {
  const user = await currentUser();
  if (!user) return new Response('Log in first.', { status: 401 });
  const { id, state } = await params;
  const view = await jobForUser(user.id, id);
  const picture = view?.job.result?.states?.[Number(state)]?.sideBySidePng;
  if (!view || !/^\d+$/.test(state) || !picture || !PICTURE.test(picture) || picture.includes('..'))
    return new Response('Not found.', { status: 404 });

  const outDir = resolve(process.env.UIM_JOBS_ROOT ?? '/jobs', id, 'out');
  const file = resolve(join(outDir, picture));
  if (!file.startsWith(outDir + sep)) return new Response('Not found.', { status: 404 });
  try {
    const png = await readFile(file);
    return new Response(png, {
      headers: {
        'content-type': 'image/png',
        // A job's pictures never change; only this browser may keep them.
        'cache-control': 'private, max-age=86400, immutable',
      },
    });
  } catch {
    return new Response('The picture is no longer kept.', { status: 404 });
  }
}
