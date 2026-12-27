import 'server-only';
import type { NextRequest } from 'next/server';

const MOVED = 'moved';

/**
 * The same page on the public address, or null when it is open there already. A login always comes back to the
 * public address and its cookies stay on one address, so it has to start there too, also on the PC that runs the
 * website, where it opens on localhost as well.
 */
export function onPublicAddress(req: NextRequest, publicUrl: URL): URL | null {
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  // Only once: a proxy that does not pass the address on would make this go round for ever.
  if (host === publicUrl.host || req.nextUrl.searchParams.has(MOVED)) return null;
  const url = new URL(req.nextUrl.pathname + req.nextUrl.search, publicUrl);
  url.searchParams.set(MOVED, '1');
  return url;
}
