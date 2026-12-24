import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readSentDesign } from '../src/lib/sent-design.ts';

const frame = (nodeId = '1:2', over: object = {}) => ({
  nodeId,
  screenName: 'Reward card',
  screen: { nodes: [{ id: nodeId }] },
  assets: [
    { file: 'icon.svg', text: '<svg/>' },
    { file: '1_2_ref.png', kind: 'reference', base64: Buffer.from('png').toString('base64') },
  ],
  ...over,
});
const send = (over: object = {}) =>
  readSentDesign(
    gzipSync(JSON.stringify({ file: { key: 'AbCdEfGhIjKl', name: 'Loyalty' }, frames: [frame()], ...over })),
  );

describe('a design sent from the plugin', () => {
  it('is one frame of one file', () => {
    expect(send()).toEqual({ ok: true, fileKey: 'AbCdEfGhIjKl', nodeId: '1:2' });
  });

  it('is read when its pictures are sent apart', () => {
    const packed = frame('1:2', { assets: [{ file: '1_2_ref.png', kind: 'reference', picture: 0 }] });
    expect(send({ frames: [packed], pictures: ['cG5n'] }).ok).toBe(true);
    expect(send({ frames: [packed], pictures: [] }).ok).toBe(false);
  });

  it.each([
    ['not zipped', () => readSentDesign(Buffer.from('{}'))],
    ['no file key', () => send({ file: { key: null, name: 'x' } })],
    ['no frames', () => send({ frames: [] })],
    ['two frames', () => send({ frames: [frame(), frame('1:3')] })],
    ['a layer inside a component', () => send({ frames: [frame('I1:2;3:4')] })],
    ['another frame’s data', () => send({ frames: [frame('1:2', { screen: { nodes: [{ id: '9:9' }] } })] })],
    [
      'a picture outside its folder',
      () => send({ frames: [frame('1:2', { assets: [{ file: '../../x' }] })] }),
    ],
    ['a picture named ..', () => send({ frames: [frame('1:2', { assets: [{ file: '..' }] })] })],
  ])('is refused: %s', (_name, sent) => {
    expect(sent().ok).toBe(false);
  });
});
