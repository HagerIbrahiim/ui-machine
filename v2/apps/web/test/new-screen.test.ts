import { describe, expect, it } from 'vitest';
import { checkFigmaUrl, checkNewScreen, normaliseNodeId, readFrame } from '../src/lib/new-screen.ts';

const FIGMA = 'https://www.figma.com/design/oPROzE1hUlX2u9EtH7WYQI/Mobil-Care';

function form(over: Record<string, string | string[]> = {}): FormData {
  const all: Record<string, string | string[]> = {
    projectId: '5',
    base: 'release-18',
    frameNode: [`${FIGMA}?node-id=57339-18059&t=abc-0`, '57384-12259', `${FIGMA}?node-id=57384-12298&t=x`],
    frameState: ['Blue', 'Gold', 'Silver'],
    default: '0',
    screenName: 'Loyalty Main Card',
    module: 'common',
    notes: '',
    ...over,
  };
  const f = new FormData();
  for (const [k, v] of Object.entries(all)) for (const one of [v].flat()) f.append(k, one);
  return f;
}

const errorOf = (f: FormData) => {
  const r = checkNewScreen(f);
  return r.ok ? null : r.error;
};

describe('new screen form', () => {
  it('turns the test card into a job request', () => {
    const r = checkNewScreen(form());
    expect(r).toEqual({
      ok: true,
      value: {
        projectId: 5,
        base: 'release-18',
        figmaUrl: `${FIGMA}?node-id=57339-18059`,
        frames: [
          { nodeId: '57339:18059', state: 'Blue', isDefault: true },
          { nodeId: '57384:12259', state: 'Gold', isDefault: false },
          { nodeId: '57384:12298', state: 'Silver', isDefault: false },
        ],
        screenName: 'Loyalty Main Card',
        module: 'common',
        notes: undefined,
      },
    });
  });

  it('accepts only Figma design links', () => {
    expect(checkFigmaUrl(FIGMA)).toBe(FIGMA);
    expect(checkFigmaUrl('https://figma.com/file/oPROzE1hUlX2u9EtH7WYQI')).not.toBeNull();
    expect(checkFigmaUrl('http://www.figma.com/design/oPROzE1hUlX2u9EtH7WYQI')).toBeNull();
    expect(checkFigmaUrl('https://evil.com/design/oPROzE1hUlX2u9EtH7WYQI')).toBeNull();
    expect(checkFigmaUrl('https://www.figma.com.evil.com/design/oPROzE1hUlX2u9EtH7WYQI')).toBeNull();
    expect(checkFigmaUrl('not a link')).toBeNull();
  });

  it('reads frame ids in every form Figma shows them', () => {
    expect(normaliseNodeId(' 1:2 ')).toBe('1:2');
    expect(normaliseNodeId('1-2')).toBe('1:2');
    expect(normaliseNodeId(`${FIGMA}?node-id=3-4`)).toBe('3:4');
    expect(normaliseNodeId('1:2;3')).toBeNull();
    expect(normaliseNodeId(FIGMA)).toBeNull();
  });

  it('reads the design file from the frame links', () => {
    expect(readFrame(`${FIGMA}?node-id=1-2&t=x#y`)).toEqual({
      nodeId: '1:2',
      fileKey: 'oPROzE1hUlX2u9EtH7WYQI',
      link: `${FIGMA}?node-id=1-2`,
    });
    expect(readFrame(FIGMA)).toBeNull(); // the file itself, not a frame
    expect(errorOf(form({ frameNode: ['1:2', '1:3'], frameState: ['A', 'B'] }))).toMatch(
      /at least one frame's link/,
    );
    const other = 'https://www.figma.com/design/ZZZZZZZZZZZZZZZZZZZZZZ/Other';
    expect(
      errorOf(form({ frameNode: [`${FIGMA}?node-id=1-2`, `${other}?node-id=1-3`], frameState: ['A', 'B'] })),
    ).toMatch(/different Figma files/);
  });

  it('marks the only frame as default and skips empty rows', () => {
    const r = checkNewScreen(
      form({ frameNode: [`${FIGMA}?node-id=1-2`, ''], frameState: ['Main', ''], default: '1' }),
    );
    expect(r.ok && r.value.frames).toEqual([{ nodeId: '1:2', state: 'Main', isDefault: true }]);
    expect(r.ok && r.value.figmaUrl).toBe(`${FIGMA}?node-id=1-2`);
  });

  it('refuses what the job cannot use, with a clear reason', () => {
    expect(errorOf(form({ projectId: '' }))).toMatch(/project/);
    expect(errorOf(form({ base: '' }))).toMatch(/base branch/);
    expect(errorOf(form({ base: 'a..b' }))).toMatch(/not a valid branch/);
    expect(
      errorOf(form({ frameNode: ['https://example.com/design/x?node-id=1-2'], frameState: ['A'] })),
    ).toMatch(/Frame 1: paste the frame's link/);
    expect(errorOf(form({ frameNode: [], frameState: [] }))).toMatch(/at least one frame/);
    expect(errorOf(form({ frameNode: ['x'], frameState: ['A'] }))).toMatch(/Frame 1: paste the frame's link/);
    expect(errorOf(form({ frameNode: [`${FIGMA}?node-id=1-2`], frameState: [''] }))).toMatch(/name/);
    expect(errorOf(form({ frameNode: [`${FIGMA}?node-id=1-2`], frameState: ['9 lives'] }))).toMatch(
      /starts with a letter/,
    );
    expect(errorOf(form({ frameNode: [`${FIGMA}?node-id=1-2`, '1-2'], frameState: ['A', 'B'] }))).toMatch(
      /twice/,
    );
    expect(errorOf(form({ frameNode: [`${FIGMA}?node-id=1-2`, '1:3'], frameState: ['A', 'a'] }))).toMatch(
      /both named/,
    );
    expect(
      errorOf(form({ frameNode: [`${FIGMA}?node-id=1-2`, '1:3'], frameState: ['A', 'B'], default: '5' })),
    ).toMatch(/default/);
    expect(errorOf(form({ screenName: '' }))).toMatch(/name/);
    expect(errorOf(form({ screenName: 'Card<script>' }))).toMatch(/letters, digits and spaces/);
    expect(errorOf(form({ module: 'common; rm -rf' }))).toMatch(/Gradle module/);
    expect(errorOf(form({ module: ':feature:home' }))).toBeNull();
    expect(errorOf(form({ notes: 'x'.repeat(2001) }))).toMatch(/2000/);
  });
});
