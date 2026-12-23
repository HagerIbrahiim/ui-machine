import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  Masker,
  StopError,
  figmaFileKey,
  forbiddenChanges,
  loadProjectSettings,
  maskedValues,
  normalizeNodeId,
  pascalCase,
  pullRequestBody,
  redactUrls,
  slug,
  validateFrames,
} from '@uim/core';
import { tempDir } from './helpers.ts';

describe('Masker', () => {
  it('hides a secret and its encoded forms', () => {
    const m = new Masker(['s3cr3t-token', 'ab']);
    const b64 = Buffer.from('s3cr3t-token').toString('base64');
    expect(m.mask(`token=s3cr3t-token and ${b64} and ab`)).toBe('token=•••• and •••• and ab');
  });

  it('masks the longer secret whole when one contains another', () => {
    const m = new Masker(['abcd', 'abcdefgh']);
    expect(m.mask('x abcdefgh y')).toBe('x •••• y');
  });

  it('always hides Claude logins, also ones it was never told about', () => {
    expect(new Masker([]).mask('a "sk-ant-oat01-ab_C-9xyz" and sk-ant- alone')).toBe(
      'a "••••" and sk-ant- alone',
    );
  });
});

describe('maskedValues', () => {
  it('masks real secrets and leaves plain values such as a username', () => {
    const values = maskedValues({
      env: { TOKEN: 's3cr3t-token', USER: 'mobilawy' },
      masked: ['TOKEN', 'MISSING'],
    });
    expect(values).toEqual(['s3cr3t-token']);
    expect(new Masker(values).mask('mobilawy_wallet uses s3cr3t-token')).toBe('mobilawy_wallet uses ••••');
  });
});

describe('redactUrls', () => {
  it('hides credentials inside clone URLs', () => {
    expect(redactUrls('fatal: https://x-token:SECRET@github.com/a/b.git not found')).toBe(
      'fatal: https://••••@github.com/a/b.git not found',
    );
  });
});

describe('frames', () => {
  const f = (nodeId: string, state: string, isDefault = false) => ({ nodeId, state, isDefault });

  it('normalizes ids from links', () => {
    expect(normalizeNodeId('58556-16208')).toBe('58556:16208');
    expect(normalizeNodeId('58556%3A16208')).toBe('58556:16208');
  });

  it('reads the file key', () => {
    expect(figmaFileKey('https://www.figma.com/design/AbC123/My-File?node-id=1-2')).toBe('AbC123');
    expect(figmaFileKey('https://example.com')).toBeNull();
  });

  it('accepts one default and unique names', () => {
    expect(validateFrames([f('1-2', ' Won ', true), f('1:3', 'Lost')])[0]).toEqual(f('1:2', 'Won', true));
  });

  it.each([
    [[], 'no frame'],
    [[f('1:2', 'A'), f('1:3', 'B')], 'exactly one state'],
    [[f('1:2', 'A', true), f('1:3', 'a')], 'same state name'],
    [[f('1:2', '', true)], 'no state name'],
    [[f('abc', 'A', true)], 'not a Figma frame id'],
    [[f('1:2', 'A', true), f('1-2', 'B')], 'chosen twice'],
  ])('stops on bad frames %#', (frames, message) => {
    expect(() => validateFrames(frames)).toThrow(message);
  });

  it('makes safe names', () => {
    expect(pascalCase('challenge ended card!')).toBe('ChallengeEndedCard');
    expect(pascalCase('تحدي')).toBe('Screen');
    expect(slug('Challenge Ended Card')).toBe('challenge-ended-card');
  });
});

describe('forbiddenChanges', () => {
  it('finds gradle and config files', () => {
    const changed = [
      'app/build.gradle.kts',
      'common/src/A.kt',
      'config/detekt.yml',
      '.github/workflows/x.yml',
    ];
    expect(forbiddenChanges(changed, ['**/*.gradle*', 'config/**', '.github/**'])).toEqual([
      'app/build.gradle.kts',
      'config/detekt.yml',
      '.github/workflows/x.yml',
    ]);
  });
});

describe('loadProjectSettings', () => {
  function repoWith(config?: string): string {
    const dir = tempDir();
    if (config !== undefined) {
      mkdirSync(join(dir, '.ui-machine'));
      writeFileSync(join(dir, '.ui-machine', 'config.yaml'), config);
    }
    return dir;
  }

  it('works with nothing added', async () => {
    expect(await loadProjectSettings(repoWith())).toEqual({ config: {}, rules: null, designMap: null });
  });

  it('reads a valid config and rules', async () => {
    const dir = repoWith('stack: android-compose\ndefaultModule: common\n');
    writeFileSync(join(dir, '.ui-machine', 'rules.md'), 'Use Material 2.');
    const s = await loadProjectSettings(dir);
    expect(s.config).toEqual({ stack: 'android-compose', defaultModule: 'common' });
    expect(s.rules).toBe('Use Material 2.');
  });

  it('stops on unknown keys', async () => {
    await expect(loadProjectSettings(repoWith('stak: x\n'))).rejects.toThrow(StopError);
  });

  it('stops on broken YAML', async () => {
    await expect(loadProjectSettings(repoWith('a: [\n'))).rejects.toThrow('not valid YAML');
  });
});

describe('pullRequestBody', () => {
  it('shows each state, its picture and only real differences', () => {
    const body = pullRequestBody({
      screenName: 'Card',
      figmaUrl: 'https://figma.com/design/K/x',
      result: 'built',
      minutes: 12,
      costUsd: 1.02,
      claudeMessage: '**Decisions to review**\n- used #E7EDF6',
      pictureUrl: (p) => `https://host/${p}`,
      states: [
        {
          state: 'Won',
          nodeId: '1:2',
          verdict: 'fail',
          headline: '2 differences',
          renderPng: 'Won/app.png',
          sideBySidePng: 'Won/side-by-side.png',
          deltas: [
            { severity: 'high', nodeId: '1:5', name: 'Title', field: 'fontSize', expected: 14, actual: 16 },
            { severity: 'low', nodeId: '1:6', field: 'x', expected: 1, actual: 1.4 },
          ],
        },
      ],
    });
    expect(body).toContain('(0 of 1 states match Figma)');
    expect(body).toContain('![Won: Figma and app](https://host/Won/side-by-side.png)');
    expect(body).toContain('| high | Title | fontSize | 14 | 16 |');
    expect(body).not.toContain('| low |');
    expect(body).toContain('Claude usage: about $1.02 at API prices');
  });

  it('puts machine warnings above everything else', () => {
    const body = pullRequestBody({
      screenName: 'Card',
      figmaUrl: 'https://figma.com/design/K/x',
      result: 'built',
      minutes: 1,
      costUsd: null,
      claudeMessage: '',
      pictureUrl: (p) => p,
      states: [],
      warnings: ['Drawn without the app theme.'],
    });
    expect(body.split('\n')[0]).toBe('> [!WARNING]');
    expect(body.split('\n')[1]).toBe('> Drawn without the app theme.');
  });
});
