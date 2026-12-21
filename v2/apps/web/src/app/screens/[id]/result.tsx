import type { JobResult } from '@uim/core';
import { Card } from '@/lib/ui';

/**
 * What came out, once the job ended: for each state the Figma design and the built screen in one picture
 * (the same picture as in the pull request), whether they match, and the decisions Claude made on its own.
 */
export function Result({ jobId, result }: { jobId: string; result: JobResult }) {
  const states = result.states ?? [];
  const decisions = result.decisions?.trim();
  if (states.length === 0 && !decisions) return null;
  return (
    <Card title="Result: Figma and the built screen">
      {states.length > 0 && (
        <div className="grid gap-6 sm:grid-cols-2">
          {states.map((s, i) => (
            <figure key={s.nodeId}>
              <figcaption className="mb-2 flex items-baseline justify-between gap-2 text-sm">
                <span className="font-semibold">{s.state}</span>
                {s.verdict === 'pass' ? (
                  <span className="text-green-700">✅ Matches Figma</span>
                ) : (
                  <span className="text-amber-700">⚠️ Differences left</span>
                )}
              </figcaption>
              {s.sideBySidePng ? (
                <a
                  href={`/screens/${jobId}/picture/${i}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Open full size"
                >
                  <img
                    src={`/screens/${jobId}/picture/${i}`}
                    alt={`${s.state}: the Figma design on top, the built screen below`}
                    loading="lazy"
                    className="w-full rounded-md border border-slate-200"
                  />
                </a>
              ) : (
                <p className="rounded-md border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                  No picture: this state was not drawn.
                </p>
              )}
              {s.verdict !== 'pass' && s.headline && (
                <p className="mt-2 text-xs text-slate-600">{s.headline}</p>
              )}
            </figure>
          ))}
        </div>
      )}
      {states.length > 0 && (
        <p className="mt-3 text-xs text-slate-500">
          Top of each picture: Figma. Below it: the app. Click to open it full size.
        </p>
      )}
      {decisions && (
        <details className="mt-5" open>
          <summary className="cursor-pointer text-sm font-semibold">What Claude decided on its own</summary>
          <div className="mt-2 max-h-96 overflow-auto rounded-md bg-slate-50 p-3 text-sm leading-6 whitespace-pre-wrap text-slate-800">
            {decisions}
          </div>
        </details>
      )}
    </Card>
  );
}
