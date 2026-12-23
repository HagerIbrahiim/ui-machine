import { takePluginKey } from '@uim/store';
import { answer, preflight, readBody } from '@/lib/plugin-api';
import { machine } from '@/lib/server';

export const OPTIONS = preflight;

/** The plugin asks if the person pressed Allow. */
export async function POST(req: Request) {
  let secret: unknown;
  try {
    secret = JSON.parse((await readBody(req, 1000)).toString('utf8')).secret;
  } catch {
    secret = null;
  }
  if (typeof secret !== 'string') return answer({ error: 'No secret.' }, 400);
  return answer(await takePluginKey(machine().sql, secret));
}
