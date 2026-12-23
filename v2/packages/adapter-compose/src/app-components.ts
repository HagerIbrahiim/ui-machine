import { stripComments, type SourceFile } from './sources.ts';

export interface AppComponent {
  name: string;
  file: string;
  /** How many other files call it. */
  usedIn: number;
}

const COMPOSABLE =
  /@Composable\b(?:\s*@\w+(?:\([^)]*\))?)*\s*((?:(?:public|internal|private|inline)\s+)*)fun\s+(?:<[^>]+>\s*)?(?:\w+\.)?([A-Z]\w*)\s*\(/g;

/** Every composable the app can share, most used first. A list from the code cannot get old. */
export function appComponents(sources: readonly SourceFile[]): AppComponent[] {
  const kotlin = sources
    .filter((s) => s.file.endsWith('.kt') && s.text.includes('@Composable'))
    .map((s) => ({ file: s.file, text: stripComments(s.text) }));
  const found = new Map<string, AppComponent>();
  for (const { file, text } of kotlin)
    for (const m of text.matchAll(COMPOSABLE))
      if (!m[1]!.includes('private') && !/Preview|Sample$/.test(m[2]!) && !found.has(m[2]!))
        found.set(m[2]!, { name: m[2]!, file, usedIn: 0 });
  for (const { file, text } of kotlin)
    for (const name of new Set([...text.matchAll(/\b([A-Z]\w*)\s*[({]/g)].map((m) => m[1]!))) {
      const c = found.get(name);
      if (c && c.file !== file) c.usedIn++;
    }
  return [...found.values()].sort((a, b) => b.usedIn - a.usedIn || a.name.localeCompare(b.name));
}

export function appComponentsMarkdown(components: AppComponent[]): string {
  return [
    '# Composables the app already shares, most used first',
    '',
    'Found by UI Machine in the code. Too long to read whole: search it for each part of the screen (bar, tab, button…).',
    '',
    '| Name | Used in files | File |',
    '|---|---|---|',
    ...components.filter((c) => c.usedIn > 0).map((c) => `| ${c.name} | ${c.usedIn} | ${c.file} |`),
    '',
  ].join('\n');
}
