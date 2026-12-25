/**
 * Rules with a clear yes or no, checked in the code Claude wrote. A rule in the instructions can be forgotten;
 * a line in the result of every `render` cannot. What is a matter of judgement stays in rules/compose.md.
 */
import { colorHex } from './app-colors.ts';
import { evenSize, isForeign, themeFiles, type AppNames } from './app-names.ts';
import { stripComments, type SourceFile } from './sources.ts';

/** From `avoid:` in `.ui-machine/config.yaml`: text a team does not want in new code, and what it uses instead. */
export interface Avoid {
  text: string;
  use: string;
}

export const MAX_FILE_LINES = 400;

/** Lines, shadows and drawings: their numbers are not the sizes a theme keeps. */
const NOT_A_SIZE = /border|stroke|divider|thickness|shadow|blur|elevation/i;
const DP = /(?<![\w.])(\d+(?:\.\d+)?)\.dp\b/g;
const SP = /(?<![\w.])\d+(?:\.\d+)?\.sp\b/;
/** Compose's own colours. `Transparent` and `Unspecified` are not colours but the lack of one. */
const COMPOSE_COLOR = /(?<![\w.])Color\.(?:White|Black|Gray|DarkGray|LightGray|Red|Green|Blue|Yellow|Cyan|Magenta)\b/;
/** A see-through version made on the spot is a new colour without a name. */
const SEE_THROUGH = /\.copy\(\s*(?:alpha\s*=\s*)?\d*\.\d+[fF]?\s*\)/;
const NEW_COLOR = /\bval\s+(?:\w+\.)?(\w+)\s*(?::\s*Color\s*)?(?:get\(\)\s*)?=\s*Color\(\s*0x([0-9A-Fa-f]{8})\s*\)/;
/** The samples show the screen; what they set is not part of it. */
const SAMPLE_FILE = /(?:Sample|Preview)s?\.kt$/;

