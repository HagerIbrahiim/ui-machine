import type { JobResult, StateMeasure } from '@uim/core';
import { Card } from '@/lib/ui';
import { Check } from '@/components/icons';
import { Prose } from '@/components/markdown';
import { checkOf, sectionsOf } from '@/lib/summary';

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
              {s.verdict !== 'pass' && <Comparison state={s} />}
            </figure>
          ))}
        </div>
      )}
      {states.length > 0 && (
        <p className="mt-3 text-xs text-haze">
          Top of each picture: Figma. Below it: the app. Click to open it full size.
        </p>
      )}
      {decisions && <Notes text={decisions} />}
    </Card>
  );
}

/** What is still different, in words, and how much of the design the machine could compare at all. */
function Comparison({ state }: { state: StateMeasure }) {
  const { differences, measured } = checkOf(state);
  const n = differences.length;
  return (
    <div className="mt-3 space-y-2 text-sm">
      {measured && measured.some < measured.all && (
        <p className="note note-warn">
          The machine could measure only {measured.some} of {measured.all} layers. Compare the rest in the
          picture.
        </p>
      )}
      {n > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold">
            {n} measured {n === 1 ? 'difference' : 'differences'}
          </summary>
          <div className="prose mt-2">
            <table>
              <thead>
                <tr>
                  <th>Layer</th>
                  <th>What</th>
                  <th>Figma</th>
                  <th>App</th>
                </tr>
              </thead>
              <tbody>
                {differences.map((d, i) => (
                  <tr key={i} className={d.big ? 'font-semibold text-figma' : undefined}>
                    <td>{d.layer}</td>
                    <td>{d.what}</td>
                    <td>{d.figma}</td>
                    <td>{d.app}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

/** Claude's closing message: the opening in full, then one line per part, opened on a click. */
function Notes({ text }: { text: string }) {
  const { intro, sections } = sectionsOf(text);
  return (
    <section className="mt-10">
      <h3 className="mb-3 text-lg font-bold tracking-tight">Notes from Claude</h3>
      {intro && <Prose>{intro}</Prose>}
      {sections.length > 0 && (
        <div className="mt-5 divide-y divide-line border-y border-line">
          {sections.map((s, i) => (
            <details key={i} className="group">
              <summary className="flex cursor-pointer list-none items-center gap-3 py-3.5 font-semibold transition-colors hover:text-spark [&::-webkit-details-marker]:hidden">
                <span
                  aria-hidden
                  className="text-spark transition-transform duration-300 group-open:rotate-90"
                >
                  ›
                </span>
                {s.title}
                {s.points > 0 && (
                  <span className="ml-auto text-sm font-normal text-haze">
                    {s.points} {s.points === 1 ? 'point' : 'points'}
                  </span>
                )}
              </summary>
              <div className="pb-6 pl-5">
                <Prose>{s.body}</Prose>
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
