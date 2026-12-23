import { saveDesign } from '@uim/store';
import { TooBig, answer, callerOf, preflight, readBody } from '@/lib/plugin-api';
import { SENT_LIMITS, readSentDesign } from '@/lib/sent-design';
import { machine } from '@/lib/server';

export const OPTIONS = preflight;

/** Takes a design from the plugin. The person goes on at `path`. */
export async function POST(req: Request) {
  const user = await callerOf(req);
  if (!user) return answer({ error: 'Not connected.' }, 401);
  let body: Buffer;
  try {
    body = await readBody(req, SENT_LIMITS.zipped);
  } catch (e) {
    if (e instanceof TooBig) return answer({ error: 'This design is too big. Send fewer frames.' }, 413);
    throw e;
  }
  const read = readSentDesign(body);
  if (!read.ok) return answer({ error: read.error }, 400);
  const id = await saveDesign(machine().sql, user.id, read.design);
  return answer({ path: `/screens/new?design=${id}` });
}
