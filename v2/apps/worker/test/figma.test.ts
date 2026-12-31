import { beforeEach, describe, expect, it } from 'vitest';
import { StopError, type DesignSource } from '@uim/core';
import { SentDesignSource } from '@uim/design-twin';
import { FigmaLoginFailed, FigmaSignedOut } from '@uim/docker-boxes';
import {
  cancelFigmaLogin,
  disconnectFigma,
  figmaAccount,
  figmaLogin,
  finishFigmaLogin,
  startFigmaLogin,
} from '@uim/store';
import { FigmaLogins, Turns, figmaFor, type FigmaLoginsOptions } from '../src/figma.ts';
import { freshDb, hasDb } from '../../../packages/store/test/helpers.ts';

const SCREEN = 'http://127.0.0.1:5/vnc.html#password=x';
const never = new AbortController().signal;
const tick = () => new Promise((r) => setTimeout(r, 5));

describe('Turns', () => {
  it('runs one at a time, in order, also after a failure', async () => {
    const turns = new Turns(1);
    const seen: string[] = [];
    const work = (name: string, fail = false) =>
      turns.take(
        never,
        () => seen.push(`${name} waits`),
        async () => {
          seen.push(`${name} starts`);
          await tick();
          seen.push(`${name} ends`);
          if (fail) throw new Error('no');
        },
      );
    const all = [work('a', true).catch(() => undefined), work('b'), work('c')];
    await Promise.all(all);
    expect(seen).toEqual([
      'a starts',
      'b waits',
      'c waits',
      'a ends',
      'b starts',
      'b ends',
      'c starts',
      'c ends',
    ]);
  });

  it('leaves the line when the job is cancelled, and does not lose a turn', async () => {
    const turns = new Turns(1);
    let end = () => {};
    const first = turns.take(never, tick, () => new Promise<void>((r) => (end = r)));
    const cancel = new AbortController();
    const second = turns.take(cancel.signal, tick, async () => 'ran');
    cancel.abort(new Error('cancelled'));
    await expect(second).rejects.toThrow('cancelled');
    end();
    await first;
    expect(await turns.take(never, tick, async () => 'third')).toBe('third');
  });
});

