import { describe, expect, it } from 'vitest';
import { newJobId, parseRunArgs } from '../src/args.ts';
import { parseEnvFile } from '../src/local.ts';

describe('parseRunArgs', () => {
  const base = [
    'run',
    '--repo',
    '/repos/app.git',
    '--figma',
    'https://www.figma.com/design/K/x',
    '--name',
    'Card',
  ];

  it('reads states and the default', () => {
    const r = parseRunArgs(
      [...base, '--frame', '1:2=Won*', '--frame', '1:3=Lost', '--base', 'release-18'],
      'id1',
    );
    expect(r.frames).toEqual([
      { nodeId: '1:2', state: 'Won', isDefault: true },
      { nodeId: '1:3', state: 'Lost', isDefault: false },
    ]);
    expect(r.target).toEqual({ kind: 'new-branch', base: 'release-18' });
  });

  it('makes a single frame the default', () => {
    expect(parseRunArgs([...base, '--frame', '1:2=Default'], 'id').frames[0]!.isDefault).toBe(true);
  });

  it('targets an existing branch', () => {
    expect(parseRunArgs([...base, '--frame', '1:2=A', '--into', 'feature/x'], 'id').target).toEqual({
      kind: 'existing-branch',
      branch: 'feature/x',
    });
  });

  it('refuses unclear input', () => {
    expect(() => parseRunArgs(['run', '--figma', 'x'], 'id')).toThrow('--repo is required');
    expect(() => parseRunArgs([...base, '--frame', 'nope'], 'id')).toThrow('--frame must look like');
    expect(() => parseRunArgs([...base, '--base', 'a', '--into', 'b'], 'id')).toThrow('not both');
  });

  it('makes sortable job ids', () => {
    expect(newJobId(new Date('2026-12-20T14:05:09Z'))).toMatch(/^20261220-140509-[a-z0-9]{1,6}$/);
  });
});

describe('parseEnvFile', () => {
  it('reads NAME=value lines and keeps = inside values', () => {
    expect(parseEnvFile('# c\nAUTH_TOKEN=a=b\r\n\nUSER=me\n')).toEqual({ AUTH_TOKEN: 'a=b', USER: 'me' });
  });

  it('refuses bad lines without echoing them (they may hold secrets)', () => {
    expect(() => parseEnvFile('just-a-secret-value')).toThrow('NAME=value');
    expect(() => parseEnvFile('just-a-secret-value')).not.toThrow('just-a-secret-value');
  });
});
