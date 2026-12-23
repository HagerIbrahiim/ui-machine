/**
 * Rules with a clear yes or no, checked in the code Claude wrote. A rule in the instructions can be forgotten;
 * a line in the result of every `render` cannot. What is a matter of judgement stays in rules/compose.md.
 */
import type { AppSize } from './app-names.ts';
import { stripComments, type SourceFile } from './sources.ts';

/** From `avoid:` in `.ui-machine/config.yaml`: text a team does not want in new code, and what it uses instead. */
export interface Avoid {
  text: string;
  use: string;
}

export const MAX_FILE_LINES = 400;

/** One finding per rule and file. Only lines that were not in the file before are looked at. */
export function codeFindings(
  before: ReadonlyMap<string, string>,
  after: readonly SourceFile[],
  rules: { avoid?: readonly Avoid[]; sizes?: readonly AppSize[] } = {},
): string[] {
  const out: string[] = [];
  for (const { file, text } of after) {
    const old = before.get(file);
    if (!file.endsWith('.kt') || old === text) continue;
    const known = new Set(old?.split('\n').map((l) => l.trim()));
    const raw = text.split('\n');
    const lines = stripComments(text)
      .split('\n')
      .map((code, i) => ({ n: i + 1, code }))
      .filter(({ n, code }) => code.trim() && !known.has(raw[n - 1]!.trim()) && !/^\s*(import|package)\s/.test(code));
    const report = (what: string, hits: typeof lines) => {
      if (hits.length === 0) return;
      const at = [...new Set(hits.map((h) => h.n))];
      out.push(`${file}:${at.slice(0, 5).join(', ')}${at.length > 5 ? ` and ${at.length - 5} more lines` : ''} - ${what}`);
    };

    if (raw.length > MAX_FILE_LINES && raw.length > (old?.split('\n').length ?? 0))
      out.push(`${file} - ${raw.length} lines in one file: split it by the screen's sections.`);
    report(
      'a colour value inside the code: use the app\'s name for it, or name it once with the feature\'s colours.',
      lines.filter((l) => /\bColor\(\s*0x/.test(l.code) && !/\bval\s+[\w.]+\s*(:\s*Color\s*)?(get\(\)\s*)?=\s*Color\(/.test(l.code)),
    );
    report(
      'a `TextStyle(…)` without the app\'s font: start from a style of the app\'s theme.',
      lines.filter((l) => {
        const at = /(?<![\w.])TextStyle\(/.exec(l.code);
        return at && !argumentsAt(stripComments(text), l.n, at.index + at[0].length).includes('fontFamily');
      }),
    );
    report(
      'the direction of the screen is forced: use `start`/`end`, so it works in every language.',
      lines.filter((l) => /LocalLayoutDirection\s+provides\s+LayoutDirection\./.test(l.code)),
    );
    report(
      'a full package name in the code: import it.',
      lines.filter((l) => /(?<![\w."])androidx\.[a-z][\w.]*\.[A-Z]/.test(l.code)),
    );
    for (const a of rules.avoid ?? [])
      report(`the team does not use \`${a.text}\` here: ${a.use}.`, lines.filter((l) => l.code.includes(a.text)));

    const named = new Map([...(rules.sizes ?? [])].reverse().map((s) => [s.value, s.name]));
    const numbers = lines.flatMap((l) =>
      /\bval\s/.test(l.code) ? [] : [...l.code.matchAll(/(?<![\w.])(\d+(?:\.\d+)?)\.dp\b/g)].map((m) => ({ ...l, v: Number(m[1]) })),
    );
    const namedSizes = numbers.filter((x) => named.has(x.v));
    if (namedSizes.length > 0) {
      const examples = [...new Set(namedSizes.map((x) => x.v))].slice(0, 4).map((v) => `${v} = ${named.get(v)}`);
      report(`sizes written as numbers although the app has names for them (for example ${examples.join(', ')}).`, namedSizes);
    }
  }
  return out;
}

/** The text between the brackets that open at a line and column. */
function argumentsAt(text: string, line: number, column: number): string {
  let i = text.split('\n').slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0) + column;
  const from = i;
  for (let depth = 1; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) break;
  }
  return text.slice(from, i);
}
