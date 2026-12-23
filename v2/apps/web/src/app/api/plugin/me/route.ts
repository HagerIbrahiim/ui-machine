import { answer, callerOf, preflight } from '@/lib/plugin-api';

export const OPTIONS = preflight;

/** The plugin checks that it is still connected. */
export async function POST(req: Request) {
  const user = await callerOf(req);
  return user ? answer({ name: user.name }) : answer({ error: 'Not connected.' }, 401);
}
