import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const SITE = 'https://site.example';
const ID = '3f2b8a52-6f0e-4a53-9b0e-0d9a4b9f7c11';
let user: object | null;

vi.mock('server-only', () => ({}));
vi.mock('../src/lib/session', () => ({ currentUser: async () => user }));
vi.mock('../src/lib/server', () => ({
  machine: () => ({
    publicUrl: new URL(SITE),
    providers: {
      bitbucket: {
        id: 'bitbucket',
        authorizationUrl: (state: string) => `https://host.example/?state=${state}`,
      },
    },
  }),
}));

const allow = await import('../src/app/connect-figma/login/route');
const login = await import('../src/app/auth/[provider]/start/route');

const ask = (path: string, headers: Record<string, string>) =>
  new NextRequest(`http://localhost:3000${path}`, { headers });
const pc = { host: 'localhost:3000' };
const site = { host: 'site.example' };
const to = (res: Response) => res.headers.get('location');

describe('the site opened on another address than its public one', () => {
  beforeEach(() => {
    user = null;
  });

  const openAllow = (path: string, headers: Record<string, string>) => allow.GET(ask(path, headers));
  const startLogin = (path: string, headers: Record<string, string>) =>
    login.GET(ask(path, headers), { params: Promise.resolve({ provider: 'bitbucket' }) });

  it('takes the plugin request along to the public address', async () => {
    const moved = await openAllow(`/connect-figma/login?id=${ID}`, pc);
    expect(to(moved)).toBe(`${SITE}/connect-figma/login?id=${ID}&moved=1`);
  });

  it('shows the Allow page to someone who is logged in there', async () => {
    user = { id: 1 };
    const res = await openAllow(`/connect-figma/login?id=${ID}&moved=1`, site);
    expect(to(res)).toBe(`${SITE}/connect-figma?id=${ID}`);
  });

  it('remembers the plugin request for someone who logs in there', async () => {
    const res = await openAllow(`/connect-figma/login?id=${ID}&moved=1`, site);
    expect(to(res)).toBe(`${SITE}/login`);
    expect(res.headers.get('set-cookie')).toContain(ID);
  });

  it('starts a login on the public address, where it comes back to', async () => {
    const moved = await startLogin('/auth/bitbucket/start?intent=login', pc);
    expect(to(moved)).toBe(`${SITE}/auth/bitbucket/start?intent=login&moved=1`);
    expect(moved.headers.get('set-cookie')).toBeNull();
    expect(to(await startLogin('/auth/bitbucket/start', site))).toMatch(/^https:\/\/host\.example/);
  });

  it('moves only once, when a proxy in front hides the public address', async () => {
    expect(to(await startLogin('/auth/bitbucket/start?moved=1', pc))).toMatch(/^https:\/\/host\.example/);
    expect(to(await openAllow(`/connect-figma/login?id=${ID}&moved=1`, pc))).toBe(`${SITE}/login`);
  });

  it('believes the address a proxy passes on', async () => {
    const res = await startLogin('/auth/bitbucket/start', { ...pc, 'x-forwarded-host': 'site.example' });
    expect(to(res)).toMatch(/^https:\/\/host\.example/);
  });
});
