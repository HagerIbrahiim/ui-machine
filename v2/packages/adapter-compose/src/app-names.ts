/**
 * What this screen's Figma values are called in the app. Read from the app's code for every job, so nobody
 * keeps a list by hand, and only for the values this screen has, so Claude reads a page and not a catalogue.
 */
import { appColors, figmaHex, type AppColor } from './app-colors.ts';
import { PHONE_CHROME, type ScreenNode } from './raw-to-measured.ts';
import { stripComments, type SourceFile } from './sources.ts';

export interface AppSize {
  value: number;
  name: string;
  file: string;
}
export interface AppTextStyle {
  name: string;
  size: number;
  weight: number | null;
  file: string;
}
/** How often each name is used. The names a team really uses come first; a list of 13 names for "16" helps nobody. */
const MAX_NAMES = 4;

export interface AppNames {
  colors: AppColor[];
  sizes: AppSize[];
  shapes: AppSize[];
  textStyles: AppTextStyle[];
}
export interface ScreenValues {
  colors: Set<string>;
  /** Gaps, paddings and icon sizes. */
  sizes: Set<number>;
  radii: Set<number>;
  /** "<size>/<weight>". */
  fonts: Set<string>;
}

/** A file that names many sizes is the app's list of sizes. One `val x = 4.dp` in a screen is not. */
const MIN_NAMES = 5;
const KT_SIZE = /(?<!private\s)\bval\s+(?:\w+\.)?(\w+)\s*(?::\s*Dp\s*)?(?:get\(\)\s*)?=\s*(\d+(?:\.\d+)?)\.dp\b(?!\s*[*+/-])/g;
const XML_SIZE = /<dimen\s+name="([^"]+)"\s*>\s*(\d+(?:\.\d+)?)dp\s*<\/dimen>/g;
const SHAPE =
  /\b(?:val\s+(?:\w+\.)?)?(\w+)\s*(?::\s*\w+\s*)?(?:get\(\)\s*)?=\s*(?:RoundedCornerShape|AbsoluteRoundedCornerShape)\(\s*(\d+(?:\.\d+)?)\.dp\s*\)/g;
const TEXT_STYLE = /\b(\w+)\s*(?::\s*TextStyle\s*)?=\s*TextStyle\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g;
const WEIGHTS: Record<string, number> = {
  Thin: 100,
  ExtraLight: 200,
  Light: 300,
  Normal: 400,
  Medium: 500,
  SemiBold: 600,
  Bold: 700,
  ExtraBold: 800,
  Black: 900,
};

export function appNames(sources: readonly SourceFile[]): AppNames {
  const sizes: AppSize[] = [];
  const shapes: AppSize[] = [];
  const textStyles: AppTextStyle[] = [];
  for (const { file, text } of sources) {
    const kotlin = file.endsWith('.kt');
    const found = [...text.matchAll(kotlin ? KT_SIZE : XML_SIZE)];
    if (!kotlin || found.length >= MIN_NAMES)
      sizes.push(...found.map((m) => ({ value: Number(m[2]), name: kotlin ? m[1]! : `R.dimen.${m[1]}`, file })));
    if (!kotlin) continue;
    const round = [...text.matchAll(SHAPE)].filter((m) => m[1] !== 'shape');
    if (new Set(round.map((m) => m[1])).size >= 3)
      shapes.push(...round.map((m) => ({ value: Number(m[2]), name: m[1]!, file })));
    if (/\bTypography\b/.test(text))
      for (const m of text.matchAll(TEXT_STYLE)) {
        const size = /\bfontSize\s*=\s*(\d+(?:\.\d+)?)\.sp/.exec(m[2]!)?.[1];
        const w = /\bfontWeight\s*=\s*FontWeight(?:\.W(\d+)|\.(\w+)|\((\d+)\))/.exec(m[2]!);
        const weight = w ? Number(w[1] ?? w[3] ?? WEIGHTS[w[2]!] ?? NaN) : NaN;
        if (size) textStyles.push({ name: m[1]!, size: Number(size), weight: Number.isNaN(weight) ? null : weight, file });
      }
  }
  const colors = appColors(sources);
  const uses = countUses(sources, [...colors, ...sizes, ...shapes].map((x) => x.name));
  const byUse = (a: { name: string }, b: { name: string }) => uses.get(b.name)! - uses.get(a.name)!;
  return { colors: colors.sort(byUse), sizes: sizes.sort(byUse), shapes: shapes.sort(byUse), textStyles };
}

function countUses(sources: readonly SourceFile[], names: string[]): Map<string, number> {
  const uses = new Map(names.map((n) => [n, 0]));
  for (const { file, text } of sources)
    if (file.endsWith('.kt'))
      for (const m of stripComments(text).matchAll(/\bR\.(?:color|dimen)\.\w+|\w+/g))
        if (uses.has(m[0])) uses.set(m[0], uses.get(m[0])! + 1);
  return uses;
}

