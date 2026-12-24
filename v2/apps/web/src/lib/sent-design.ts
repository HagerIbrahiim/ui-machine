/**
 * Checks what the Figma plugin sent before it is kept. Pure, so it is unit tested. Every message is shown to
 * the person as is.
 */
import { gunzipSync } from 'node:zlib';

export const SENT_LIMITS = { zipped: 100e6, open: 400e6, name: 200 } as const;

export type ReadDesign = { ok: true; fileKey: string; nodeId: string } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
export const FILE_KEY = /^[A-Za-z0-9]{10,64}$/;
const NODE_ID = /^\d+:\d+$/;
/** Pictures and icons are written to a folder later: only plain file names, such as `Icon.svg`. */
const ASSET_FILE = /^(?!\.{1,2}$)[^/\\\0]{1,240}$/;

export function readSentDesign(zipped: Buffer): ReadDesign {
  const fail = (error: string): ReadDesign => ({ ok: false, error });
  let sent: unknown;
  try {
    sent = JSON.parse(gunzipSync(zipped, { maxOutputLength: SENT_LIMITS.open }).toString('utf8'));
  } catch {
    return fail('The design did not arrive whole, or it is too big. Press Run again.');
  }
  if (!isObject(sent) || !isObject(sent.file) || !Array.isArray(sent.frames))
    return fail('This is not a design from the UI Machine plugin.');
  // Each picture is sent once; a frame names it by its number (see pack.js in the plugin).
  const pictures: unknown[] = Array.isArray(sent.pictures) ? sent.pictures : [];
  if (!pictures.every((p) => typeof p === 'string'))
    return fail('This is not a design from the UI Machine plugin.');
  const { key } = sent.file;
  if (typeof key !== 'string' || !FILE_KEY.test(key))
    return fail('Figma does not say which file this is. Download the plugin again, then press Run again.');
  const [f, ...more] = sent.frames as unknown[];
  if (!isObject(f) || more.length > 0 || typeof f.nodeId !== 'string' || !NODE_ID.test(f.nodeId))
    return fail('This is not one whole frame.');
  const { nodeId, screenName, screen, assets } = f;
  const root: unknown = isObject(screen) && Array.isArray(screen.nodes) ? screen.nodes[0] : null;
  if (typeof screenName !== 'string' || !isObject(root) || root.id !== nodeId || !Array.isArray(assets))
    return fail(`Frame ${nodeId} did not arrive whole. Press Run again.`);
  for (const a of assets as unknown[]) {
    if (!isObject(a) || typeof a.file !== 'string' || !ASSET_FILE.test(a.file))
      return fail(`Frame ${nodeId} has a picture with a wrong name.`);
    if (a.picture !== undefined && (typeof a.picture !== 'number' || pictures[a.picture] === undefined))
      return fail(`Frame ${nodeId} did not arrive whole. Press Run again.`);
  }
  return { ok: true, fileKey: key, nodeId };
}
