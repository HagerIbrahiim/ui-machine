import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { StopError, type ExportedFrame } from '@uim/core';

/** Design Twin names files `<frame name>__<id with _>.json` and pictures `assets/<id with _>_ref.png`. */
export async function locateFrame(repoDir: string, nodeId: string): Promise<ExportedFrame> {
  const tail = nodeId.replace(':', '_');
  const pages = join(repoDir, 'design', 'export', 'pages');
  const found: string[] = [];
  const walk = async (dir: string) => {
    if (!existsSync(dir)) return;
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.name.endsWith(`__${tail}.json`)) found.push(p);
    }
  };
  await walk(pages);
  if (found.length !== 1)
    throw new StopError(`expected one design file for frame ${nodeId}, found ${found.length}.`);
  const ref = join(repoDir, 'design', 'export', 'assets', `${tail}_ref.png`);
  const rel = (p: string) => relative(repoDir, p).split('\\').join('/');
  return { nodeId, screenFile: rel(found[0]!), referencePng: existsSync(ref) ? rel(ref) : null };
}
