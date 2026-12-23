import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { writeAny } from '@design-twin/dtwin/src/write-out.ts';
import { StopError, type DesignSource, type ExportedFrame } from '@uim/core';
import { locateFrame } from './locate.ts';

interface Sent {
  file: { key: string; name: string };
  /** What Design Twin's plugin code answers to `exportNode`, one per frame. */
  frames: Array<{ nodeId: string }>;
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
      writeAny(out, { ...frame, sourceFile: sent.file.name, sourceFileKey: sent.file.key });
    }
    return Promise.all(req.nodeIds.map((id) => locateFrame(req.repoDir, id)));
  }
}
