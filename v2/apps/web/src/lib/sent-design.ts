/**
 * Checks what the Figma plugin sent before it is kept. Pure, so it is unit tested. Every message is shown in the
 * plugin as is.
 */
import { gunzipSync } from 'node:zlib';
import type { NewDesign } from '@uim/store';

export const SENT_LIMITS = { zipped: 100e6, open: 400e6, frames: 12, name: 200 } as const;

export type ReadDesign = { ok: true; design: NewDesign } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const FILE_KEY = /^[A-Za-z0-9]{10,64}$/;
const NODE_ID = /^\d+:\d+$/;
/** Pictures and icons are written to a folder later: only plain file names, such as `Icon.svg`. */
const ASSET_FILE = /^(?!\.{1,2}$)[^/\\\0]{1,240}$/;

export function readSentDesign(zipped: Buffer): ReadDesign {
  const fail = (error: string): ReadDesign => ({ ok: false, error });
  let sent: unknown;
  try {
    sent = JSON.parse(gunzipSync(zipped, { maxOutputLength: SENT_LIMITS.open }).toString('utf8'));
  } catch {
    return fail('The design did not arrive whole, or it is too big. Try again, or send fewer frames.');
  }
  if (!isObject(sent) || !isObject(sent.file) || !Array.isArray(sent.frames))
    return fail('This is not a design from the UI Machine plugin.');
  // Each picture is sent once; a frame names it by its number (see pack.js in the plugin).
  const pictures: unknown[] = Array.isArray(sent.pictures) ? sent.pictures : [];
  if (!pictures.every((p) => typeof p === 'string'))
    return fail('This is not a design from the UI Machine plugin.');
  const { key, name } = sent.file;
  if (typeof key !== 'string' || !FILE_KEY.test(key))
    return fail('Figma does not say which file this is. Download the plugin again, then try again.');
  if (sent.frames.length === 0 || sent.frames.length > SENT_LIMITS.frames)
    return fail(`Send between 1 and ${SENT_LIMITS.frames} frames.`);

  const frames: NewDesign['frames'] = [];
  for (const f of sent.frames as unknown[]) {
    if (!isObject(f) || typeof f.nodeId !== 'string' || !NODE_ID.test(f.nodeId))
      return fail('Select whole frames, not layers inside a component.');
    const { nodeId, screenName, screen, assets } = f;
    if (typeof screenName !== 'string' || !isObject(screen) || !Array.isArray(screen.nodes))
      return fail(`Frame ${nodeId} is not complete. Send it again.`);
    const root: unknown = screen.nodes[0];
    if (!isObject(root) || root.id !== nodeId || !Array.isArray(assets))
      return fail(`Frame ${nodeId} is not complete. Send it again.`);
    if (frames.some((x) => x.nodeId === nodeId)) return fail(`Frame ${nodeId} was sent twice.`);
    let picture: Buffer | null = null;
    for (const a of assets as unknown[]) {
      if (!isObject(a) || typeof a.file !== 'string' || !ASSET_FILE.test(a.file))
        return fail(`Frame ${nodeId} has a picture with a wrong name.`);
      const base64 = typeof a.picture === 'number' ? pictures[a.picture] : a.base64;
      if (a.picture !== undefined && typeof base64 !== 'string')
        return fail(`Frame ${nodeId} is not complete. Send it again.`);
      if (a.kind === 'reference' && typeof base64 === 'string') picture = Buffer.from(base64, 'base64');
    }
    frames.push({ nodeId, name: screenName.slice(0, SENT_LIMITS.name), picture });
  }
  const fileName = typeof name === 'string' && name ? name.slice(0, SENT_LIMITS.name) : 'Figma file';
  return { ok: true, design: { fileKey: key, fileName, data: zipped, frames } };
}
