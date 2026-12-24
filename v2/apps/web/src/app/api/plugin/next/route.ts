import { seePluginFile, takeRead } from '@uim/store';
import { answer, callerOf, preflight, readBody } from '@/lib/plugin-api';
import { FILE_KEY, SENT_LIMITS } from '@/lib/sent-design';
import { machine } from '@/lib/server';

export const OPTIONS = preflight;

/** The answer waits for a link this long. A plugin behind another window has slow timers, but gets answers at once. */
const WAIT_MS = 20_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The open plugin asks for the next frame to read in its file. While it reads one, it only says it is still open. */
export async function POST(req: Request) {
  const user = await callerOf(req);
  if (!user) return answer({ error: 'Not connected.' }, 401);
  let ask: { key?: unknown; name?: unknown; reading?: unknown; paused?: unknown };
  try {
    ask = Object(JSON.parse((await readBody(req, 5000)).toString('utf8')));
  } catch {
    ask = {};
  }
  const { key, name, reading, paused } = ask;
  if (typeof key !== 'string' || !FILE_KEY.test(key))
    return answer({ error: 'Figma does not say which file this is. Is it a design file?' }, 400);
  const { sql } = machine();
  const fileName = typeof name === 'string' && name ? name.slice(0, SENT_LIMITS.name) : 'Figma file';
  await seePluginFile(sql, user.id, { key, name: fileName, paused: paused === true });
  const end = Date.now() + WAIT_MS;
  while (Date.now() < end && !req.signal.aborted) {
    const read = reading ? null : await takeRead(sql, user.id, key);
    if (read) return answer({ read });
    await sleep(1000);
  }
  return answer({ read: null });
}
