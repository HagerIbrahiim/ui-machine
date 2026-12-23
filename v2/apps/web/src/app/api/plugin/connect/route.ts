import { requestPlugin } from '@uim/store';
import { answer, preflight } from '@/lib/plugin-api';
import { machine } from '@/lib/server';

export const OPTIONS = preflight;

/** A plugin asks to be connected. The person allows it on the page at `path`. */
export async function POST() {
  const r = await requestPlugin(machine().sql);
  if (!r) return answer({ error: 'Too many people are connecting now. Try again in a few minutes.' }, 429);
  return answer({ secret: r.secret, code: r.code, path: `/connect-figma?id=${r.id}` });
}
