import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { SKIP_DIRS } from './app-colors.ts';

/**
 * The theme the app wraps its screens in, found the way a developer finds it: what the Activities pass to
 * `setContent { … }`. Nothing here knows any project; the names come from the repo.
 */
export interface AppTheme {
  /** As written in the Activity, e.g. "baseTheme.Base_Theme" or "ShopTheme". */
  call: string;
  /** The composable's own name, e.g. "Base_Theme". */
  name: string;
  /** Full class name of the theme object (or the composable's import), when the repo shows it. */
  type?: string;
  /** An Activity that uses it, from the repo root. */
  file: string;
}

/** The line that lets Claude say the theme cannot be used here (for example it lives in a module it cannot see). */
export const NO_THEME_MARK = 'ui-machine: no app theme:';

const SET_CONTENT = /\bsetContent\s*\{/g;
const THEME_CALL = /(?:\b([a-z_]\w*)\s*\.\s*)?\b(\w*Theme\w*)\s*[({]/;

async function* kotlinFiles(dir: string): AsyncGenerator<string> {
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) yield* kotlinFiles(join(dir, e.name));
    } else if (e.name.endsWith('.kt')) yield join(dir, e.name);
  }
}

const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const importOf = (text: string, simple: string) =>
  new RegExp(`^\\s*import\\s+([\\w.]+\\.${simple})\\s*$`, 'm').exec(text)?.[1];

export async function findAppTheme(repoDir: string): Promise<AppTheme | null> {
  const texts = new Map<string, string>();
  for await (const path of kotlinFiles(repoDir)) texts.set(path, await readFile(path, 'utf8'));

  const found = new Map<string, { receiver?: string; name: string; files: string[] }>();
  for (const [path, raw] of texts) {
    const text = stripComments(raw);
    for (const m of text.matchAll(SET_CONTENT)) {
      // The theme call sits at the top of the block, after a few local values at most.
      const call = THEME_CALL.exec(text.slice(m.index + m[0].length, m.index + m[0].length + 600));
      if (!call) continue;
      const key = call[1] ? `${call[1]}.${call[2]}` : call[2]!;
      const entry = found.get(key) ?? { receiver: call[1], name: call[2]!, files: [] };
      entry.files.push(path);
      found.set(key, entry);
    }
  }
  const best = [...found.entries()].sort((a, b) => b[1].files.length - a[1].files.length)[0];
  if (!best) return null;
  const [call, { receiver, name, files }] = best;

  // "baseTheme.Base_Theme": the type of baseTheme, from its declaration (often in a base Activity).
  let type: string | undefined;
  if (receiver) {
    const decl = new RegExp(`\\b(?:val|var)\\s+${receiver}\\s*:\\s*([\\w.]+)`);
    for (const [, text] of texts) {
      const t = decl.exec(text)?.[1];
      if (t) {
        type = t.includes('.') ? t : (importOf(text, t) ?? t);
        break;
      }
    }
  } else {
    type = importOf(texts.get(files[0]!)!, name);
  }
  return { call, name, ...(type ? { type } : {}), file: relative(repoDir, files[0]!).split(sep).join('/') };
}

/**
 * Null when ProjectTheme uses the app's theme (or says why it cannot). Otherwise the message the render step
 * returns to Claude instead of measuring. `signature` is the class's public API read from the compiled library.
 */
export function themeProblem(projectTheme: string, theme: AppTheme, signature: string | null): string | null {
  if (projectTheme.includes(NO_THEME_MARK)) return null;
  if (new RegExp(`\\b${theme.name}\\b`).test(stripComments(projectTheme))) return null;
  const simple = theme.type?.split('.').pop();
  return [
    `Not measured: design/render/ProjectTheme.kt does not use the app's theme, so fonts and sizes would be wrong.`,
    `The app's Activities wrap their screens in \`${theme.call}(…)\` (see ${theme.file}). Build ProjectTheme with`,
    `the same theme, set up as the app sets it up (open the DI module that provides it).`,
    ...(theme.type
      ? [
          `\`${simple}\` is \`${theme.type}\`. It may come from a compiled library: then its file is not on your disk,`,
          `but it is on the build's classpath and compiles. Import it exactly as the Activity does.`,
        ]
      : []),
    ...(signature ? ['', `Its public API, read from the library:`, '```', signature.trim(), '```'] : []),
    '',
    `Only if the module you build truly cannot see this theme, add the line`,
    `\`// ${NO_THEME_MARK} <why>\` to ProjectTheme.kt and say why under "Decisions to review".`,
  ].join('\n');
}
