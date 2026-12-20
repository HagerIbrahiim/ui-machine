import { describe, expect, it } from 'vitest';
import { parseAgentStream } from '../src/agent-stream.ts';

const line = (o: object) => JSON.stringify(o);

describe('parseAgentStream', () => {
  it('reads the final message and the cost', () => {
    const r = parseAgentStream(
      [
        line({ type: 'assistant' }),
        line({ type: 'result', result: '**What I built**', total_cost_usd: 1.02, is_error: false }),
      ],
      0,
    );
    expect(r).toEqual({ exitCode: 0, finalMessage: '**What I built**', costUsd: 1.02, usageLimited: false });
  });

  it('spots a usage limit', () => {
    expect(
      parseAgentStream(
        [line({ type: 'result', is_error: true, result: "You've hit your usage limit · resets 5pm" })],
        1,
      ).usageLimited,
    ).toBe(true);
    expect(
      parseAgentStream([line({ type: 'result', is_error: true, api_error_status: 429, result: 'x' })], 1)
        .usageLimited,
    ).toBe(true);
  });

  it('does not call a normal message about limits a usage limit', () => {
    expect(
      parseAgentStream(
        [line({ type: 'result', is_error: false, result: 'the rate limit banner is built' })],
        0,
      ).usageLimited,
    ).toBe(false);
  });
});

describe('hostPath', () => {
  it('translates Windows paths for Docker Desktop and leaves Linux paths alone', async () => {
    const { hostPath } = await import('../src/index.ts');
    expect(hostPath('C:/Users/11/.gradle/caches/modules-2')).toBe(
      '/run/desktop/mnt/host/c/Users/11/.gradle/caches/modules-2',
    );
    expect(hostPath('D:\\cache\\m2')).toBe('/run/desktop/mnt/host/d/cache/m2');
    expect(hostPath('/srv/gradle')).toBe('/srv/gradle');
  });
});
