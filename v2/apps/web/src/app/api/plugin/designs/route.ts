import { failRead, finishRead, openRead } from '@uim/store';
import { TooBig, answer, callerOf, preflight, readBody } from '@/lib/plugin-api';
import { SENT_LIMITS, readSentDesign } from '@/lib/sent-design';
import { machine } from '@/lib/server';

export const OPTIONS = preflight;

/** Takes the frame the plugin was asked to read. */
export async function POST(req: Request) {
  const user = await callerOf(req);
  if (!user) return answer({ error: 'Not connected.' }, 401);
  const { sql } = machine();
  const id = new URL(req.url).searchParams.get('read') ?? '';
  const read = await openRead(sql, user.id, id);
  if (!read) return answer({ error: 'Nobody waits for this design any more.' }, 409);
  const refuse = async (error: string, status: number) => {
    await failRead(sql, user.id, id, error);
    return answer({ error }, status);
  };
  let body: Buffer;
  try {
    body = await readBody(req, SENT_LIMITS.zipped);
  } catch (e) {
    if (e instanceof TooBig) return refuse('This frame is too big.', 413);
    throw e;
  }
  const sent = readSentDesign(body);
  if (!sent.ok) return refuse(sent.error, 400);
  if (sent.fileKey !== read.fileKey || sent.nodeId !== read.nodeId)
    return refuse('Figma sent another frame. Press Run again.', 400);
  await finishRead(sql, user.id, id, body);
  return answer({});
}
