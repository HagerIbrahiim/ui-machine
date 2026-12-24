'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Shot } from '@/lib/shot';
import { STAGES, reached, stageOf } from '@/lib/stages';
import { button, quietButton } from '@/lib/ui';
import { burst } from '@/components/fx';
import { Check, Close } from '@/components/icons';
import { Pip, type Mood } from '@/components/pip';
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

  // It was watched to the end, and it worked.
  useEffect(() => {
    if (status.status === 'done' && initialStatus.status !== 'done')
      burst({ x: innerWidth / 2, y: innerHeight / 3 }, { n: 90, speed: 620 });
  }, [status.status, initialStatus.status]);

  const steps = lines.filter((l) => l.kind === 'step');
  const bad = BAD.includes(status.status);
  // Reading the design comes before the stages.
  const started = steps.some((s) => stageOf(s.line) !== null);
  const stage = reached(steps.map((s) => s.line));
  const mood: Mood =
    status.status === 'done' ? 'happy' : finished ? 'sleep' : status.status === 'running' ? 'work' : 'awake';

  return (
    <>
      <section className="panel mb-6 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-5">
          <Pip mood={mood} className="w-20 shrink-0" />
          <div className="min-w-0 flex-1 basis-60">
            <p className={`text-2xl font-semibold tracking-tight ${bad ? 'text-figma' : ''}`}>
              {design ? designSays(design) : (said[status.status] ?? status.status)}
              {!design && status.position ? ` (place ${status.position})` : ''}
            </p>
            {status.status === 'running' && status.step && <p className="mt-1.5 text-mist">{status.step}</p>}
            {status.reason && status.status !== 'done' && <p className="mt-1.5 text-mist">{status.reason}</p>}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {status.prUrl && (
              <a href={status.prUrl} className={button} target="_blank" rel="noreferrer">
                Open the pull request
              </a>
            )}
            {!finished && cancelAction && status.status !== 'cancel_requested' && (
              <form action={cancelAction}>
                <button className={quietButton}>Cancel</button>
              </form>
            )}
            {finished && runAgainAction && (
              <form action={runAgainAction}>
                <button className={quietButton}>Run again</button>
              </form>
            )}
          </div>
        </div>

        <ol className="mt-8 grid grid-cols-6 gap-1.5 sm:gap-2" aria-label="Stages">
          {STAGES.map((name, i) => {
            const past = status.status === 'done' || (started && i < stage);
            const now = started && status.status !== 'done' && i === stage;
            return (
              <li key={name} aria-current={now && !finished ? 'step' : undefined} className="min-w-0">
                <span
                  className={`block h-1.5 rounded-full transition-colors duration-700 ${
                    past
                      ? 'bg-built'
                      : now && bad
                        ? 'bg-figma'
                        : now && !finished
                          ? 'animate-[shimmer_1.8s_linear_infinite] bg-[linear-gradient(90deg,var(--color-spark),#e6b3b8,var(--color-spark))] bg-[length:200%_100%]'
                          : 'bg-line-strong'
                  }`}
                />
                <span
                  className={`mt-2.5 hidden items-center gap-1.5 text-xs font-semibold sm:flex ${
                    now ? (bad ? 'text-figma' : 'text-fog') : past ? 'text-built' : 'text-haze'
                  }`}
                >
                  {past && <Check className="h-3.5 w-3.5 shrink-0" />}
                  {now && bad && <Close className="h-3.5 w-3.5 shrink-0" />}
                  {name}
                </span>
              </li>
            );
          })}
        </ol>

        {steps.length > 0 && (
          <ol className="mt-7 space-y-2 border-t border-line pt-6 text-sm">
            {steps.map((s, i) => {
              const current = live && i === steps.length - 1;
              const warn = /^(FAILED|STOPPED|CANCELLED|WARNING)/.test(s.line);
              return (
                <li
                  key={s.seq}
                  className={`flex items-baseline gap-3 ${warn ? 'text-figma' : current ? '' : 'text-mist'}`}
                >
                  <span className="shrink-0 font-mono text-xs text-haze">{time(s.at)}</span>
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      current ? 'animate-pulse bg-spark' : warn ? 'bg-figma' : 'bg-[#dcb1b8]'
                    }`}
                  />
                  <span className={`min-w-0 break-words ${current ? 'font-semibold' : ''}`}>{s.line}</span>
                </li>
              );
            })}
          </ol>
        )}
        {design && !design.fileOpen && <OpenPlugin otherFile={design.otherFile} />}
        {design?.fileOpen && (
          <div
            role="status"
            className={design.paused ? 'note note-warn mt-6 p-5!' : 'mt-5 text-sm text-mist'}
          >
            {design.paused ? (
              <>
                <p className="text-base font-semibold">Bring Figma to the front for about a minute</p>
                <p className="mt-1">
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
          <p className="mt-5 text-sm text-mist">
            It starts when a worker is free. This page updates by itself.
          </p>
        )}
      </section>

      <section className="panel mb-6 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowLogs((v) => !v)}
          className="flex w-full items-center justify-between px-6 py-4 text-left font-semibold sm:px-8"
          aria-expanded={showLogs}
        >
          <span>
            Logs <span className="text-sm font-normal text-haze">({lines.length} lines)</span>
          </span>
          <span className="text-sm text-mist">{showLogs ? 'Hide' : 'Show'}</span>
        </button>
        {showLogs && (
          <pre
            ref={logBox}
            className="max-h-[32rem] overflow-auto bg-[#26121a] px-6 py-5 font-mono text-xs leading-6 text-[#e9d5d8]"
          >
            {lines.map((l) => (
              <div
                key={l.seq}
                data-seq={l.seq}
                className={`whitespace-pre-wrap break-all ${l.seq === problemSeq ? 'rounded bg-[#8f2a20]' : ''} ${
                  l.kind === 'step' ? 'font-semibold text-white' : ''
                }`}
              >
                <span className="text-[#b08a92] select-none">{time(l.at)} </span>
                {l.kind === 'step' ? '▶ ' : '  '}
                {l.line}
              </div>
            ))}
            {lines.length === 0 && <span className="text-[#b08a92]">No lines yet.</span>}
          </pre>
        )}
      </section>
    </>
  );
}

/** The plugin is not open in the design's file. The job goes on by itself once it is. */
function OpenPlugin({ otherFile }: { otherFile: string | null }) {
  return (
    <div role="status" className="note note-warn mt-6 p-5!">
      <p className="text-base font-semibold">Open the plugin in this design&rsquo;s file</p>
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
      <p className="mt-2">This page goes on by itself.</p>
      <Shot name="run" alt="Figma menu, Plugins, Development, UI Machine" />
    </div>
  );
}
