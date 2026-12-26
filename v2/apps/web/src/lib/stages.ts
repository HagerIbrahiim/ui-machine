/** A job's own step lines (see the runner in @uim/core), as the six stages people follow. */
export const STAGES = [
  'Get the project',
  'Read the design',
  'First build',
  'Write the screen',
  'Check it',
  'Pull request',
] as const;

const SIGNS: RegExp[] = [
  /^(started|cloning)/i,
  /design from figma/i,
  /^first build/i,
  /^claude is writing/i,
  /^(checking the result|cleaning up)/i,
  /^(pushing branch|pull request ready)/i,
];

/** The stage a step line belongs to, or null for a line that starts no stage (a warning, for example). */
export function stageOf(step: string | null): number | null {
  const i = SIGNS.findIndex((s) => s.test(step ?? ''));
  return i < 0 ? null : i;
}

/** How far a job got: the last stage any of its lines started. */
export function reached(steps: string[]): number {
  return Math.max(0, ...steps.map((s) => stageOf(s) ?? 0));
}
