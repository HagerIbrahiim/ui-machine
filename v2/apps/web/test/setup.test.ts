import type { ProviderProblems } from '@uim/auth';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const none: ProviderProblems = { reconnect: [], unavailable: [] };
let mine: { projects: object[] } & ProviderProblems;

vi.mock('server-only', () => ({}));
vi.mock('../src/lib/claude', () => ({ hasClaude: async () => true }));
vi.mock('../src/lib/figma', () => ({ figmaWay: async () => 'login' }));
vi.mock('../src/lib/server', () => ({
  machine: () => ({ sql: async () => [{ any: false }], access: { myProjects: async () => mine } }),
}));

const { setupSteps } = await import('../src/lib/setup');
const next = async () => (await setupSteps(1)).find((s) => !s.done)?.id;

describe('setupSteps', () => {
  beforeEach(() => {
    mine = { projects: [], ...none };
  });

  it('asks for a project when there is none', async () => {
    expect(await next()).toBe('project');
  });

  it('goes on to the first screen once there is a project', async () => {
    mine = { projects: [{ id: 1 }], ...none };
    expect(await next()).toBe('screen');
  });

  it('does not ask for a project again when the host hides the ones there are', async () => {
    mine = { projects: [], reconnect: [], unavailable: ['bitbucket'] };
    expect(await next()).toBe('screen');
    mine = { projects: [], reconnect: ['bitbucket'], unavailable: [] };
    expect(await next()).toBe('screen');
  });
});