const GAP = /(?:\bpadding\(|\bspacedBy\(|\bPaddingValues\(|\b(?:start|end|top|bottom|horizontal|vertical|all)\s*=)\s*(\d+(?:\.\d+)?)\.dp\b/g;
const ICON = /\bsize\(\s*(\d+(?:\.\d+)?)\.dp\s*\)/g;
const CORNER = /\bRoundedCornerShape\(\s*(\d+(?:\.\d+)?)\.dp\s*\)/g;

/** One finding per rule and file. Only lines that were not in the file before are looked at. */
export function codeFindings(
  before: ReadonlyMap<string, string>,
  after: readonly SourceFile[],
  rules: { avoid?: readonly Avoid[] } & Partial<AppNames> = {},
): string[] {
  const out: string[] = [];
  const lists = themeFiles(rules);
  const themeFile = new Set(Object.values(lists).flat());
  for (const { file, text } of after) {
    const old = before.get(file);
    if (!file.endsWith('.kt') || old === text) continue;
    const known = new Set(old?.split('\n').map((l) => l.trim()));
    const raw = text.split('\n');
    const added = stripComments(text)
      .split('\n')
      .map((code, i) => ({ n: i + 1, code }))
      .filter(({ n, code }) => code.trim() && !known.has(raw[n - 1]!.trim()));
    const lines = added.filter((l) => !/^\s*(import|package)\s/.test(l.code));
    const report = (what: string, hits: typeof lines) => {
      if (hits.length === 0) return;
      const at = [...new Set(hits.map((h) => h.n))];
      out.push(`${file}:${at.slice(0, 5).join(', ')}${at.length > 5 ? ` and ${at.length - 5} more lines` : ''} - ${what}`);
    };

    if (raw.length > MAX_FILE_LINES && raw.length > (old?.split('\n').length ?? 0))
      out.push(`${file} - ${raw.length} lines in one file: split it by the screen's sections.`);
    // Rule 1: every value has a name in the app's theme.
    report(
      `a colour written in the code: use the app's name for it, or add one${where(lists.colors)}.`,
      lines.filter(
        (l) =>
          COMPOSE_COLOR.test(l.code) ||
          (SEE_THROUGH.test(l.code) && !themeFile.has(file)) ||
          (/\bColor\(\s*0x/.test(l.code) && !(NEW_COLOR.test(l.code) && (themeFile.has(file) || lists.colors.length === 0))),
      ),
    );
    for (const l of lines) {
      const [, name, argb] = NEW_COLOR.exec(l.code) ?? [];
      // Another module can be out of reach of this one, so only names in the same module are surely a second name.
      const same = argb && rules.colors?.find((c) => c.hex === colorHex(argb) && c.name !== name && moduleOf(c.file) === moduleOf(file));
      if (same) report(`a second name for a colour the app has: \`${same.name}\` (${same.file}).`, [l]);
    }
    if (!themeFile.has(file)) {
      const foreign = new Map([...(rules.sizes ?? []), ...(rules.shapes ?? [])].filter((s) => isForeign(s, file)).map((s) => [s.name, s]));
      const used = (code: string) => (code.match(/\bR\.dimen\.\w+|\w+/g) ?? []).filter((w) => foreign.has(w));
      const hits = lines.filter((l) => used(l.code).length > 0);
      const examples = [...new Set(hits.flatMap((l) => used(l.code)))].slice(0, 4).map((n) => `${n} is for ${foreign.get(n)!.feature}`);
      report(
        `a size of another feature, which changes when that feature does (${examples.join(', ')}): use a general name, or add one for this screen${where(lists.sizes)}.`,
        hits,
      );
    }
    const named = new Set<number>();
    // Only where the kind of name is certain: 44 as a button's height is not "profileFilterModeHeight".
    const mine = rules.sizes?.filter((n) => !isForeign(n, file));
    const kinds = [
      { what: 'gaps and paddings', at: GAP, names: mine?.filter((n) => /^(inner)?(padding|spac|gap|margin)|guide/i.test(n.name)) },
      { what: 'icon sizes', at: ICON, names: mine?.filter((n) => /^icon/i.test(n.name)) },
      { what: 'corners', at: CORNER, names: rules.shapes?.filter((n) => !isForeign(n, file)) },
    ];
    for (const { what, at, names } of kinds) {
      // The most used name comes first in the list.
      const byValue = new Map([...(names ?? [])].reverse().map((n) => [n.value, n.name]));
      const hits = lines.flatMap((l) => [...l.code.matchAll(at)].map((m) => ({ ...l, v: Number(m[1]) }))).filter((h) => byValue.has(h.v));
      const examples = [...new Set(hits.map((h) => h.v))].slice(0, 4).map((v) => `${v} = ${byValue.get(v)}`);
      for (const h of hits) named.add(h.n);
      report(`${what} written as numbers although the app has names for them (${examples.join(', ')}).`, hits);
    }
    if (!themeFile.has(file) && !SAMPLE_FILE.test(file)) {
      if (lists.sizes.length > 0)
        report(
          `a size written in the code: use the app's name for it, or add one${where(lists.sizes)}.`,
          lines.filter((l) => !named.has(l.n) && !NOT_A_SIZE.test(l.code) && dps(l.code).some((v) => v > 1)),
        );
      if (lists.textStyles.length > 0)
        report(
          `a text size written in the code: use a text style of the app, or add one${where(lists.textStyles)}.`,
          lines.filter((l) => SP.test(l.code)),
        );
    }
    report(
      'an odd size: sizes are even numbers, also when Figma has an odd one (3 → 4, 5 → 6).',
      lines.filter((l) => !NOT_A_SIZE.test(l.code) && dps(l.code).some((v) => v > 1 && evenSize(v) !== v)),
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
      report(`the team does not use \`${a.text}\` here: ${a.use}.`, added.filter((l) => l.code.includes(a.text)));
  }
  return out;
}

const dps = (code: string): number[] => [...code.matchAll(DP)].map((m) => Number(m[1]));
const moduleOf = (file: string): string => file.split('/src/')[0]!;
const where = (files: readonly string[]): string => (files.length > 0 ? ` to ${files.slice(0, 3).join(' or ')}` : '');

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
