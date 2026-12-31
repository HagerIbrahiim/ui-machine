import { mkdir } from 'node:fs/promises';
import { request } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { x as untar } from 'tar';
import { StopError, type DesignSource, type ExportedFrame } from '@uim/core';
import { locateFrame } from './locate.ts';

/** Design source backed by Design Twin, running in a Figma box (images/figma) that is signed in and has the file open. */
export class DesignTwinSource implements DesignSource {
  constructor(private readonly baseUrl: string) {}

  async exportFrames(req: {
    figmaUrl: string;
    nodeIds: string[];
    repoDir: string;
  }): Promise<ExportedFrame[]> {
    const body = JSON.stringify({ figmaUrl: req.figmaUrl, nodeIds: req.nodeIds });
    const url = new URL('/export', this.baseUrl);
    // node:http, not fetch: an export can take many minutes, longer than fetch's default timeouts.
    const res = await new Promise<import('node:http').IncomingMessage>((resolve, reject) => {
      const r = request(url, { method: 'POST', headers: { 'content-type': 'application/json' } }, resolve);
      r.on('error', reject);
      r.end(body);
    });
    if (res.statusCode !== 200) {
      const chunks: Buffer[] = [];
      for await (const c of res) chunks.push(c as Buffer);
      throw new StopError(
        `the design could not be pulled from Figma: ${Buffer.concat(chunks).toString('utf8').slice(0, 400)}`,
      );
    }
    await mkdir(req.repoDir, { recursive: true });
    await pipeline(
      res as Readable,
      untar({ cwd: req.repoDir, strict: true, filter: (p) => p.startsWith('design/') && !p.includes('..') }),
    );
    return Promise.all(req.nodeIds.map((id) => locateFrame(req.repoDir, id)));
  }
}
