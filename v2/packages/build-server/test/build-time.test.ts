import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import type { RenderOutcome } from '@uim/core';
import { buildServer } from '../src/index.ts';

let close = () => undefined as void;
afterEach(() => close());

it('counts the time spent building, not the time a build waits for another', async () => {
  const failed: RenderOutcome = { ok: false, kind: 'build-failed', log: 'x' };
  const slow = () => new Promise<RenderOutcome>((r) => setTimeout(() => r(failed), 200));
  const server = buildServer({ runner: { firstBuild: slow, render: slow }, token: 't', secrets: [] });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  close = () => void server.close();
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const health = async () => (await fetch(`${at}/health`)).json() as Promise<{ building: boolean; buildMs: number }>;
  const build = () => fetch(`${at}/render`, { method: 'POST', headers: { authorization: 'Bearer t' } }).then((r) => r.text());

  expect(await health()).toMatchObject({ ok: true, building: false, buildMs: 0 });
  const both = Promise.all([build(), build()]);
  await new Promise((r) => setTimeout(r, 100));
  expect((await health()).building).toBe(true);
  await both;
  const end = await health();
  expect(end.building).toBe(false);
  expect(end.buildMs).toBeGreaterThanOrEqual(380);
  // Counted while waiting as well, it would be 600.
  expect(end.buildMs).toBeLessThan(560);
});
