import { failRead } from '@uim/store';
import { answer, callerOf, preflight, readBody } from '@/lib/plugin-api';
import { machine } from '@/lib/server';

export const OPTIONS = preflight;

/** The plugin could not read a frame. The person sees why on the job's page. */
export async function POST(req: Request) {
  const user = await callerOf(req);
  if (!user) return answer({ error: 'Not connected.' }, 401);
  let told: { id?: unknown; error?: unknown };
  try {
    told = Object(JSON.parse((await readBody(req, 10_000)).toString('utf8')));
  } catch {
    told = {};
  }
  if (typeof told.id !== 'string') return answer({ error: 'No id.' }, 400);
  const error = typeof told.error === 'string' && told.error ? told.error.slice(0, 300) : 'No reason given.';
  await failRead(machine().sql, user.id, told.id, `Figma could not read a frame: ${error}`);
  return answer({});
}
