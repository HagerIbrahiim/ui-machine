'use client';

import { useEffect, useState } from 'react';
import { Check, Close } from '@/components/icons';
import { lasted } from '@/lib/duration';
import type { Line } from './progress';

const time = (at: string) =>
  new Date(at).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour12: false });

/** The piece of line that leads to the step running now. */
const MOVING =
  'animate-[flow_1.4s_linear_infinite] bg-[linear-gradient(var(--color-spark),#e6b3b8,var(--color-spark))] bg-[length:100%_200%]';

const ENDED_BADLY = /^(FAILED|STOPPED|CANCELLED)/;

/** Shorter than this says nothing about where the time went. */
const WORTH_SAYING_MS = 5000;

/** The steps on one line, from the first to the one running now, which is bigger and counts its time. */
export function Timeline({ steps, live, done }: { steps: Line[]; live: boolean; done: boolean }) {
  return (
    <ol className="mt-8 border-t border-line pt-7 text-sm" aria-label="Steps">
      {steps.map((s, i) => {
        const next = steps[i + 1];
        const current = live && !next;
        const bad = ENDED_BADLY.test(s.line);
        // The job ended in this step, so it was not finished.
        const broke = !!next && ENDED_BADLY.test(next.line);
        const warn = bad || s.line.startsWith('WARNING');
        const took = next ? Date.parse(next.at) - Date.parse(s.at) : 0;
        // The middle of the row's dot: the line runs through it.
        const middle = current ? 'h-6' : 'h-3';
        return (
          <li
            key={s.seq}
            aria-current={current ? 'step' : undefined}
            className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] gap-x-3 sm:grid-cols-[4.5rem_2.5rem_minmax(0,1fr)_auto]"
          >
            <span
              className={`hidden font-mono text-xs text-haze sm:block ${current ? 'leading-[3rem]' : 'leading-6'}`}
            >
              {time(s.at)}
            </span>
            <span aria-hidden className="relative flex flex-col items-center">
              <span
                className={`w-0.5 shrink-0 ${middle} ${i === 0 ? '' : current ? MOVING : 'bg-spark/35'}`}
              />
              <span
                className={`w-0.5 grow ${!next ? '' : live && i === steps.length - 2 ? MOVING : 'bg-spark/35'}`}
              />
              <span
                className={`absolute flex items-center justify-center rounded-full ${
                  current
                    ? 'top-1.5 h-9 w-9 bg-spark'
                    : warn
                      ? 'top-0.5 h-5 w-5 bg-figma text-white'
                      : 'top-0.5 h-5 w-5 bg-[#f3dfe1] text-spark ring-1 ring-spark/30'
                }`}
              >
                {current ? (
                  <>
                    <span className="absolute inset-0 animate-[halo_2s_ease-out_infinite] rounded-full bg-spark/40" />
                    <span className="h-3 w-3 animate-pulse rounded-full bg-white" />
                  </>
                ) : bad || broke ? (
                  <Close className="h-3 w-3" />
                ) : warn ? (
                  <span className="text-xs leading-none font-bold">!</span>
                ) : next || done ? (
                  <Check className="h-3 w-3" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-spark" />
                )}
              </span>
            </span>
            {current ? (
              <span className="min-w-0 py-1">
                <span className="block text-lg leading-6 font-semibold tracking-tight break-words">
                  {s.line}
                </span>
                <span className="mt-0.5 block text-mist">
                  Working on it <Elapsed since={s.at} />
                </span>
              </span>
            ) : (
              // A long line is cut here: the logs below have it whole.
              <span
                className={`mb-4 line-clamp-2 min-w-0 leading-6 break-words ${warn ? 'font-semibold text-figma' : 'text-mist'}`}
                title={s.line}
              >
                {s.line}
              </span>
            )}
            <span className="text-xs leading-6 text-haze tabular-nums">
              {took >= WORTH_SAYING_MS && lasted(took)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Counts in the browser only: the server's clock would not match the first paint. */
function Elapsed({ since }: { since: string }) {
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setMs(Math.max(0, Date.now() - Date.parse(since)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [since]);
  return ms === null ? null : <span className="tabular-nums">· {lasted(ms)}</span>;
}
