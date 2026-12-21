import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** The machine's own files (design data, measuring files) as they were before Claude. Paths use "/". */
export type ScratchSnapshot = Map<string, Buffer>;

/** The folders among `scratchPaths` ("/design/" → "design"). Single files are not measuring files. */
function scratchDirs(scratchPaths: readonly string[]): string[] {
  return scratchPaths.filter((p) => p.endsWith('/')).map((p) => p.replace(/^\/+|\/+$/g, ''));
}

async function listFiles(root: string, dir: string): Promise<string[]> {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  const out: string[] = [];
  for (const e of await readdir(abs, { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) out.push(...(await listFiles(root, rel)));
    else out.push(rel);
  }
  return out;
}

/** Reads every file in the scratch folders. Kept in the worker's memory, where Claude cannot reach it. */
export async function snapshotScratch(repoDir: string, scratchPaths: readonly string[]): Promise<ScratchSnapshot> {
  const snap: ScratchSnapshot = new Map();
  for (const dir of scratchDirs(scratchPaths))
    for (const f of await listFiles(repoDir, dir)) snap.set(f, await readFile(join(repoDir, f)));
  return snap;
}

export interface RestoreResult {
  /** Files Claude changed, added or deleted, now as they were. */
  putBack: string[];
  /** Set when an editable file was changed in a way that is not allowed. */
  refused: string | null;
}

/**
 * Puts the scratch folders back as they were before Claude, except the files Claude is told to edit.
 * Those are kept, after `check` says the edit is allowed.
 */
export async function restoreScratch(
  repoDir: string,
  scratchPaths: readonly string[],
  snap: ScratchSnapshot,
  editable: readonly string[] = [],
  check?: (path: string, before: string, after: string) => string | null,
): Promise<RestoreResult> {
  const putBack: string[] = [];
  const now = new Set<string>();
  for (const dir of scratchDirs(scratchPaths)) for (const f of await listFiles(repoDir, dir)) now.add(f);

  for (const f of editable) {
    const before = snap.get(f);
    if (!now.has(f) || !before || !check) continue;
    const after = await readFile(join(repoDir, f));
    if (after.equals(before)) continue;
    const why = check(f, before.toString('utf8'), after.toString('utf8'));
    if (why) return { putBack, refused: `Claude changed the measuring file ${f} in a way that is not allowed: ${why}.` };
  }

  for (const f of [...now].sort()) {
    if (editable.includes(f) || snap.has(f)) continue;
    await rm(join(repoDir, f), { force: true });
    putBack.push(f);
  }
  for (const [f, before] of [...snap].sort(([a], [b]) => a.localeCompare(b))) {
    if (editable.includes(f)) continue;
    const abs = join(repoDir, f);
    if (now.has(f) && (await readFile(abs)).equals(before)) continue;
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, before);
    putBack.push(f);
  }
  return { putBack: putBack.sort(), refused: null };
}

