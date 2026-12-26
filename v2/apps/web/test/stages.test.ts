import { describe, expect, it } from 'vitest';
import { STAGES, reached, stageOf } from '../src/lib/stages.ts';

describe('stages', () => {
  it('reads every step line the runner writes', () => {
    const lines = [
      'started',
      'cloning acme/app (develop)',
      'getting the design from Figma',
      'first build (the project must build before any change)',
      'Claude is writing the UI (at most 3 renders)',
      'checking the result again without Claude',
      'cleaning up what was only there for the check',
      'pushing branch ui-machine/card',
      'pull request ready: https://example.com/1',
    ];
    expect(lines.map(stageOf)).toEqual([0, 0, 1, 2, 3, 4, 4, 5, 5]);
    expect(STAGES).toHaveLength(6);
  });

  it('ignores lines that start no stage', () => {
    expect(stageOf('WARNING: the theme was not used')).toBeNull();
    expect(stageOf(null)).toBeNull();
    expect(reached(['started', 'getting the design from Figma', 'STOPPED: no'])).toBe(1);
    expect(reached([])).toBe(0);
  });
});
