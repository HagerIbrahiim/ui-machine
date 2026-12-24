import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pack } from '../../figma-plugin/src/pack.js';
import { SentDesignSource } from '../src/index.ts';
import { unpackFrame } from '../src/sent.ts';

const box = { x: 0, y: 0, w: 10, h: 10 };
const frame = (nodeId: string, name: string) => {
  const file = `${nodeId.replace(':', '_')}_ref.png`;
  return {
    screenName: name,
    page: 'Cards',
    pageId: '0:1',
    nodeId,
    screen: {
      screen: name,
      nodes: [{ id: nodeId, name, type: 'FRAME', box, reference: `assets/${file}` }],
      manifest: {},
    },
    variables: { collections: [], variables: [] },
    assets: [{ id: nodeId, name, format: 'PNG', file, kind: 'reference', base64: 'iVBORw0KGgo=' }],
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
    const frames = await new SentDesignSource([async () => sent]).exportFrames({ nodeIds: ['1:3'], repoDir });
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

  it('takes the frames of one screen from several designs', async () => {
    const other = gzipSync(
      JSON.stringify({ file: { key: 'KEY', name: 'Loyalty' }, frames: [frame('1:4', 'Error')] }),
    );
    const frames = await new SentDesignSource([async () => sent, async () => other]).exportFrames({
      nodeIds: ['1:4', '1:2'],
      repoDir,
    });
    expect(frames.map((f) => f.nodeId)).toEqual(['1:4', '1:2']);
  });

  it('sends each picture once, and the worker puts them all back', () => {
    const big = 'QUJD'.repeat(500);
    const svg = `<svg><image href="data:image/png;base64,${big}"/><image href="data:image/png;base64,iVBO"/><image href="data:image/png;base64,${big}"/></svg>`;
    const assets = [
      { file: 'a.png', kind: 'source', base64: big },
      { file: 'a.svg', text: svg },
      { file: 'b.svg', text: '<svg/>' },
    ];
    const frames = [
      { nodeId: '1:2', assets },
      { nodeId: '1:3', assets },
    ];
    const packed = pack({ file: { key: 'KEY', name: 'x' }, frames });
    expect(packed.pictures).toEqual([big]);
    expect(JSON.stringify(packed).split(big)).toHaveLength(2);
    expect(packed.frames.map((f) => unpackFrame(f, packed.pictures))).toEqual(frames);
    expect(() => unpackFrame(packed.frames[0]!, [])).toThrow(/Run again/);
  });

  it('stops with a clear reason when the design or a frame is gone', async () => {
    await expect(
      new SentDesignSource([async () => null]).exportFrames({ nodeIds: ['1:2'], repoDir }),
    ).rejects.toThrow(/Run again/);
    await expect(
      new SentDesignSource([async () => sent]).exportFrames({ nodeIds: ['9:9'], repoDir }),
    ).rejects.toThrow(/frame 9:9/);
  });
});
