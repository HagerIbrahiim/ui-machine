import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

export const SKIP_DIRS = new Set(['build', '.gradle', '.git', '.idea', 'node_modules', 'design', 'test', 'androidTest']);

export interface SourceFile {
  /** From the repo root, with forward slashes. */
  file: string;
  text: string;
}

/** The app's own Kotlin files and its XML values: no tests, build output or files of the machine. */
export async function readSources(repoDir: string): Promise<SourceFile[]> {
  const out: SourceFile[] = [];
  const walk = async (dir: string): Promise<void> => {
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const path = join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) await walk(path);
      } else if (e.isFile() && (e.name.endsWith('.kt') || (e.name.endsWith('.xml') && dir.split(sep).some((p) => p.startsWith('values'))))) {
        out.push({ file: relative(repoDir, path).split(sep).join('/'), text: await readFile(path, 'utf8') });
      }
    }
  };
  await walk(repoDir);
  return out;
}

/** Kotlin without its comments. Line breaks stay, so line numbers still fit. */
export function stripComments(kotlin: string): string {
  return kotlin
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
    .replace(/(^|[^:"])\/\/.*$/gm, '$1');
}
