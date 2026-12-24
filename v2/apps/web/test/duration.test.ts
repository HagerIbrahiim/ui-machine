import { expect, it } from 'vitest';
import { lasted } from '../src/lib/duration.ts';

it('says a duration in its two biggest units', () => {
  expect([42_900, 60_000, 352_000, 3_600_000, 3_840_000].map(lasted)).toEqual([
    '42 s',
    '1 min',
    '5 min 52 s',
    '1 h',
    '1 h 4 min',
  ]);
});
