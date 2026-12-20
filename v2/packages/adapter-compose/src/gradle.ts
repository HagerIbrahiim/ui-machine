import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

async function readFirst(dir: string, names: string[]): Promise<string | null> {
  for (const n of names) {
    const p = join(dir, n);
    if (existsSync(p)) return readFile(p, 'utf8');
  }
  return null;
}

const SETTINGS = ['settings.gradle.kts', 'settings.gradle'];
const BUILD = ['build.gradle.kts', 'build.gradle'];

/** Gradle module paths without the leading colon, e.g. ["app", "feature:home"], that exist on disk. */
export async function listGradleModules(repoDir: string): Promise<string[]> {
  const settings = await readFirst(repoDir, SETTINGS);
  if (!settings) return [];
  const code = settings.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const found = new Set<string>();
  for (const call of code.matchAll(/\binclude\s*\(?([^)\n]*)\)?/g)) {
    for (const m of call[1]!.matchAll(/["']:?([A-Za-z0-9_.\-:]+)["']/g)) found.add(m[1]!);
  }
  const modules: string[] = [];
  for (const m of found) {
    const dir = join(repoDir, ...m.split(':'));
    if (BUILD.some((b) => existsSync(join(dir, b)))) modules.push(m);
  }
  return modules.sort();
}

/** True when any module (or the version catalog) turns Compose on. */
export async function usesCompose(repoDir: string): Promise<boolean> {
  const files = [join(repoDir, 'gradle', 'libs.versions.toml')];
  for (const m of await listGradleModules(repoDir))
    for (const b of BUILD) files.push(join(repoDir, ...m.split(':'), b));
  for (const b of BUILD) files.push(join(repoDir, b));
  for (const f of files) {
    if (!existsSync(f)) continue;
    const text = await readFile(f, 'utf8');
    if (
      /\bcompose\s*(?:=\s*|\(\s*|\s+)true|kotlin\.plugin\.compose|compose-compiler|androidx\.compose/.test(
        text,
      )
    )
      return true;
  }
  return false;
}
