import { CHANNEL, designWait, getJob, readLogs } from '@uim/store';
import { FINISHED, jobForUser } from '@/lib/jobs';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';
import { statusOf } from '../status';

export const dynamic = 'force-dynamic';

/** Even with no new line, the status (place in queue) is sent again this often, and keeps proxies awake. */
const TICK_MS = 5_000;

/**
 * Live progress as server-sent events: `status` (when it changes), `logs` (new lines, already masked when
 * stored; the event id is the last line's number, so a reconnecting browser resumes where it was) and
 * `end` once the job has finished and every line was sent.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response('Log in first.', { status: 401 });
  const { id } = await params;
  if (!(await jobForUser(user.id, id))) return new Response('Not found.', { status: 404 });

  const sql = machine().sql;
  const resume = request.headers.get('last-event-id') ?? new URL(request.url).searchParams.get('after');
  let after = Math.max(0, Number(resume) || 0);
  const encoder = new TextEncoder();
  let wake: () => void = () => undefined;
  let closed = false;
  const listener = await sql.listen(CHANNEL.logs, (jobId) => {
    if (jobId === id) wake();
  });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown, eventId?: number) =>
        controller.enqueue(
          encoder.encode(
            `${eventId !== undefined ? `id: ${eventId}\n` : ''}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
          ),
        );
      let lastStatus = '';
      try {
        while (!closed) {
          const job = await getJob(sql, id);
          if (!job) break;
          const status = JSON.stringify(statusOf(job, await designWait(sql, id)));
          if (status !== lastStatus) {
            send('status', JSON.parse(status));
            lastStatus = status;
          } else {
            controller.enqueue(encoder.encode(': tick\n\n'));
          }
          const lines = await readLogs(sql, id, after);
          if (lines.length > 0) {
            after = lines.at(-1)!.seq;
            send('logs', lines, after);
          }
          if (FINISHED.includes(job.status)) {
            send('end', {});
            break;
          }
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, TICK_MS);
            wake = () => {
              clearTimeout(t);
              resolve();
            };
          });
        }
      } catch {
        // the browser went away mid-write, or the database blinked: the browser reconnects by itself
      } finally {
        closed = true;
        await listener.unlisten().catch(() => undefined);
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
    cancel() {
      closed = true;
      wake();
    },
  });
  request.signal.addEventListener('abort', () => {
    closed = true;
    wake();
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      // no-transform: the server's gzip would otherwise hold the events back
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
      connection: 'keep-alive',
    },
  });
}
