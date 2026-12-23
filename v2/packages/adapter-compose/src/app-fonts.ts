import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { SKIP_DIRS } from './sources.ts';

/** True when the app ships fonts: any file in a `res/font` folder. */
export async function appHasFonts(dir: string, parent = ''): Promise<boolean> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  if (parent === 'res/font') return entries.some((e) => /\.(ttf|otf|ttc|xml)$/i.test(e.name));
  for (const e of entries) {
    if (!e.isDirectory() || SKIP_DIRS.has(e.name)) continue;
    if (await appHasFonts(join(dir, e.name), `${parent.split('/').pop()}/${e.name}`)) return true;
  }
  return false;
}
