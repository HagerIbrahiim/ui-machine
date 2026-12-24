import type { JobResult } from '@uim/core';
import { Card } from '@/lib/ui';
import { Check } from '@/components/icons';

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
                  <span className="inline-flex items-center gap-1.5 font-semibold text-built">
                    <Check className="h-4 w-4" /> Matches Figma
                  </span>
                ) : (
                  <span className="font-semibold text-figma">Differences left</span>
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
                    className="w-full rounded-xl border border-line-strong"
                  />
                </a>
              ) : (
                <p className="rounded-xl border border-dashed border-line-strong p-6 text-center text-sm text-haze">
                  No picture: this state was not drawn.
                </p>
              )}
              {s.verdict !== 'pass' && s.headline && (
                <p className="mt-2 text-xs text-mist">{s.headline}</p>
              )}
            </figure>
          ))}
        </div>
      )}
      {states.length > 0 && (
        <p className="mt-3 text-xs text-haze">
          Top of each picture: Figma. Below it: the app. Click to open it full size.
        </p>
      )}
      {decisions && (
        <details className="mt-5" open>
          <summary className="cursor-pointer text-sm font-semibold">What Claude decided on its own</summary>
          <div className="mt-2 max-h-96 overflow-auto rounded-xl bg-ink-950/50 p-3 text-sm leading-6 whitespace-pre-wrap text-fog">
            {decisions}
          </div>
        </details>
      )}
    </Card>
  );
}
