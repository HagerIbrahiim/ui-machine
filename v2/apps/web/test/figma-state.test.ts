import { expect, it } from 'vitest';
import { figmaState } from '../src/lib/figma-state.ts';

const box = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const ask = (get: typeof fetch) => figmaState('http://figma:7080', get);

it('says what the Figma box is doing', async () => {
  expect(await ask(box({ ready: true, needsLogin: false }))).toBe('ready');
  expect(await ask(box({ ready: false, needsLogin: true }))).toBe('login');
  expect(await ask(box({ ready: false, needsLogin: false }))).toBe('starting');
});

it('says "off" when the box fails or does not answer', async () => {
  expect(await ask(box({}, 500))).toBe('off');
  expect(await ask((() => Promise.reject(new Error('refused'))) as unknown as typeof fetch)).toBe('off');
});
