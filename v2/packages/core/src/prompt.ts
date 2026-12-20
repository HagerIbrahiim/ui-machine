import type { ProjectSettings } from './config.ts';
import type { ProjectInfo } from './types.ts';

export interface PromptInput {
  screenName: string;
  notes: string | undefined;
  project: ProjectInfo;
  settings: ProjectSettings;
  stackInstructions: string;
  forbidden: readonly string[];
}

/**
 * Claude's instructions. Stack-neutral: everything about the UI framework comes from the adapter,
 * everything about the team comes from the repo (CLAUDE.md, .claude/skills, .ui-machine/).
 */
export function buildPrompt(p: PromptInput): string {
  const states = p.project.frames
    .map(
      (f) =>
        `| ${f.state}${f.isDefault ? ' (default)' : ''} | ${f.nodeId} | ${f.screenFile} | ${f.referencePng ?? 'none'} |`,
    )
    .join('\n');

  return `You are one step of an automatic pipeline. Nobody can answer questions. Never ask.

# Task
Build the screen below from its Figma frames. UI only: sample data, no ViewModel, no API, no navigation.
- Screen name: ${p.screenName}
- Module: ${p.project.module}
- Note from the developer: ${p.notes?.trim() || 'none'}

Every frame is one **state** of the same screen. Build one screen that takes its state as a parameter,
plus one sample/preview per state.

| State | Figma node | Figma data | Figma picture |
|---|---|---|---|
${states}

Read design/export/SCHEMA.md first. Icons are in design/export/assets/.

# How
1. Read the repo's own rules: CLAUDE.md files and the skills in .claude/skills that fit.
2. Search the app for the feature this screen belongs to and for parts you can reuse (components, icons,
   colours, spacing). Reuse only what fits without changing how existing screens look. Put new code next
   to its feature, in the same style.
3. Write the screen, then run exactly \`render\`. It builds, draws every state, measures it, compares it
   with Figma, and prints the differences and the paths of side-by-side pictures. Look at the pictures.
4. Fix and run \`render\` again until no high or medium difference is left, or a difference is clearly not
   a code problem. At most 8 runs.

# Stack
${p.stackInstructions}

# Rules
- Values come from Figma, not from habit. Use Figma's exact colour: never a close one, never a see-through
  version of another colour.
- Use the app's names for colours, sizes and text styles when the value matches exactly. If a Figma value
  has no name in the app, use the value and list it under "Decisions to review".
- When Figma's text box is wider than its words, the empty part is real space: keep it when another element
  sits next to it.
- Copy Figma texts exactly, even with spelling mistakes, and report the mistakes.
- When a project rule and Figma disagree, **the rule wins**. List each case under "Decisions to review".
- Never fake a match: no invisible boxes, no tags on the wrong element, no edits to design/verify or
  design/export.
- Change only what this screen needs. Never change these paths: ${p.forbidden.join(', ')}.
  If the screen cannot be built without them, stop and say why.
- If two project rules contradict each other, stop and name both.
- No commits: the pipeline commits.
${p.settings.rules ? `\n# Project rules (.ui-machine/rules.md)\n${p.settings.rules.trim()}\n` : ''}${
    p.settings.designMap
      ? `\n# Figma value → app name (.ui-machine/design-map.md)\n${p.settings.designMap.trim()}\n`
      : ''
  }
# Final message (short, plain English, Markdown)
**What I built** (files), **Reused**, **Decisions to review** (every choice you made yourself: values
not in the app, close-but-not-identical components, rule-vs-Figma cases, the theme you used),
**Differences left and why**, **Design mistakes**, **What the developer must wire**.
If you stopped, start the message with \`STOPPED:\` and the reason.
`;
}
