import type { SourceFile } from './sources.ts';

/** One colour the app names, keyed by its value so a Figma colour can be looked up. */
export interface AppColor {
  /** "#RRGGBB", plus " NN%" when not fully opaque. */
  hex: string;
  /** Kotlin name, or "R.color.<name>" for an XML resource. */
  name: string;
  /** Path from the repo root, with forward slashes. */
  file: string;
}

const KOTLIN = /\bval\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::\s*Color\s*)?=\s*Color\(\s*0x([0-9A-Fa-f]{8})\s*\)/g;
const XML = /<color\s+name="([^"]+)"\s*>\s*#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\s*<\/color>/g;

/** Kotlin's 0xAARRGGBB as this list writes it. */
export function colorHex(argb: string): string {
  const a = argb.length === 8 ? parseInt(argb.slice(0, 2), 16) : 255;
  const rgb = `#${argb.slice(-6).toUpperCase()}`;
  return a === 255 ? rgb : `${rgb} ${Math.round((a / 255) * 100)}%`;
}

/** A Figma colour ("#rrggbb" or "#rrggbbaa") written the same way. */
export function figmaHex(value: string): string {
  const h = value.replace('#', '');
  return colorHex(h.length === 8 ? h.slice(6) + h.slice(0, 6) : h);
}

/** Every colour the app names in Kotlin (`val X = Color(0x…)`) or XML (`<color name>`), sorted by value. */
export function appColors(sources: readonly SourceFile[]): AppColor[] {
  const out: AppColor[] = [];
  for (const { file, text } of sources) {
    const [re, prefix] = file.endsWith('.kt') ? [KOTLIN, ''] : [XML, 'R.color.'];
    for (const m of text.matchAll(re)) out.push({ hex: colorHex(m[2]!), name: `${prefix}${m[1]}`, file });
  }
  return out.sort((a, b) => a.hex.localeCompare(b.hex) || a.name.localeCompare(b.name));
}
