import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { writeAny } from '@design-twin/dtwin/src/write-out.ts';
import { StopError, type DesignSource, type ExportedFrame } from '@uim/core';
import { locateFrame } from './locate.ts';

interface Asset {
  text?: string;
  /** Number of its picture in `pictures`, in place of `base64`. */
  picture?: number;
}

interface Sent {
  file: { key: string; name: string };
  /** What Design Twin's plugin code answers to `exportNode`, one per frame. */
  frames: Array<{ nodeId: string; assets?: Asset[] }>;
  /** Every picture once, in base64. */
  pictures?: string[];
}

/** One frame's pictures, all together. A broken design must not fill the worker's memory or disk. */
const MAX_FRAME = 400e6;

/** Puts the pictures back where the plugin took them out (packages/figma-plugin/src/pack.js). */
export function unpackFrame<F extends { assets?: Asset[] }>(frame: F, pictures: string[]): F {
  let size = 0;
  const get = (n: number): string => {
    const base64 = pictures[n];
    if (base64 === undefined) throw new StopError('the design from Figma is not complete. Press Run again.');
    size += base64.length;
    if (size > MAX_FRAME) throw new StopError('the pictures of this frame are too big.');
    return base64;
  };
  const assets = frame.assets?.map(({ picture, ...a }) => ({
    ...a,
    ...(picture === undefined ? {} : { base64: get(picture) }),
    ...(a.text === undefined
      ? {}
      : { text: a.text.replace(/\{\{uim-picture:(\d+)\}\}/g, (_, n: string) => get(Number(n))) }),
  }));
  return { ...frame, assets };
}

/**
 * Design source for designs the requester's own Figma plugin read. It is written with Design Twin's own writer,
 * so the files are the same as when Design Twin itself reads the frame.
 */
export class SentDesignSource implements DesignSource {
  /** One loader per design, so only one is in memory at a time. */
  constructor(private readonly designs: Array<() => Promise<Buffer | null>>) {}

  async exportFrames(req: { nodeIds: string[]; repoDir: string }): Promise<ExportedFrame[]> {
    const out = join(req.repoDir, 'design', 'export');
    const missing = new Set(req.nodeIds);
    for (const load of this.designs) {
      const data = await load();
      if (!data) throw new StopError('the design is no longer kept. Press Run again.');
      const sent = JSON.parse((await promisify(gunzip)(data)).toString('utf8')) as Sent;
      for (const frame of sent.frames) {
        if (!missing.delete(frame.nodeId)) continue;
        writeAny(out, {
          ...unpackFrame(frame, sent.pictures ?? []),
          sourceFile: sent.file.name,
          sourceFileKey: sent.file.key,
        });
      }
    }
    if (missing.size) throw new StopError(`frame ${[...missing].join(', ')} was not read from Figma.`);
    return Promise.all(req.nodeIds.map((id) => locateFrame(req.repoDir, id)));
  }
}
