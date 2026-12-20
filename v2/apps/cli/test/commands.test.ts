import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KeyRing, SecretStore, appendLog, finish, getJob, takeNext } from '@uim/store';
import {
  cancelCommand,
  enqueueCommand,
  logsCommand,
  secretsCommand,
  statusCommand,
  type Io,
} from '../src/commands.ts';
import { freshDb, hasDb } from '../../../packages/store/test/helpers.ts';

const SECRET = 'tok-never-printed-42';

function io(secret = SECRET): Io & { lines: string[] } {
  const lines: string[] = [];
  return { lines, out: (l) => lines.push(l), readSecret: async () => secret, user: 'hager' };
}

const runArgs = (repo: string) => [
  'enqueue',
  '--repo',
  repo,
  '--figma',
  'https://www.figma.com/design/K/x',
  '--frame',
  '1:2=Blue*',
  '--frame',
  '1:3=Gold',
  '--name',
  'Loyalty Card',
];

describe.skipIf(!hasDb)('queue commands', async () => {
  const sql = hasDb ? await freshDb() : (null as never);
  const store = new SecretStore(sql, new KeyRing(KeyRing.generate()));

  it('saves secrets and never prints a value', async () => {
    const o = io();
    await secretsCommand(sql, store, ['set', '/repos/app.git', 'AUTH_TOKEN'], o);
    await secretsCommand(sql, store, ['set', '/repos/app.git', 'LIBS_USER', '--not-secret'], io('mobilawy'));
    await secretsCommand(sql, store, ['list', '/repos/app.git'], o);
    await secretsCommand(sql, store, ['history', '/repos/app.git'], o);
    await secretsCommand(sql, store, ['delete', '/repos/app.git', 'LIBS_USER'], o);
    const all = o.lines.join('\n');
    expect(all).not.toContain(SECRET);
    expect(all).toMatch(/AUTH_TOKEN\s+secret\s+hager/);
    expect(all).toMatch(/LIBS_USER\s+not secret\s+hager/);
    expect(all).toContain('LIBS_USER deleted');
  });

  it('imports a NAME=value file, marking the named ones not secret', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'uim-'));
    const file = join(dir, 'project.env');
    writeFileSync(file, `TOKEN=${SECRET}\nUSER_NAME=mobilawy\n`);
    const o = io();
    await expect(
      secretsCommand(sql, store, ['import', '/repos/imp.git', file, '--not-secret-names', 'NOPE'], o),
    ).rejects.toThrow('not in the file: NOPE');
    await secretsCommand(
      sql,
      store,
      ['import', '/repos/imp.git', file, '--not-secret-names', 'USER_NAME'],
      o,
    );
    expect(o.lines).toEqual(['2 values saved: TOKEN (secret), USER_NAME (not secret)']);
    rmSync(dir, { recursive: true });
  });

  it('queues a job as the person who asked, shows it, and cancels it', async () => {
    const o = io();
    const id = await enqueueCommand(sql, runArgs('/repos/app.git'), o);
    expect(o.lines[0]).toBe(`queued ${id} (place 1 in the queue)`);
    expect((await getJob(sql, id))!.requester).toBe('hager');
    await statusCommand(sql, id, o);
    expect(o.lines[1]).toMatch(new RegExp(`${id}\\s+queued\\s+Loyalty Card by hager · place 1`));
    await cancelCommand(sql, id, o);
    expect(o.lines[2]).toBe(`${id} cancelled`);
    await cancelCommand(sql, id, o);
    expect(o.lines[3]).toContain('nothing to cancel');
  });

  it('prints a job log and follows it to the end', async () => {
    const o = io();
    const id = await enqueueCommand(sql, runArgs('/repos/app.git'), o);
    await takeNext(sql, 'w1');
    await appendLog(sql, id, 'step', 'cloning');
    const following = logsCommand(sql, id, true, o);
    await new Promise((r) => setTimeout(r, 300));
    await appendLog(sql, id, 'info', 'a line while following');
    await finish(sql, id, 'done', { costEstimateUsd: 0.86 });
    await following;
    const text = o.lines.slice(1).map((l) => l.replace(/^\d\d:\d\d:\d\d /, ''));
    expect(text).toEqual(['▶ cloning', '  a line while following', '— done']);
    const before = o.lines.length;
    await statusCommand(sql, undefined, o);
    expect(o.lines[before]).toMatch(new RegExp(`^${id}\\s+done .*~\\$0\\.86 at API prices$`));
  });
});
