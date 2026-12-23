import { beforeEach, describe, expect, it } from 'vitest';
import type { JobRequest } from '@uim/core';
import {
  cancelFigmaLogin,
  disconnectFigma,
  enqueue,
  ensureProject,
  failOpenFigmaLogins,
  figmaAccount,
  figmaLogin,
  figmaSpacesInUse,
  finish,
  finishFigmaLogin,
  markFigmaRefused,
  startFigmaLogin,
  takeNext,
  updateFigmaLogin,
} from '../src/index.ts';
import { freshDb, hasDb } from './helpers.ts';

const SCREEN = 'http://127.0.0.1:5/vnc.html#password=x';

describe.skipIf(!hasDb)('personal Figma', async () => {
  const sql = hasDb ? await freshDb() : (null as never);
  const project = hasDb ? await ensureProject(sql, 'local', '/repos/app.git') : (null as never);
  let mona = 0;
  let omar = 0;
  const user = async (name: string) =>
    (await sql<Array<{ id: number }>>`INSERT INTO users (name) VALUES (${name}) RETURNING id::int`)[0]!.id;
  const connect = async (userId: number) => {
    const space = await startFigmaLogin(sql, userId);
    await finishFigmaLogin(sql, space);
    return space;
  };

  beforeEach(async () => {
    await sql`DELETE FROM jobs`;
    await sql`DELETE FROM users`;
    mona = await user('Mona');
    omar = await user('Omar');
  });

  it('connects one person only, and forgets the screen once they signed in', async () => {
    const space = await startFigmaLogin(sql, mona);
    expect(await figmaLogin(sql, mona)).toMatchObject({ state: 'starting', screen: null });
    await updateFigmaLogin(sql, space, { state: 'waiting', screen: SCREEN });
    expect(await figmaLogin(sql, mona)).toMatchObject({ state: 'waiting', screen: SCREEN });
    expect(await figmaLogin(sql, omar)).toBeNull();
    await updateFigmaLogin(sql, space, { state: 'saving' });
    expect(await figmaLogin(sql, mona)).toMatchObject({ state: 'saving', screen: null });
    expect(await finishFigmaLogin(sql, space)).toBe(true);
    expect(await figmaLogin(sql, mona)).toBeNull();
    expect(await figmaAccount(sql, mona)).toMatchObject({ space, refused: false });
    expect(await figmaAccount(sql, omar)).toBeNull();
  });

  it('lets the last Connect win, and keeps a working login until the new one works', async () => {
    const working = await connect(mona);
    const first = await startFigmaLogin(sql, mona);
    const second = await startFigmaLogin(sql, mona);
    expect(await updateFigmaLogin(sql, first, { state: 'waiting', screen: SCREEN })).toBe(false);
    expect(await finishFigmaLogin(sql, first)).toBe(false);
    expect(await figmaSpacesInUse(sql)).toEqual(new Set([working, second]));
    await finishFigmaLogin(sql, second);
    expect(await figmaSpacesInUse(sql)).toEqual(new Set([second]));
  });

  it('fails open sign-ins after a restart, and forgets a cancelled one', async () => {
    const space = await startFigmaLogin(sql, mona);
    await updateFigmaLogin(sql, space, { state: 'waiting', screen: SCREEN });
    await failOpenFigmaLogins(sql, 'try again');
    expect(await figmaLogin(sql, mona)).toMatchObject({ state: 'failed', screen: null, error: 'try again' });
    expect(await figmaSpacesInUse(sql)).toEqual(new Set());
    await cancelFigmaLogin(sql, mona);
    expect(await updateFigmaLogin(sql, space, { state: 'saving' })).toBe(false);
  });

  it('marks only the refused login, not a newer one', async () => {
    const old = await connect(mona);
    await markFigmaRefused(sql, old);
    expect((await figmaAccount(sql, mona))!.refused).toBe(true);
    await connect(mona);
    await markFigmaRefused(sql, old);
    expect((await figmaAccount(sql, mona))!.refused).toBe(false);
  });

  it('refuses to disconnect while a job runs', async () => {
    await connect(mona);
    const request: JobRequest = {
      id: 'job-1',
      repo: '/repos/app.git',
      requester: 'x',
      target: { kind: 'new-branch', base: 'main' },
      figmaUrl: 'https://www.figma.com/design/K/x',
      frames: [{ nodeId: '1:2', state: 'A', isDefault: true }],
      screenName: 'Card',
    };
    await enqueue(sql, { projectId: project.id, provider: 'local', request, userId: mona });
    await takeNext(sql, 'w1');
    expect(await disconnectFigma(sql, mona)).toBe(false);
    await finish(sql, request.id, 'done');
    expect(await disconnectFigma(sql, mona)).toBe(true);
    expect(await figmaAccount(sql, mona)).toBeNull();
  });
});
