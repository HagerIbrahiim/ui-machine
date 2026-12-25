import { describe, expect, it } from 'vitest';
import { SentDesignSource } from '@uim/design-twin';
import { figmaFor } from '../src/figma.ts';

describe('figmaFor', () => {
  const sql = null as never;

  it('uses the designs of the job', () => {
    expect(figmaFor(sql, { readIds: ['a'] })).toBeInstanceOf(SentDesignSource);
  });

  it('stops a job without a design', () => {
    expect(() => figmaFor(sql, { readIds: [] })).toThrow('has no design');
  });
});
