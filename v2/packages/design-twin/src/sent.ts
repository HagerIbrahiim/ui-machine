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
    if (base64 === undefined) throw new StopError('the design from Figma is not complete. Send it again.');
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
 * Design source for a design the person sent from the Figma plugin. It is written with Design Twin's own writer,
 * so the files are the same as when its command line reads the frame.
 */
export class SentDesignSource implements DesignSource {
  constructor(private readonly load: () => Promise<Buffer | null>) {}

  async exportFrames(req: { nodeIds: string[]; repoDir: string }): Promise<ExportedFrame[]> {
    const data = await this.load();
    if (!data) throw new StopError('the design sent from Figma is no longer kept. Send it from Figma again.');
    const sent = JSON.parse((await promisify(gunzip)(data)).toString('utf8')) as Sent;
    const out = join(req.repoDir, 'design', 'export');
    for (const id of req.nodeIds) {
      const frame = sent.frames.find((f) => f.nodeId === id);
      if (!frame) throw new StopError(`frame ${id} is not in the design sent from Figma.`);
      writeAny(out, {
        ...unpackFrame(frame, sent.pictures ?? []),
        sourceFile: sent.file.name,
        sourceFileKey: sent.file.key,
      });
    }
    return Promise.all(req.nodeIds.map((id) => locateFrame(req.repoDir, id)));
  }
}
