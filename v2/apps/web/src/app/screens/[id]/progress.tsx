'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Shot } from '@/lib/shot';
import { button } from '@/lib/ui';
import { designSays, type JobStatusView } from './status';

export interface Line {
  seq: number;
  at: string;
  kind: 'step' | 'info';
  line: string;
}

const FINISHED = ['done', 'stopped', 'cancelled', 'failed'];
const BAD = ['stopped', 'failed'];

const said: Record<string, string> = {
  queued: 'Waiting in the queue',
  running: 'Running',
  cancel_requested: 'Stopping…',
  done: 'Done',
  stopped: 'Stopped',
  cancelled: 'Cancelled',
  failed: 'Failed',
};

const colour: Record<string, string> = {
  done: 'text-green-700',
  stopped: 'text-amber-700',
  failed: 'text-red-700',
  cancelled: 'text-slate-500',
};

/** What the person has to do now. */
const note = 'rounded-md border border-amber-200 bg-amber-50 p-3';

/** A line worth jumping to when the job did not end well. */
const PROBLEM = /\b(error|exception|failed|stopped|refused|cannot|denied)\b/i;

const time = (at: string) =>
  new Date(at).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour12: false });

/**
 * Steps and logs, live. The first lines come with the page; the rest arrive as server-sent events, and the
 * browser reconnects by itself (resuming after the last line it got) if the connection drops.
 */
