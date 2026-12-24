import { expect, it, vi } from 'vitest';
import { retryLostConnection } from '../src/pack.js';

const lost = new Error('Unable to establish connection to Figma after 10 seconds.');
const sleep = async () => undefined;

it('reads the frame again when Figma lost its connection', async () => {
  const read = vi.fn().mockRejectedValueOnce(lost).mockRejectedValueOnce(lost).mockResolvedValue('frame');
  expect(await retryLostConnection(read, sleep)).toBe('frame');
});

it('gives up after a few tries, and at once on any other error', async () => {
  const offline = vi.fn().mockRejectedValue(lost);
  await expect(retryLostConnection(offline, sleep)).rejects.toThrow(lost);
  expect(offline).toHaveBeenCalledTimes(4);
  const missing = vi.fn().mockRejectedValue(new Error('Node 1:2 is not in the open file'));
  await expect(retryLostConnection(missing, sleep)).rejects.toThrow('not in the open file');
  expect(missing).toHaveBeenCalledTimes(1);
});
