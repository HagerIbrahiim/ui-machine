import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';

const source = await readFile(join(import.meta.dirname, '../src/export.js'), 'utf8');

/** The plugin's main side has no modules, so its code runs here as Figma runs it. */
function plugin(now: () => number) {
  const postMessage = vi.fn();
  const make = new Function('figma', 'Date', `${source}\nreturn { uimExport, uimTick, uimShort };`);
  return { postMessage, ...make({ ui: { postMessage } }, { now }) };
}

it('starts an export from a message, and starts it again when Figma leaves it waiting', async () => {
  let time = 0;
  const { postMessage, uimExport, uimTick } = plugin(() => time);
  const exportAsync = vi
    .fn()
    .mockReturnValueOnce(new Promise(() => undefined))
    .mockResolvedValue('<svg/>');
  const svg = uimExport({ exportAsync }, { format: 'SVG_STRING' });
  expect(postMessage).toHaveBeenCalledWith({ type: 'uim-tick' });
  expect(exportAsync).not.toHaveBeenCalled();
  uimTick();
  uimTick(); // too early to try again
  expect(exportAsync).toHaveBeenCalledTimes(1);
  time = 500;
  uimTick();
  expect(await svg).toBe('<svg/>');
  time = 60_000;
  uimTick(); // done: not started again
  expect(exportAsync).toHaveBeenCalledTimes(2);
});

it('gives the error of an export that fails', async () => {
  const { uimExport, uimTick } = plugin(() => 0);
  const failed = uimExport({ exportAsync: () => Promise.reject(new Error('No visible layers.')) }, {});
  uimTick();
  await expect(failed).rejects.toThrow('No visible layers.');
});

it('makes big pictures short to compare, and still tells them and the drawing around them apart', () => {
  const { uimShort } = plugin(() => 0);
  const picture = (end: string) => 'iVBORw0KGgo'.repeat(100_000) + end;
  const svg = (colour: string, end: string) =>
    uimShort({ text: `<svg fill="${colour}"><image href="data:image/png;base64,${picture(end)}"/></svg>` })
      .text;
  expect(svg('#fff', 'AAAA').length).toBeLessThan(5000);
  expect(svg('#fff', 'AAAA')).toBe(svg('#fff', 'AAAA'));
  expect(svg('#fff', 'AAAA')).not.toBe(svg('#fff', 'BBBB'));
  expect(svg('#fff', 'AAAA')).not.toBe(svg('#eee', 'AAAA'));
  expect(uimShort({ base64: picture('AAAA') }).base64).not.toBe(uimShort({ base64: picture('BBBB') }).base64);
  expect(uimShort({ text: '<svg/>' })).toEqual({ text: '<svg/>' });
});
