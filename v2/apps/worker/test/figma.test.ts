import { describe, expect, it } from 'vitest';
import { figmaFor } from '../src/figma.ts';

describe('figmaFor', () => {
  const sql = null as never;

  it('uses the designs of the job', () => {
    expect(figmaFor(sql, { userId: 1, readIds: ['a'] })).not.toBeNull();
  });

  it('never opens the machine box for a person', () => {
    expect(() => figmaFor(sql, { userId: 1, readIds: [] })).toThrow('has no design');
    expect(figmaFor(sql, { userId: null, readIds: [] })).toBeNull();
  });
});