export function Progress({
  jobId,
  initialStatus,
  initialLines,
  cancelAction,
  runAgainAction,
}: {
  jobId: string;
  initialStatus: JobStatusView;
  initialLines: Line[];
  cancelAction: (() => Promise<void>) | null;
  runAgainAction: (() => Promise<void>) | null;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [lines, setLines] = useState(initialLines);
  const [live, setLive] = useState(!FINISHED.includes(initialStatus.status));
  const [showLogs, setShowLogs] = useState(BAD.includes(initialStatus.status));
  const logBox = useRef<HTMLPreElement>(null);
  const finished = FINISHED.includes(status.status);
  const { design } = status;

  useEffect(() => {
    if (FINISHED.includes(initialStatus.status)) return;
    const last = initialLines.at(-1)?.seq ?? 0;
    const source = new EventSource(`/screens/${jobId}/events?after=${last}`);
    source.addEventListener('status', (e) => setStatus(JSON.parse((e as MessageEvent).data)));
    source.addEventListener('logs', (e) => {
      const more = JSON.parse((e as MessageEvent).data) as Line[];
      setLines((old) => {
        const seen = old.at(-1)?.seq ?? 0;
        return [...old, ...more.filter((l) => l.seq > seen)];
      });
    });
    source.addEventListener('end', () => {
      source.close();
      setLive(false);
      router.refresh(); // the rest of the page (buttons, PR link) catches up
    });
    return () => source.close();
  }, [jobId, initialStatus.status, initialLines, router]);

  // When it ends badly, open the logs at the problem.
  useEffect(() => {
    if (BAD.includes(status.status)) setShowLogs(true);
  }, [status.status]);

  const problemSeq = useMemo(() => {
    if (!BAD.includes(status.status)) return null;
    const step = [...lines].reverse().find((l) => l.kind === 'step' && /^(FAILED|STOPPED)/.test(l.line));
    const before = [...lines].reverse().find((l) => l.kind === 'info' && PROBLEM.test(l.line));
    return (before ?? step)?.seq ?? null;
  }, [lines, status.status]);

  // Follow the end of the logs while running; jump to the problem once it failed.
  useEffect(() => {
    const box = logBox.current;
    if (!box || !showLogs) return;
    const target = problemSeq !== null ? box.querySelector(`[data-seq="${problemSeq}"]`) : null;
    if (target) target.scrollIntoView({ block: 'center' });
    else if (!finished) box.scrollTop = box.scrollHeight;
  }, [lines.length, showLogs, problemSeq, finished]);

  const steps = lines.filter((l) => l.kind === 'step');

  return (
    <>
      <section className="mb-6 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className={`text-lg font-semibold ${colour[status.status] ?? ''}`}>
              {design ? designSays(design) : (said[status.status] ?? status.status)}
              {!design && status.position ? ` (place ${status.position})` : ''}
            </p>
            {status.status === 'running' && status.step && (
              <p className="mt-1 text-sm text-slate-700">{status.step}</p>
            )}
            {status.reason && status.status !== 'done' && (
              <p className="mt-1 text-sm text-slate-700">{status.reason}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {status.prUrl && (
              <a href={status.prUrl} className={button} target="_blank" rel="noreferrer">
                Open the pull request
              </a>
            )}
            {!finished && cancelAction && status.status !== 'cancel_requested' && (
              <form action={cancelAction}>
                <button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  Cancel
                </button>
              </form>
            )}
            {finished && runAgainAction && (
              <form action={runAgainAction}>
                <button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  Run again
                </button>
              </form>
            )}
          </div>
        </div>

        {steps.length > 0 && (
          <ol className="mt-5 space-y-1.5 border-l border-slate-200 pl-4 text-sm">
            {steps.map((s, i) => {
              const current = live && i === steps.length - 1;
              const bad = /^(FAILED|STOPPED|CANCELLED|WARNING)/.test(s.line);
              return (
                <li key={s.seq} className={`relative ${bad ? 'text-amber-800' : ''}`}>
                  <span
                    className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ${
                      current ? 'animate-pulse bg-blue-600' : bad ? 'bg-amber-500' : 'bg-slate-300'
                    }`}
                  />
                  <span className="mr-2 font-mono text-xs text-slate-400">{time(s.at)}</span>
                  {s.line}
                </li>
              );
            })}
          </ol>
        )}
        {design && !design.fileOpen && <OpenPlugin otherFile={design.otherFile} />}
        {design?.fileOpen && (
          <div role="status" className={`mt-3 text-sm ${design.paused ? note : 'text-slate-500'}`}>
            {design.paused ? (
              <>
                <p className="font-medium">Bring Figma to the front for about a minute</p>
                <p>
                  It loads the file only while you can see it. The plugin says when it is ready, and then you
                  can go to other windows.
                </p>
              </>
            ) : (
              <p>Keep the plugin open in Figma until this is done. Other windows may cover it.</p>
            )}
          </div>
        )}
        {steps.length === 0 && !design && status.status === 'queued' && (
          <p className="mt-3 text-sm text-slate-500">
            It starts when a worker is free. This page updates by itself.
          </p>
        )}
      </section>

      <section className="mb-6 rounded-lg border border-slate-200 bg-white shadow-sm">
        <button
          type="button"
          onClick={() => setShowLogs((v) => !v)}
          className="flex w-full items-center justify-between px-5 py-3 text-left text-base font-semibold"
        >
          <span>
            Logs <span className="text-sm font-normal text-slate-500">({lines.length} lines)</span>
          </span>
          <span className="text-sm text-slate-500">{showLogs ? 'Hide' : 'Show'}</span>
        </button>
        {showLogs && (
          <pre
            ref={logBox}
            className="max-h-[32rem] overflow-auto border-t border-slate-200 bg-slate-950 px-4 py-3 font-mono text-xs leading-5 text-slate-200"
          >
            {lines.map((l) => (
              <div
                key={l.seq}
                data-seq={l.seq}
                className={`whitespace-pre-wrap break-all ${l.seq === problemSeq ? 'bg-red-900/60' : ''} ${
                  l.kind === 'step' ? 'font-semibold text-white' : ''
                }`}
              >
                <span className="select-none text-slate-500">{time(l.at)} </span>
                {l.kind === 'step' ? '▶ ' : '  '}
                {l.line}
              </div>
            ))}
            {lines.length === 0 && <span className="text-slate-500">No lines yet.</span>}
          </pre>
        )}
      </section>
    </>
  );
}

/** The plugin is not open in the design's file. The job goes on by itself once it is. */
function OpenPlugin({ otherFile }: { otherFile: string | null }) {
  return (
    <div role="status" className={`mt-3 text-sm ${note}`}>
      <p className="font-medium">Open the plugin in this design&rsquo;s file</p>
      {otherFile && (
        <p className="mt-1">It is open in &ldquo;{otherFile}&rdquo;, but the link is from another file.</p>
      )}
      <ol className="mt-1 list-decimal pl-5">
        <li>Open the file in the Figma desktop app.</li>
        <li>
          Open the plugin from the menu below, and keep its window open. <b>Ctrl+Alt+P</b> also works, if you
          used it since Figma started.
        </li>
      </ol>
      <p className="mt-1 text-slate-600">This page goes on by itself.</p>
      <Shot name="run" alt="Figma menu, Plugins, Development, UI Machine" />
    </div>
  );
}
