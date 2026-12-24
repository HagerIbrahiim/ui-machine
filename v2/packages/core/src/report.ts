import type { RenderOutcome, StateMeasure } from './types.ts';

export interface ReportInput {
  screenName: string;
  figmaUrl: string;
  result: string;
  states: StateMeasure[];
  /** Turns a picture path (relative to the job's output folder) into a link for the PR. */
  pictureUrl: (path: string) => string;
  claudeMessage: string;
  minutes: number;
  costUsd: number | null;
  /** Machine checks the reader must see first, e.g. the screen was drawn without the app's theme. */
  warnings?: string[];
  /** What the code check still finds in the new code. */
  review?: string[];
  /** Why the screen is not finished. Empty when it is. */
  faults?: string[];
}

function overall(states: StateMeasure[]): string {
  if (states.length === 0) return 'not measured';
  const passed = states.filter((s) => s.verdict === 'pass').length;
  return `${passed} of ${states.length} states match Figma`;
}

/** The pull request description: pictures and the script's own measurements, not Claude's word. */
export function pullRequestBody(r: ReportInput): string {
  const lines: string[] = [
    ...(r.faults?.length
      ? [
          '> [!CAUTION]',
          '> **Not finished: do not merge.** The machine sent it back to be fixed, and this is still wrong:',
          ...r.faults.slice(0, 15).map((f) => `> - ${f}`),
          ...(r.faults.length > 15 ? [`> - and ${r.faults.length - 15} more`] : []),
          '',
        ]
      : []),
    ...(r.warnings ?? []).flatMap((w) => ['> [!WARNING]', `> ${w}`, '']),
    `**Result:** ${r.result} (${overall(r.states)})`,
    '',
    `- Figma: ${r.figmaUrl}`,
    `- Time: ${r.minutes} minutes${r.costUsd !== null ? ` · Claude usage: about $${r.costUsd.toFixed(2)} at API prices (an estimate; a subscription is not charged this)` : ''}`,
    '',
  ];
  for (const s of r.states) {
    lines.push(`## State: ${s.state} ${s.verdict === 'pass' ? '✅' : '⚠️'}`, '', s.headline, '');
    if (s.sideBySidePng) lines.push(`![${s.state}: Figma and app](${r.pictureUrl(s.sideBySidePng)})`, '');
    if (s.notMeasured?.length)
      lines.push(`Not measured, look at these in the picture: ${s.notMeasured.join(', ')}`, '');
    const shown = s.deltas.filter((d) => d.severity !== 'low');
    if (shown.length > 0) {
      lines.push(
        '<details><summary>Differences measured by the script</summary>',
        '',
        '| | Layer | Field | Figma | App |',
        '|---|---|---|---|---|',
      );
      for (const d of shown) {
        lines.push(
          `| ${d.severity} | ${d.name ?? d.nodeId} | ${d.field} | ${cell(d.expected)} | ${cell(d.actual)} |`,
        );
      }
      lines.push('', '</details>', '');
    }
  }
  if (r.review?.length)
    lines.push('## Code check', '', 'Found by a script in the new code:', '', ...r.review.map((f) => `- ${f}`), '');
  if (r.claudeMessage.trim()) lines.push('## Notes from Claude', '', r.claudeMessage.trim(), '');
  lines.push('---', '_Built by UI Machine._');
  return lines.join('\n');
}

function cell(v: unknown): string {
  return JSON.stringify(v ?? null).replace(/\|/g, '\\|');
}

/** Everything a good render has to say to Claude: the measurements, the code check, and how to fix. */
export function renderText(o: Extract<RenderOutcome, { ok: true }>, outDir: string): string {
  const part = (title: string, xs: string[] | undefined) =>
    xs?.length ? `\n\n${title}\n${xs.map((x) => `  - ${x}`).join('\n')}` : '';
  return renderSummary(o.states, outDir) + part('CODE CHECK (fix these too):', o.review) + part('HOW TO FIX:', o.tips);
}

/** One line per state, for Claude and for logs. */
export function renderSummary(states: StateMeasure[], outDir: string): string {
  return states
    .map((s) => {
      const head = `STATE ${s.state}: ${s.verdict.toUpperCase()} - ${s.headline}`;
      const pic = s.sideBySidePng ? `\n  picture: ${outDir}/${s.sideBySidePng}` : '';
      const deltas = s.deltas
        .map(
          (d) =>
            `\n  - [${d.severity}] ${d.nodeId} "${d.name ?? ''}" ${d.field}: figma ${JSON.stringify(d.expected)} | app ${JSON.stringify(d.actual)}`,
        )
        .join('');
      const blind = s.notMeasured?.length ? `\n  not measured, compare in the picture: ${s.notMeasured.join(', ')}` : '';
      return head + pic + deltas + blind;
    })
    .join('\n');
}