type Values = ScreenNode & {
  layout?: { gap?: unknown; padding?: unknown };
  radius?: unknown;
  font?: { size?: unknown; weightValue?: unknown };
  runs?: Array<{ font?: { size?: unknown; weightValue?: unknown } }>;
};

export function screenValues(nodes: readonly ScreenNode[]): ScreenValues {
  const v: ScreenValues = { colors: new Set(), sizes: new Set(), radii: new Set(), fonts: new Set() };
  const add = (to: Set<number>, x: unknown) => {
    for (const n of Array.isArray(x) ? x : typeof x === 'object' && x ? Object.values(x) : [x])
      if (typeof n === 'number' && n > 0) to.add(Math.round(n * 100) / 100);
  };
  const colors = (x: unknown): void => {
    if (typeof x === 'string') {
      if (/^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(x)) v.colors.add(figmaHex(x));
    } else if (x && typeof x === 'object') for (const y of Object.values(x)) colors(y);
  };
  const walk = (n: Values): void => {
    if (n.hidden || PHONE_CHROME.test(n.name ?? '')) return;
    if (n.asset) {
      // An icon keeps its own colours in its file; only its size is written in code.
      add(v.sizes, n.box ? [n.box.w, n.box.h] : []);
      return;
    }
    const { children, ...own } = n;
    colors(own);
    add(v.sizes, n.layout?.gap);
    add(v.sizes, n.layout?.padding);
    add(v.radii, n.radius);
    for (const f of [n.font, ...(n.runs ?? []).map((r) => r.font)])
      if (typeof f?.size === 'number') v.fonts.add(`${f.size}/${typeof f.weightValue === 'number' ? f.weightValue : '?'}`);
    for (const c of children ?? []) walk(c);
  };
  for (const n of nodes) walk(n);
  return v;
}

export function appNamesMarkdown(names: AppNames, values: ScreenValues): string {
  const out = [
    "# This screen's Figma values, and their names in the app",
    '',
    'Found by UI Machine in the code. The most used name comes first; take the one whose meaning fits.',
    'Names from compiled libraries are not here.',
  ];
  const table = (title: string, rows: string[][]) => {
    if (rows.length > 0)
      out.push('', `## ${title}`, '', '| Figma | App |', '|---|---|', ...rows.map((r) => `| ${r.join(' | ')} |`));
  };
  const list = (xs: string[]) => [...new Set(xs)].slice(0, MAX_NAMES).map((x) => `\`${x}\``).join(', ');
  const sorted = (s: Set<number>) => [...s].sort((a, b) => a - b);

  table(
    'Colours',
    [...values.colors].sort().map((hex) => {
      const same = names.colors.filter((c) => c.hex === hex);
      if (same.length > 0) return [hex, same.slice(0, MAX_NAMES).map((c) => `\`${c.name}\` (${c.file})`).join(', ')];
      const near = closestColor(hex, names.colors);
      return [hex, `no name${near ? `; close, but not the same: \`${near.name}\` ${near.hex}` : ''}`];
    }),
  );
  const sizeRows = (vs: Set<number>, from: AppSize[]) =>
    sorted(vs).map((n) => [String(n), list(from.filter((s) => s.value === n).map((s) => s.name)) || 'no name']);
  table('Gaps, paddings and icon sizes (dp)', sizeRows(values.sizes, names.sizes));
  table('Corner radius (dp)', sizeRows(values.radii, names.shapes));
  table(
    'Text (size/weight)',
    [...values.fonts].sort((a, b) => parseFloat(a) - parseFloat(b)).map((f) => {
      const [size, weight] = f.split('/').map(Number) as [number, number];
      const same = names.textStyles.filter((t) => t.size === size);
      const exact = same.filter((t) => t.weight === weight);
      if (exact.length > 0) return [f, list(exact.map((t) => t.name))];
      const near = [...names.textStyles].sort((a, b) => Math.abs(a.size - size) - Math.abs(b.size - size))[0];
      const show = (t: AppTextStyle) => `${t.name} ${t.size}/${t.weight ?? '?'}`;
      if (same.length > 0) return [f, `same size, other weight: ${list(same.map(show))}`];
      return [f, near ? `no style; closest: \`${show(near)}\`` : 'no name'];
    }),
  );
  const files = [...new Set([...names.sizes, ...names.shapes, ...names.textStyles].map((x) => x.file))];
  if (files.length > 0) out.push('', 'Sizes, corners and text styles are defined in:', ...files.map((f) => `- ${f}`));
  return out.join('\n') + '\n';
}

function closestColor(hex: string, colors: AppColor[]): AppColor | null {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  if (hex.length > 7) return null;
  const want = rgb(hex);
  let best: { c: AppColor; d: number } | null = null;
  for (const c of colors) {
    if (c.hex.length > 7) continue;
    const d = Math.max(...rgb(c.hex).map((x, i) => Math.abs(x - want[i]!)));
    if (d <= 16 && (!best || d < best.d)) best = { c, d };
  }
  return best?.c ?? null;
}
