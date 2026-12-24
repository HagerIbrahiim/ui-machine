import type { StateMeasure } from '@uim/core';

export interface Section {
  title: string;
  body: string;
  /** How many top points it lists. */
  points: number;
}

const HEADING = /^#{1,6}\s+(.+?)\s*#*$/;
/** Claude often writes a title as a bold line of its own, sometimes with a path in brackets after it. */
const BOLD_LINE = /^\*\*([^*]+?):?\*\*:?\s*(\(.*\))?$/;

/** Claude's closing message (Markdown) as an opening and titled parts, so that a long one can be scanned. */
export function sectionsOf(markdown: string): { intro: string; sections: Section[] } {
  const intro: string[] = [];
  const parts: Array<{ title: string; lines: string[] }> = [];
  let fenced = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const bold = fenced ? null : BOLD_LINE.exec(line.trimEnd());
    const title = fenced ? undefined : (HEADING.exec(line)?.[1]?.replace(/\*\*/g, '') ?? bold?.[1]);
    if (title) parts.push({ title: title.trim(), lines: bold?.[2] ? [bold[2], ''] : [] });
    else (parts.at(-1)?.lines ?? intro).push(line);
  }
  return {
    intro: intro.join('\n').trim(),
    sections: parts
      .map((p) => ({
        title: p.title,
        body: p.lines.join('\n').trim(),
        points: p.lines.filter((l) => /^([-*+]|\d+[.)])\s/.test(l)).length,
      }))
      .filter((s) => s.body),
  };
}

export interface CheckView {
  /** Differences that were really measured, the big ones first. */
  differences: Array<{ layer: string; what: string; figma: string; app: string; big: boolean }>;
  /** Layers measured, out of all in the design. Null when the job did not say. */
  measured: { some: number; all: number } | null;
}

/** The comparison of one state in plain values. The machine's own headline is for logs, not for people. */
export function checkOf(s: StateMeasure): CheckView {
  const differences = s.deltas
    .filter((d) => d.severity !== 'low' && !String(d.actual).startsWith('not measured'))
    .map((d) => ({
      layer: d.name ?? d.nodeId,
      what: d.field.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(),
      figma: plain(d.expected),
      app: plain(d.actual),
      big: d.severity === 'high',
    }))
    .sort((a, b) => Number(b.big) - Number(a.big));
  // Jobs from before `layers` existed say it only in the headline.
  const said = /nodes measured (\d+)\/(\d+)/.exec(s.headline);
  const measured = s.layers
    ? { some: s.layers - (s.notMeasured?.length ?? 0), all: s.layers }
    : said
      ? { some: Number(said[1]), all: Number(said[2]) }
      : null;
  return { differences, measured };
}

function plain(v: unknown): string {
  if (v === null || v === undefined) return 'none';
  if (typeof v === 'number') return String(Math.round(v * 10) / 10);
  return typeof v === 'string' ? v : JSON.stringify(v);
}
