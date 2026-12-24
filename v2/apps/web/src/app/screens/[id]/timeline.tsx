'use client';

import { useEffect, useState } from 'react';
import { lasted } from '@/lib/duration';
import type { Line } from './progress';

const time = (at: string) =>
  new Date(at).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour12: false });

/** Shorter than this says nothing about where the time went. */
const WORTH_SAYING_MS = 5000;

/** The steps as small dots on one thin line. The one running now is a little bigger and counts its time. */
export function Timeline({ steps, live }: { steps: Line[]; live: boolean }) {
  return (
    <ol className="mt-8 border-t border-line pt-7 text-sm" aria-label="Steps">
      {steps.map((s, i) => {
        const next = steps[i + 1];
        const current = live && !next;
        const warn = /^(FAILED|STOPPED|CANCELLED|WARNING)/.test(s.line);
        const took = next ? Date.parse(next.at) - Date.parse(s.at) : 0;
        return (
          <li
            key={s.seq}
            aria-current={current ? 'step' : undefined}
            className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-x-3 leading-6 sm:grid-cols-[4rem_1.25rem_minmax(0,1fr)_auto]"
          >
            <span className="hidden font-mono text-xs leading-6 text-haze sm:block">{time(s.at)}</span>
            {/* Every dot has its middle 0.75rem down, on the first line of its text. */}
            <span aria-hidden className="relative">
              {next && (
                <span className="absolute top-3 -bottom-3 left-1/2 w-px -translate-x-1/2 bg-spark/25" />
              )}
              <span className="absolute top-3 left-1/2 flex -translate-1/2 items-center justify-center">
                {current && (
                  <span className="absolute h-5 w-5 animate-[halo_2.4s_ease-out_infinite] rounded-full bg-spark/20" />
                )}
                <span
                  className={`relative rounded-full ${
                    current
                      ? 'h-3 w-3 bg-spark ring-4 ring-[#f3dfe1]'
                      : warn
                        ? 'h-2 w-2 bg-figma'
                        : 'h-2 w-2 bg-[#dcb1b8]'
                  }`}
                />
              </span>
            </span>
            {current ? (
              <span className="min-w-0">
                <span className="block text-base leading-6 font-semibold break-words">{s.line}</span>
                <span className="block text-xs leading-5 text-haze">
                  Working on it <Elapsed since={s.at} />
                </span>
              </span>
            ) : (
              // A long line is cut here: the logs below have it whole.
              <span
                className={`mb-3 line-clamp-2 min-w-0 break-words ${warn ? 'text-figma' : 'text-mist'}`}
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
