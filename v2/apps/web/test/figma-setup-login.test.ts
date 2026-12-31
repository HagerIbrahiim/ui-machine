import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';

const claimed: Array<[number, string]> = [];
let user: { id: number } | null = null;

vi.mock('server-only', () => ({}));
vi.mock('@uim/store', () => ({
  isUuid: () => false,
  claimFigma: async (_sql: unknown, id: number, key: string) => (claimed.push([id, key]), key === 'good'),
}));
vi.mock('@uim/auth', () => ({
  LoginRefused: class extends Error {},
  SESSION_COOKIE: 'session',
  OAUTH_COOKIE: 'oauth',
  readPendingLogin: () => ({ provider: 'bitbucket', state: 's', intent: 'login' }),
  sameState: () => true,
  completeLogin: async () => ({ userId: 7 }),
  createSession: async () => ({ token: 't', expiresAt: new Date(Date.now() + 1000) }),
}));
vi.mock('../src/lib/server', () => ({
  machine: () => ({
    publicUrl: new URL('http://localhost:3000'),
    providers: { bitbucket: { label: 'Bitbucket', exchangeCode: async () => ({}) } },
  }),
}));
vi.mock('../src/lib/session', () => ({ currentUser: async () => user, cookieOptions: () => ({}) }));

const setup = (await import('../src/app/connect-figma/setup/route')).GET;
const callback = (await import('../src/app/auth/[provider]/callback/route')).GET;
const open = (path: string, cookie = '') =>
  new NextRequest(`http://localhost:3000${path}`, { headers: { host: 'localhost:3000', cookie } });
const params = { params: Promise.resolve({ provider: 'bitbucket' }) };

beforeEach(() => {
  claimed.length = 0;
  user = null;
});

it("gives the setup script's Figma to the person who logs in next, once", async () => {
  const first = await setup(open('/connect-figma/setup?key=good'));
  expect(first.headers.get('location')).toBe('http://localhost:3000/login');
  expect(claimed).toEqual([]);
  const { name, value, maxAge } = first.cookies.get('uim_figma_setup')!;
  expect(maxAge).toBe(3600);
  const login = await callback(open('/auth/bitbucket/callback?code=c&state=s', `${name}=${value}`), params);
  expect(login.headers.get('location')).toBe('http://localhost:3000/');
  expect(claimed).toEqual([[7, 'good']]);
  expect(login.cookies.get('uim_figma_setup')!.value).toBe('');
});

it('takes nothing in a normal login', async () => {
  await callback(open('/auth/bitbucket/callback?code=c&state=s'), params);
  expect(claimed).toEqual([]);
});

it('gives it at once to a person who is logged in, and says when it is over', async () => {
  user = { id: 3 };
  expect((await setup(open('/connect-figma/setup?key=good'))).headers.get('location')).toBe(
    'http://localhost:3000/',
  );
  expect((await setup(open('/connect-figma/setup?key=old'))).headers.get('location')).toContain(
    '/accounts?error=',
  );
});
