import 'server-only';
import { pluginUser } from '@uim/store';
import { machine } from './server';

/**
 * The plugin's window has no address of its own, so any page may call these routes. That is safe: they never read
 * the login cookie, only the plugin's own key.
 */
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-private-network': 'true',
  'access-control-max-age': '600',
  'cache-control': 'no-store',
};

export const preflight = () => new Response(null, { status: 204, headers: CORS });
export const answer = (body: object, status = 200) => Response.json(body, { status, headers: CORS });

/** The person whose plugin asks, or null. */
export async function callerOf(req: Request): Promise<{ id: number; name: string } | null> {
  const key = /^Bearer ([\w-]{20,100})$/.exec(req.headers.get('authorization') ?? '')?.[1];
  return key ? pluginUser(machine().sql, key) : null;
}

export class TooBig extends Error {}

/** The request's body, never more than `max` bytes in memory. */
export async function readBody(req: Request, max: number): Promise<Buffer> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new TooBig();
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}
