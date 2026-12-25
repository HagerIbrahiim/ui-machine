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
  /** The feature the name was made for, when no other one uses it: "profile" for `profileFilterHeight`. */
  feature?: string;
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

/** The files where the app keeps each kind of value: a missing one is added there. */
export function themeFiles(names: Partial<AppNames>): Record<'colors' | 'sizes' | 'textStyles', string[]> {
  const files = (xs: ReadonlyArray<{ file: string }> = [], min = 1): string[] => {
    const count = new Map<string, number>();
    for (const { file } of xs) if (file.endsWith('.kt')) count.set(file, (count.get(file) ?? 0) + 1);
    return [...count].filter(([, n]) => n >= min).sort((a, b) => b[1] - a[1]).map(([f]) => f);
  };
  // One colour in a screen's file does not make that file a list of colours.
  return { colors: files(names.colors, 3), sizes: files([...(names.sizes ?? []), ...(names.shapes ?? [])]), textStyles: files(names.textStyles) };
}

/** A radius this big only means "round ends". */
const PILL = 500;

/** Sizes in the app are even: the nearest even number, up when it is in the middle. A line of 1 stays. */
export const evenSize = (v: number): number => (v <= 1 ? v : Math.max(2, Math.floor((v + 1) / 2) * 2));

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
  const uses = findUses(sources, [...colors, ...sizes, ...shapes].map((x) => x.name));
  const byUse = (a: { name: string }, b: { name: string }) => uses.get(b.name)!.count - uses.get(a.name)!.count;
  const paths = sources.map((s) => s.file);
  for (const s of [...sizes, ...shapes]) {
    const feature = featureOf(s.name, [...uses.get(s.name)!.files].filter((f) => f !== s.file), paths);
    if (feature) s.feature = feature;
  }
  return { colors: colors.sort(byUse), sizes: sizes.sort(byUse), shapes: shapes.sort(byUse), textStyles };
}

function findUses(sources: readonly SourceFile[], names: string[]): Map<string, { count: number; files: Set<string> }> {
  const uses = new Map(names.map((n) => [n, { count: 0, files: new Set<string>() }]));
  for (const { file, text } of sources)
    if (file.endsWith('.kt'))
      for (const m of stripComments(text).matchAll(/\bR\.(?:color|dimen)\.\w+|\w+/g)) {
        const use = uses.get(m[0]);
        if (use) {
          use.count++;
          use.files.add(file);
        }
      }
  return uses;
}

/** Words for parts of any screen. A folder called "buttons" does not make `buttonHeight` the name of a feature. */
const PLAIN_WORDS =
  /^(app|bar|border|bottom|box|button|card|common|component|content|core|corner|dashed|design|dialog|divider|dotted|elevation|field|header|height|icon|image|indicator|inner|item|label|large|line|list|loading|main|medium|nav|navigation|offset|outer|padding|page|placeholder|radius|row|screen|section|shadow|shape|sheet|shimmer|size|small|space|spacing|start|tab|text|theme|title|toolbar|tooltip|top|view|widget|width)s?$/i;

const wordsOf = (name: string): string[] => name.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z\d]+/);
/** In a folder or in the name of the file, one or many: "vehicle" fits `vehicles_list/Row.kt` and `VehicleItem.kt`. */
const inPath = (file: string, word: string): boolean =>
  wordsOf(file.replace(/\.kt$/, '')).some((w) => w === word || w === `${word}s` || `${w}s` === word);

/** The feature a name belongs to: a word of it that every file using it has in its path. */
function featureOf(name: string, usedIn: readonly string[], all: readonly string[]): string | undefined {
  const words = wordsOf(name).filter((w) => w.length > 3 && !PLAIN_WORDS.test(w));
  // Nobody uses it (any more): then the app having such a feature is all there is to know.
  return words.find((w) => (usedIn.length > 0 ? usedIn.every((f) => inPath(f, w)) : all.some((f) => inPath(f, w))));
}

/** True when a name was made for a feature this file is not part of. */
export const isForeign = (size: AppSize, file: string): boolean => !!size.feature && !inPath(file, size.feature);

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
      return [hex, `no name: add one${near ? `; close, but not the same: \`${near.name}\` ${near.hex}` : ''}`];
    }),
  );
  const sizeRows = (vs: Set<number>, from: AppSize[]) =>
    sorted(vs).map((figma) => {
      const n = evenSize(figma);
      const same = from.filter((s) => s.value === n);
      const general = list(same.filter((s) => !s.feature).map((s) => s.name));
      const special = [...new Map(same.filter((s) => s.feature).map((s) => [s.name, `\`${s.name}\` (only for ${s.feature})`])).values()];
      const found = [general || 'no general name: add one', ...special.slice(0, MAX_NAMES)].join(', ');
      return [String(figma), n === figma ? found : `${n} (sizes are even): ${found}`];
    });
  table('Gaps, paddings and icon sizes (dp)', sizeRows(values.sizes, names.sizes));
  const pill = [...values.radii].filter((r) => r >= PILL);
  table('Corner radius (dp)', [
    ...sizeRows(new Set([...values.radii].filter((r) => r < PILL)), names.shapes),
    ...pill.map((r) => [String(r), 'round ends: `CircleShape`']),
  ]);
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
  const files = themeFiles(names);
  const kinds = [['Colours', files.colors], ['Sizes and corners', files.sizes], ['Text styles', files.textStyles]] as const;
  if (kinds.some(([, f]) => f.length > 0))
    out.push(
      '',
      '## Where a missing name is added',
      '',
      'Of each kind, the file this module can see and that is closest to the feature.',
      ...kinds.filter(([, f]) => f.length > 0).map(([what, f]) => `- ${what}: ${f.join(', ')}`),
    );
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
