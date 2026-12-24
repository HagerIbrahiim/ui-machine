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

const GAP = /(?:\bpadding\(|\bspacedBy\(|\bPaddingValues\(|\b(?:start|end|top|bottom|horizontal|vertical|all)\s*=)\s*(\d+(?:\.\d+)?)\.dp\b/g;
const ICON = /\bsize\(\s*(\d+(?:\.\d+)?)\.dp\s*\)/g;
const CORNER = /\bRoundedCornerShape\(\s*(\d+(?:\.\d+)?)\.dp\s*\)/g;

/** One finding per rule and file. Only lines that were not in the file before are looked at. */
export function codeFindings(
  before: ReadonlyMap<string, string>,
  after: readonly SourceFile[],
  rules: { avoid?: readonly Avoid[]; sizes?: readonly AppSize[]; shapes?: readonly AppSize[] } = {},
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
      '`Mode.Tight` without `Trim.Both` does not make a line as short as in Figma: use `LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.Both, LineHeightStyle.Mode.Tight)`.',
      lines.filter((l) => {
        const at = /\bLineHeightStyle\(/.exec(l.code);
        const args = at && argumentsAt(stripComments(text), l.n, at.index + at[0].length);
        return !!args && /\bTight\b/.test(args) && !/\bBoth\b/.test(args);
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

    // Only where the kind of name is certain: 44 as a button's height is not "profileFilterModeHeight".
    const kinds = [
      { what: 'gaps and paddings', at: GAP, names: rules.sizes?.filter((n) => /^(inner)?(padding|spac|gap|margin)|guide/i.test(n.name)) },
      { what: 'icon sizes', at: ICON, names: rules.sizes?.filter((n) => /^icon/i.test(n.name)) },
      { what: 'corners', at: CORNER, names: rules.shapes },
    ];
    for (const { what, at, names } of kinds) {
      // The most used name comes first in the list.
      const named = new Map([...(names ?? [])].reverse().map((n) => [n.value, n.name]));
      const hits = lines.flatMap((l) => [...l.code.matchAll(at)].map((m) => ({ ...l, v: Number(m[1]) }))).filter((h) => named.has(h.v));
      const examples = [...new Set(hits.map((h) => h.v))].slice(0, 4).map((v) => `${v} = ${named.get(v)}`);
      report(`${what} written as numbers although the app has names for them (${examples.join(', ')}).`, hits);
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
