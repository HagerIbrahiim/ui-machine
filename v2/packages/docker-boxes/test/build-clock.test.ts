import { expect, it } from 'vitest';
import { BuildClock } from '../src/index.ts';

it('goes on counting a build when a busy box does not answer', () => {
  const clock = new BuildClock();
  expect(clock.read(null, 1000)).toBe(0);
  expect(clock.read({ building: true, buildMs: 500 }, 2000)).toBe(500);
  expect(clock.read(null, 5000)).toBe(3500);
  expect(clock.read({ building: false, buildMs: 3600 }, 6000)).toBe(3600);
  expect(clock.read(null, 9000)).toBe(3600);
});
