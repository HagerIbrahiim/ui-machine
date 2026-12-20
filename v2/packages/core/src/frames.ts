import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { StopError } from './errors.ts';
import type { StateFrame } from './types.ts';

/** Figma node ids look like "123:456"; links write them as "123-456". */
export function normalizeNodeId(id: string): string {
  return id.trim().replace(/%3A/gi, ':').replace('-', ':');
}

export function figmaFileKey(url: string): string | null {
  return /figma\.com\/(?:design|file)\/([A-Za-z0-9]+)/.exec(url)?.[1] ?? null;
}

/** States come from the user. The machine only checks them, it never guesses. */
export function validateFrames(frames: StateFrame[]): StateFrame[] {
  if (frames.length === 0) throw new StopError('no frame was chosen.');
  const out = frames.map((f) => ({ ...f, nodeId: normalizeNodeId(f.nodeId), state: f.state.trim() }));
  for (const f of out) {
    if (!/^\d+:\d+$/.test(f.nodeId)) throw new StopError(`"${f.nodeId}" is not a Figma frame id.`);
    if (!f.state) throw new StopError(`frame ${f.nodeId} has no state name.`);
  }
  const names = new Set(out.map((f) => f.state.toLowerCase()));
  if (names.size !== out.length) throw new StopError('two frames have the same state name.');
  const ids = new Set(out.map((f) => f.nodeId));
  if (ids.size !== out.length) throw new StopError('the same frame was chosen twice.');
  const defaults = out.filter((f) => f.isDefault).length;
  if (defaults !== 1) throw new StopError(`exactly one state must be the default (found ${defaults}).`);
  return out;
}

/** A name that is safe in code and in branch names, e.g. "Challenge Ended Card" → "ChallengeEndedCard". */
export function pascalCase(text: string): string {
  const words = text.match(/[A-Za-z0-9]+/g) ?? [];
  const joined = words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join('');
  if (!joined) return 'Screen';
  return /^[0-9]/.test(joined) ? `S${joined}` : joined;
}

export function slug(text: string): string {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? ['screen']).join('-').slice(0, 40);
}

/** Right-to-left languages, guessed from the design's own texts when the project does not say. */
export async function guessLocale(repoDir: string, screenFiles: string[]): Promise<string | null> {
  for (const f of screenFiles) {
    const text = await readFile(join(repoDir, f), 'utf8');
    if (/[\u0600-\u06FF]/.test(text)) return 'ar';
    if (/[\u0590-\u05FF]/.test(text)) return 'iw';
  }
  return null;
}