describe.skipIf(!hasDb)('Figma sign-ins', async () => {
  const sql = hasDb ? await freshDb() : (null as never);
  let mona = 0;
  const user = async (name: string) =>
    (await sql<Array<{ id: number }>>`INSERT INTO users (name) VALUES (${name}) RETURNING id::int`)[0]!.id;

  beforeEach(async () => {
    await sql`DELETE FROM users`;
    mona = await user('Mona');
  });

  /** Behaves like the Figma box: shows its screen, then waits for the person. */
  async function withLogins(
    body: (box: { volumes: Set<string>; signIn: (space: string) => void }) => Promise<void>,
    max?: number,
  ) {
    const volumes = new Set<string>();
    const people = new Map<string, () => void>();
    const boxes: FigmaLoginsOptions['boxes'] = {
      login: async (space, on, signal) => {
        volumes.add(space);
        await on.screen(SCREEN);
        await new Promise<void>((resolve, reject) => {
          people.set(space, resolve);
          signal.addEventListener('abort', () => reject(new FigmaLoginFailed(String(signal.reason))));
          if (signal.aborted) reject(new FigmaLoginFailed(String(signal.reason)));
        });
        await on.saving();
      },
      sweep: async (inUse) => {
        const listed = [...volumes];
        const keep = await inUse();
        for (const v of listed) if (!keep.has(v)) volumes.delete(v);
      },
      removeLeftovers: async () => undefined,
    };
    const logins = new FigmaLogins({ sql, boxes, max, print: () => undefined });
    await logins.start();
    try {
      await body({ volumes, signIn: (space) => people.get(space)!() });
    } finally {
      await logins.stop();
    }
  }
  const state = (id = mona) => expect.poll(async () => (await figmaLogin(sql, id))?.state ?? null);

  it('connects once the person signed in, and disconnecting deletes the login', async () => {
    await withLogins(async ({ volumes, signIn }) => {
      const space = await startFigmaLogin(sql, mona);
      await state().toBe('waiting');
      expect((await figmaLogin(sql, mona))!.screen).toBe(SCREEN);
      signIn(space);
      await state().toBeNull();
      expect(await figmaAccount(sql, mona)).toMatchObject({ space });
      await disconnectFigma(sql, mona);
      await expect.poll(() => volumes.size).toBe(0);
    });
  });

  it('stops a sign-in that was cancelled or replaced, and one the machine cannot finish', async () => {
    await withLogins(async ({ volumes }) => {
      await startFigmaLogin(sql, mona);
      await state().toBe('waiting');
      const second = await startFigmaLogin(sql, mona);
      await expect.poll(() => [...volumes]).toEqual([second]);
      await cancelFigmaLogin(sql, mona);
      await expect.poll(() => volumes.size).toBe(0);
      await startFigmaLogin(sql, mona);
      await state().toBe('waiting');
    });
    expect(await figmaLogin(sql, mona)).toMatchObject({
      state: 'failed',
      error: 'The machine restarted. Press Connect to try again.',
    });
  });

  it('asks to try later when too many people sign in at once', async () => {
    const omar = await user('Omar');
    await withLogins(async () => {
      await startFigmaLogin(sql, mona);
      await state().toBe('waiting');
      await startFigmaLogin(sql, omar);
      await state(omar).toBe('failed');
      expect((await figmaLogin(sql, omar))!.error).toContain('Try again in a few minutes');
      expect((await figmaLogin(sql, mona))!.state).toBe('waiting');
    }, 1);
  });

  describe('figmaFor', () => {
    const ctx = { signal: never, log: { info: () => undefined } };
    const req = { figmaUrl: 'https://www.figma.com/design/K/x', nodeIds: ['1:2'], repoDir: '/r' };
    const source = (url: string): DesignSource => ({
      exportFrames: async () => [{ nodeId: url, screenFile: 's', referencePng: null }],
    });
    const opened: string[] = [];
    const boxes = {
      open: async (space: string, url: string, _s: AbortSignal, work: (u: string) => Promise<never>) => {
        opened.push(`${space} ${url}`);
        return work('http://box');
      },
    } as never;
    const ask = (userId: number | null, b = boxes) =>
      figmaFor(sql, { userId, readIds: [] }, b, new Turns(1), ctx, source);

    it("opens the job's file with the requester's own login and nothing else", async () => {
      const space = await startFigmaLogin(sql, mona);
      await finishFigmaLogin(sql, space);
      const [frame] = await (await ask(mona)).exportFrames(req);
      expect(frame!.nodeId).toBe('http://box');
      expect(opened).toEqual([`${space} ${req.figmaUrl}`]);
    });

    it('stops without a login, also when the person is gone', async () => {
      await expect(ask(mona)).rejects.toThrow('connect Figma');
      await expect(ask(null)).rejects.toThrow('connect Figma');
    });

    it('uses what the plugin read when there is any, without opening Figma', async () => {
      await finishFigmaLogin(sql, await startFigmaLogin(sql, mona));
      const job = { userId: mona, readIds: ['a'] };
      expect(await figmaFor(sql, job, boxes, new Turns(1), ctx)).toBeInstanceOf(SentDesignSource);
    });

    it('remembers when Figma signed the person out', async () => {
      await finishFigmaLogin(sql, await startFigmaLogin(sql, mona));
      const out = { open: async () => Promise.reject(new FigmaSignedOut()) } as never;
      await expect((await ask(mona, out)).exportFrames(req)).rejects.toBeInstanceOf(StopError);
      expect((await figmaAccount(sql, mona))!.refused).toBe(true);
      await expect(ask(mona)).rejects.toThrow('sign in again');
    });
  });
});
