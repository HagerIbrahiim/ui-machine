import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

/** One colour the app names, keyed by its value so a Figma colour can be looked up. */
export interface AppColor {
  /** "#RRGGBB", plus " NN%" when not fully opaque. */
  hex: string;
  /** Kotlin name, or "R.color.<name>" for an XML resource. */
  name: string;
  /** Path from the repo root, with forward slashes. */
  file: string;
}

export const SKIP_DIRS = new Set(['build', '.gradle', '.git', '.idea', 'node_modules', 'design', 'test', 'androidTest']);
const KOTLIN = /\bval\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::\s*Color\s*)?=\s*Color\(\s*0x([0-9A-Fa-f]{8})\s*\)/g;
const XML = /<color\s+name="([^"]+)"\s*>\s*#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\s*<\/color>/g;

function hexOf(argb: string): string {
  const a = argb.length === 8 ? parseInt(argb.slice(0, 2), 16) : 255;
  const rgb = `#${argb.slice(-6).toUpperCase()}`;
  return a === 255 ? rgb : `${rgb} ${Math.round((a / 255) * 100)}%`;
}

async function* sourceFiles(dir: string): AsyncGenerator<string> {
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) yield* sourceFiles(join(dir, e.name));
    } else if (e.name.endsWith('.kt') || (e.name.endsWith('.xml') && dir.split(sep).some((p) => p.startsWith('values')))) {
      yield join(dir, e.name);
    }
  }
}

/** Every colour the app names in Kotlin (`val X = Color(0x…)`) or XML (`<color name>`), sorted by value. */
export async function appColors(repoDir: string): Promise<AppColor[]> {
  const out: AppColor[] = [];
  for await (const path of sourceFiles(repoDir)) {
    const text = await readFile(path, 'utf8');
    const file = relative(repoDir, path).split(sep).join('/');
    const [re, prefix] = path.endsWith('.kt') ? [KOTLIN, ''] : [XML, 'R.color.'];
    for (const m of text.matchAll(re)) out.push({ hex: hexOf(m[2]!), name: `${prefix}${m[1]}`, file });
  }
  return out.sort((a, b) => a.hex.localeCompare(b.hex) || a.name.localeCompare(b.name));
}

/** A short Markdown table for Claude: the value first, so a Figma colour is easy to find. */
export function appColorsMarkdown(colors: AppColor[]): string {
  if (colors.length === 0) return '# App colours\n\nThe app names no colours in Kotlin or XML.\n';
  return [
    '# App colours, by value',
    '',
    'Found by UI Machine in the repo. Use the name when a Figma colour has exactly this value.',
    '',
    '| Value | Name | File |',
    '|---|---|---|',
    ...colors.map((c) => `| ${c.hex} | ${c.name} | ${c.file} |`),
    '',
  ].join('\n');
}
