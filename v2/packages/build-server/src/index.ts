import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { AGENT_OUT_DIR, Masker, renderText, type BuildRunner, type RenderOutcome } from '@uim/core';

/**
 * The build box's only door. The agent box and the worker ask it to build, draw and measure.
 * Every answer is masked: it is the one place where secrets and the agent's world meet.
 */
export function buildServer(opts: { runner: BuildRunner; token: string; secrets: string[] }): Server {
  const masker = new Masker(opts.secrets);
  const expected = Buffer.from(`Bearer ${opts.token}`);
  let queue: Promise<unknown> = Promise.resolve();
  let doneMs = 0;
  let since: number | null = null;
  /** Counted here, where the builds Claude starts and the machine's own ones meet. */
  const timed = async <T>(fn: () => Promise<T>): Promise<T> => {
    since = Date.now();
    try {
      return await fn();
    } finally {
      doneMs += Date.now() - since;
      since = null;
    }
  };
  /** One Gradle run at a time: two at once would share the same build folders. */
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => undefined);
    return next;
  };

  const authorized = (req: IncomingMessage) => {
    const got = Buffer.from(req.headers.authorization ?? '');
    return got.length === expected.length && timingSafeEqual(got, expected);
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://build');
    const send = (code: number, body: string, type = 'application/json') => {
      res.writeHead(code, { 'content-type': `${type}; charset=utf-8` });
      res.end(masker.mask(body));
    };
    if (req.method === 'GET' && url.pathname === '/health') {
      const buildMs = doneMs + (since === null ? 0 : Date.now() - since);
      return send(200, JSON.stringify({ ok: true, building: since !== null, buildMs }));
    }
    if (!authorized(req)) return send(401, '{"error":"unauthorized"}');
    if (req.method !== 'POST' || !['/first-build', '/render'].includes(url.pathname))
      return send(404, '{"error":"not found"}');
    try {
      const outcome: RenderOutcome = await serial(() =>
        timed(() => (url.pathname === '/first-build' ? opts.runner.firstBuild() : opts.runner.render())),
      );
      if (url.searchParams.get('format') === 'text') {
        const text = outcome.ok
          ? renderText(outcome, AGENT_OUT_DIR)
          : `${outcome.kind.toUpperCase()}\n${outcome.log}`;
        return send(200, text, 'text/plain');
      }
      return send(200, JSON.stringify(outcome));
    } catch (e) {
      return send(500, JSON.stringify({ error: (e as Error).message }));
    }
  });
  server.requestTimeout = 0; // a Gradle build can take far longer than Node's default 5 minutes
  return server;
}
