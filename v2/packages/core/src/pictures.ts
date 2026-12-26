import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import type { StateMeasure } from './types.ts';

/** A drawing's soft edges come out a little different when it is drawn another way. A moved or missing thing is far above this. */
const SOFT_EDGE = 80;
/** A colour that changed, however little, is seen on many pixels at once. */
const SEEN = 2;
const FEW = 0.005;

/** True when nobody could tell the two pictures apart. */
export async function samePicture(a: Buffer, b: Buffer): Promise<boolean> {
  if (a.equals(b)) return true;
  const [x, y] = await Promise.all([a, b].map((png) => sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
  if (x!.info.width !== y!.info.width || x!.info.height !== y!.info.height) return false;
  let changed = 0;
  for (let i = 0; i < x!.data.length; i += 4) {
    let most = 0;
    for (let c = i; c < i + 4; c++) most = Math.max(most, Math.abs(x!.data[c]! - y!.data[c]!));
    if (most > SOFT_EDGE) return false;
    if (most > SEEN) changed++;
  }
  return changed <= (x!.data.length / 4) * FEW;
}

/** The pictures of a render, kept while something else is drawn over them. Path in the job's output folder → content. */
export async function keepPictures(outDir: string, states: readonly StateMeasure[]): Promise<Map<string, Buffer>> {
  const paths = states.flatMap((s) => [s.renderPng, s.sideBySidePng]).filter((p): p is string => !!p);
  return new Map(await Promise.all(paths.map(async (p) => [p, await readFile(join(outDir, p))] as const)));
}

export async function putPicturesBack(outDir: string, kept: ReadonlyMap<string, Buffer>): Promise<void> {
  for (const [path, png] of kept) {
    await mkdir(dirname(join(outDir, path)), { recursive: true });
    await writeFile(join(outDir, path), png);
  }
}

/** The states whose drawing is not the kept one any more, or that have none to compare. */
export async function changedStates(outDir: string, kept: ReadonlyMap<string, Buffer>, states: readonly StateMeasure[]): Promise<string[]> {
  const out: string[] = [];
  for (const s of states) {
    const before = s.renderPng ? kept.get(s.renderPng) : undefined;
    if (!before || !(await samePicture(before, await readFile(join(outDir, s.renderPng!))))) out.push(s.state);
  }
  return out;
}
