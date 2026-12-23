import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { frameLink, plainName } from '../src/lib/frame-names.ts';
import { readFrame } from '../src/lib/new-screen.ts';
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
  it('is read with its picture', () => {
    const r = send();
    if (!r.ok) throw new Error(r.error);
    expect(r.design).toMatchObject({ fileKey: 'AbCdEfGhIjKl', fileName: 'Loyalty' });
    expect(r.design.frames).toEqual([{ nodeId: '1:2', name: 'Reward card', picture: Buffer.from('png') }]);
  });

  it('is read when its pictures are sent apart', () => {
    const packed = frame('1:2', {
      assets: [{ file: '1_2_ref.png', kind: 'reference', picture: 0 }],
    });
    const r = send({ frames: [packed], pictures: [Buffer.from('png').toString('base64')] });
    if (!r.ok) throw new Error(r.error);
    expect(r.design.frames[0]!.picture).toEqual(Buffer.from('png'));
    expect(send({ frames: [packed], pictures: [] }).ok).toBe(false);
  });

  it.each([
    ['not zipped', () => readSentDesign(Buffer.from('{}'))],
    ['no file key', () => send({ file: { key: null, name: 'x' } })],
    ['no frames', () => send({ frames: [] })],
    ['too many frames', () => send({ frames: Array.from({ length: 13 }, (_, i) => frame(`1:${i}`)) })],
    ['the same frame twice', () => send({ frames: [frame(), frame()] })],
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

  it('gives links the form reads, and names the form accepts', () => {
    expect(readFrame(frameLink('AbCdEfGhIjKl', '12:34'))).toMatchObject({
      nodeId: '12:34',
      fileKey: 'AbCdEfGhIjKl',
    });
    expect(plainName('2. Reward card / Gold!', 60)).toBe('Reward card Gold');
    expect(plainName('كارت', 60)).toBe('');
  });
});
