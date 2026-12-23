import { beforeEach, describe, expect, it } from 'vitest';
import type { ClaudeAuth } from '@uim/core';
import { ClaudeLoginFailed } from '@uim/docker-boxes';
import {
  KeyRing,
  cancelClaudeLogin,
  claudeAccount,
  claudeLogin,
  disconnectClaude,
  finishClaudeLogin,
  markClaudeRefused,
  sendClaudeCode,
  startClaudeLogin,
} from '@uim/store';
import { ClaudeLogins, claudeFor, type ClaudeLoginsOptions } from '../src/claude.ts';
import { freshDb, hasDb } from '../../../packages/store/test/helpers.ts';

const LINK = 'https://claude.ai/oauth/authorize?x';
type Boxes = ClaudeLoginsOptions['boxes'];

/** Behaves like Claude Code: one code is right, any other ends the sign-in. */
function fakeBoxes() {
  const volumes = new Set<string>();
  const boxes: Boxes = {
    login: async (space, onLink, code, signal) => {
      volumes.add(space);
      await onLink(LINK);
      const stopped = new Promise<never>((_, reject) =>
        signal.addEventListener('abort', () => reject(new ClaudeLoginFailed(String(signal.reason)))),
      );
      if ((await Promise.race([code, stopped])) !== 'good#code')
        throw new ClaudeLoginFailed("That code wasn't accepted.");
      return { expiresAt: new Date('2027-01-21T00:00:00Z') };
    },
    sweep: async (inUse) => {
      const listed = [...volumes];
      const keep = await inUse();
      for (const v of listed) if (!keep.has(v)) volumes.delete(v);
    },
    removeLeftovers: async () => undefined,
  };
  return { boxes, volumes };
}

describe.skipIf(!hasDb)('Claude sign-ins', async () => {
  const sql = hasDb ? await freshDb() : (null as never);
  const keys = new KeyRing(KeyRing.generate());
  let mona = 0;

  beforeEach(async () => {
    await sql`DELETE FROM users`;
    const [u] = await sql<Array<{ id: number }>>`INSERT INTO users (name) VALUES ('Mona') RETURNING id::int`;
    mona = u!.id;
  });

  async function withLogins(body: (volumes: Set<string>) => Promise<void>) {
    const { boxes, volumes } = fakeBoxes();
    const logins = new ClaudeLogins({ sql, keys, boxes, print: () => undefined });
    await logins.start();
    try {
      await body(volumes);
    } finally {
      await logins.stop();
    }
  }
  const state = () => expect.poll(async () => (await claudeLogin(sql, mona))?.state ?? null);

  it('connects with the right code, and disconnecting deletes the login', async () => {
    await withLogins(async (volumes) => {
      const space = await startClaudeLogin(sql, mona);
      await state().toBe('waiting');
      expect((await claudeLogin(sql, mona))!.url).toBe(LINK);
      await sendClaudeCode(sql, keys, mona, 'good#code');
      await state().toBeNull();
      expect(await claudeAccount(sql, mona)).toMatchObject({ space });
      expect([...volumes]).toEqual([space]);
      await disconnectClaude(sql, mona);
      await expect.poll(() => volumes.size).toBe(0);
    });
  });

  it("shows Claude's reason for a wrong code, and keeps nothing", async () => {
    await withLogins(async (volumes) => {
      await startClaudeLogin(sql, mona);
      await state().toBe('waiting');
      await sendClaudeCode(sql, keys, mona, 'bad#code');
      await state().toBe('failed');
      expect((await claudeLogin(sql, mona))!.error).toBe("That code wasn't accepted.");
      expect(await claudeAccount(sql, mona)).toBeNull();
      await expect.poll(() => volumes.size).toBe(0);
    });
  });

  it('stops a sign-in that was cancelled or replaced', async () => {
    await withLogins(async (volumes) => {
      await startClaudeLogin(sql, mona);
      await state().toBe('waiting');
      const second = await startClaudeLogin(sql, mona);
      await expect.poll(() => [...volumes]).toEqual([second]);
      await cancelClaudeLogin(sql, mona);
      await expect.poll(() => volumes.size).toBe(0);
    });
  });

  it('says "try again" when the machine stops in the middle', async () => {
    await withLogins(async () => {
      await startClaudeLogin(sql, mona);
      await state().toBe('waiting');
    });
    expect(await claudeLogin(sql, mona)).toMatchObject({
      state: 'failed',
      error: 'The machine restarted. Press Connect to try again.',
    });
  });

  describe('claudeFor', () => {
    const machine: ClaudeAuth = { env: async () => ({ CLAUDE_CODE_OAUTH_TOKEN: 'machine' }) };
    const volume = (s: string) => `v-${s}`;

    it("uses the requester's own login and nothing else", async () => {
      const space = await startClaudeLogin(sql, mona);
      await finishClaudeLogin(sql, space, null);
      const auth = await claudeFor(sql, { userId: mona }, false, machine, volume);
      expect(auth.volume).toBe(`v-${space}`);
      expect(await auth.env()).toEqual({});
      await auth.refused!();
      await expect(claudeFor(sql, { userId: mona }, false, machine, volume)).rejects.toThrow(
        'Connect Claude again',
      );
    });

    it('never falls back to the machine token for a website job', async () => {
      await expect(claudeFor(sql, { userId: mona }, false, machine, volume)).rejects.toThrow(
        'connect Claude',
      );
      await expect(claudeFor(sql, { userId: null }, true, machine, volume)).rejects.toThrow('no longer');
      expect(await claudeFor(sql, { userId: null }, false, machine, volume)).toBe(machine);
      await markClaudeRefused(sql, 'unknown');
    });
  });
});
