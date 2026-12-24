import { describe, expect, it } from 'vitest';
import type { StateMeasure } from '@uim/core';
import { checkOf, sectionsOf } from '../src/lib/summary.ts';

describe('sectionsOf', () => {
  it('splits at bold lines and headings, and keeps the opening', () => {
    const { intro, sections } = sectionsOf(
      'Built it.\n\n**What I built** (`common/ui/`)\n- one\n- two\n  - inner\n\n**Reused:**\nThe app parts:\n- **Palette** only\n\n## Differences **left**\nNone.',
    );
    expect(intro).toBe('Built it.');
    expect(sections.map((s) => [s.title, s.points])).toEqual([
      ['What I built', 2],
      ['Reused', 1],
      ['Differences left', 0],
    ]);
    expect(sections[0]!.body).toContain('(`common/ui/`)');
    expect(sections[1]!.body).toBe('The app parts:\n- **Palette** only');
  });

  it('leaves code alone, and text with no titles whole', () => {
    expect(sectionsOf('Run:\n```sh\n# not a title\n```')).toEqual({
      intro: 'Run:\n```sh\n# not a title\n```',
      sections: [],
    });
  });
});

describe('checkOf', () => {
  const state = (over: Partial<StateMeasure>): StateMeasure => ({
    state: 'Gold',
    nodeId: '1:2',
    verdict: 'fail',
    headline: '',
    deltas: [],
    renderPng: null,
    sideBySidePng: null,
    ...over,
  });

  it('lists what was measured, big differences first, and not what was never measured', () => {
    const { differences } = checkOf(
      state({
        deltas: [
          { severity: 'medium', nodeId: '1:3', name: 'Header', field: 'height', expected: 40, actual: 97.09 },
          {
            severity: 'medium',
            nodeId: '1:4',
            field: 'iconSize',
            expected: '20 x 20',
            actual: 'not measured (no testTag)',
          },
          { severity: 'low', nodeId: '1:5', field: 'x', expected: 1, actual: 2 },
          { severity: 'high', nodeId: '1:6', field: 'fontSize', expected: 14, actual: 16 },
        ],
      }),
    );
    expect(differences).toEqual([
      { layer: '1:6', what: 'font size', figma: '14', app: '16', big: true },
      { layer: 'Header', what: 'height', figma: '40', app: '97.1', big: false },
    ]);
  });

  it('says how many layers were measured, also for older jobs', () => {
    expect(checkOf(state({ layers: 30, notMeasured: ['a', 'b'] })).measured).toEqual({ some: 28, all: 30 });
    expect(checkOf(state({ headline: 'FAIL — nodes measured 3/30 · 8 values' })).measured).toEqual({
      some: 3,
      all: 30,
    });
    expect(checkOf(state({})).measured).toBeNull();
  });
});
