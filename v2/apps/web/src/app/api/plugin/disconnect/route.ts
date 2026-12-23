import { disconnectPlugins } from '@uim/store';
import { answer, callerOf, preflight } from '@/lib/plugin-api';
import { machine } from '@/lib/server';

export const OPTIONS = preflight;

export async function POST(req: Request) {
  const user = await callerOf(req);
  if (user) await disconnectPlugins(machine().sql, user.id);
  return answer({});
}
