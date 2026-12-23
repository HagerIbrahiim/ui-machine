import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SentDesignSource } from '../src/index.ts';

const box = { x: 0, y: 0, w: 10, h: 10 };
const frame = (nodeId: string, name: string) => {
  const reference = `assets/${nodeId.replace(':', '_')}_ref.png`;
  return {
    screenName: name,
    page: 'Cards',
    pageId: '0:1',
    nodeId,
    screen: { screen: name, nodes: [{ id: nodeId, name, type: 'FRAME', box, reference }], manifest: {} },
    variables: { collections: [], variables: [] },
    assets: [{ id: nodeId, name, format: 'PNG', file: reference, kind: 'reference', base64: 'iVBORw0KGgo=' }],
  };
};
const sent = gzipSync(
  JSON.stringify({
    file: { key: 'KEY', name: 'Loyalty' },
    frames: [frame('1:2', 'Gold'), frame('1:3', 'Empty')],
  }),
);

describe('SentDesignSource', () => {
  let repoDir = '';
  beforeEach(async () => {
    repoDir = await mkdtemp(join(tmpdir(), 'uim-sent-'));
  });
  afterEach(() => rm(repoDir, { recursive: true, force: true }));

  it('writes the chosen frames where a job looks for them', async () => {
    const frames = await new SentDesignSource(async () => sent).exportFrames({ nodeIds: ['1:3'], repoDir });
    expect(frames).toEqual([
      {
        nodeId: '1:3',
        screenFile: 'design/export/pages/Cards/Empty__1_3.json',
        referencePng: 'design/export/assets/1_3_ref.png',
      },
    ]);
    const screen = JSON.parse(await readFile(join(repoDir, frames[0]!.screenFile), 'utf8'));
    expect(screen).toMatchObject({ screen: 'Empty', sourceFile: 'Loyalty', sourceFileKey: 'KEY' });
  });

  it('stops with a clear reason when the design or a frame is gone', async () => {
    await expect(
      new SentDesignSource(async () => null).exportFrames({ nodeIds: ['1:2'], repoDir }),
    ).rejects.toThrow(/Send it from Figma again/);
    await expect(
      new SentDesignSource(async () => sent).exportFrames({ nodeIds: ['9:9'], repoDir }),
    ).rejects.toThrow(/frame 9:9/);
  });
});
