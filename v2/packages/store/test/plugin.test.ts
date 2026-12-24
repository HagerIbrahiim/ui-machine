import { beforeEach, describe, expect, it } from 'vitest';
import type { JobRequest } from '@uim/core';
import {
  allRead,
  allowPlugin,
  deleteOldReads,
  designWait,
  disconnectPlugins,
  enqueue,
  ensureProject,
  failRead,
  finishRead,
  getJob,
  hasPlugin,
  openRead,
  pluginRequest,
  pluginUser,
  readData,
  readLogs,
  requestCancel,
  requestPlugin,
  seePluginFile,
  startReads,
  takeNext,
  takePluginKey,
  takeRead,
} from '../src/index.ts';
import { freshDb, hasDb } from './helpers.ts';

describe.skipIf(!hasDb)('the Figma plugin', async () => {
  const sql = hasDb ? await freshDb() : (null as never);
  const project = hasDb ? await ensureProject(sql, 'local', '/repos/app.git') : (null as never);
  let mona = 0;
  let omar = 0;
  const user = async (name: string) =>
    (await sql<Array<{ id: number }>>`INSERT INTO users (name) VALUES (${name}) RETURNING id::int`)[0]!.id;

  beforeEach(async () => {
    await sql`DELETE FROM jobs`;
    await sql`DELETE FROM design_reads`;
    await sql`DELETE FROM users`;
    await sql`DELETE FROM plugin_requests`;
    mona = await user('Mona');
    omar = await user('Omar');
  });

  it('connects only after the person allows it, and gives the key once', async () => {
    const r = (await requestPlugin(sql))!;
    expect(await pluginRequest(sql, r.id)).toEqual({ id: r.id, code: r.code, allowed: false });
    expect(await takePluginKey(sql, r.secret)).toEqual({ state: 'waiting' });
    expect(await allowPlugin(sql, r.id, mona)).toBe(true);
    expect(await allowPlugin(sql, r.id, omar)).toBe(false); // the first answer counts
    const got = await takePluginKey(sql, r.secret);
    if (got.state !== 'allowed') throw new Error(got.state);
    expect(await takePluginKey(sql, r.secret)).toEqual({ state: 'over' });
    expect(await pluginUser(sql, got.key)).toEqual({ id: mona, name: 'Mona' });
    expect(await hasPlugin(sql, omar)).toBe(false);
    await disconnectPlugins(sql, mona);
    expect(await pluginUser(sql, got.key)).toBeNull();
  });

  it('forgets a request after ten minutes, and refuses ids that are not ids', async () => {
    const r = (await requestPlugin(sql))!;
    await sql`UPDATE plugin_requests SET created_at = now() - interval '11 minutes'`;
    expect(await allowPlugin(sql, r.id, mona)).toBe(false);
    expect(await takePluginKey(sql, r.secret)).toEqual({ state: 'over' });
    expect(await pluginRequest(sql, "x' OR 1=1")).toBeNull();
    expect(await takePluginKey(sql, 'guess')).toEqual({ state: 'over' });
  });

  describe('the design of a queued job', () => {
    const file = { key: 'AbCdEfGhIjKl', name: 'Loyalty' };
    let n = 0;
    const queue = async (nodeIds = ['1:2']) => {
      const readIds = await startReads(sql, mona, file.key, nodeIds);
      const request: JobRequest = {
        id: `job-${++n}`,
        repo: '/repos/app.git',
        requester: 'Mona',
        target: { kind: 'new-branch', base: 'main' },
        figmaUrl: `https://www.figma.com/design/${file.key}/x`,
        frames: nodeIds.map((nodeId, i) => ({ nodeId, state: `S${i}`, isDefault: i === 0 })),
        screenName: 'Card',
      };
      await enqueue(sql, { projectId: project.id, provider: 'local', request, userId: mona, readIds });
      return { id: request.id, readIds };
    };

    it('is read by the plugin that is open in its file, and by no other person', async () => {
      const { id, readIds } = await queue(['1:2', '1:3']);
      expect(await designWait(sql, id)).toEqual({ fileOpen: false, paused: false, otherFile: null });
      await seePluginFile(sql, mona, { key: 'OtherOtherOther', name: 'Other' });
      expect(await designWait(sql, id)).toEqual({ fileOpen: false, paused: false, otherFile: 'Other' });
      await seePluginFile(sql, mona, file);
      expect(await designWait(sql, id)).toMatchObject({ fileOpen: true });
      expect(await takeRead(sql, omar, file.key)).toBeNull();
      expect(await takeRead(sql, mona, 'OtherOtherOther')).toBeNull();
      expect(await openRead(sql, mona, readIds[0]!)).toBeNull(); // not taken yet

      const done = [];
      for (let i = 0; i < 2; i++) {
        expect(await takeNext(sql, 'w')).toBeNull(); // the job waits for all its frames
        const read = (await takeRead(sql, mona, file.key))!;
        expect(await openRead(sql, omar, read.id)).toBeNull();
        expect(await openRead(sql, mona, read.id)).toEqual({ fileKey: file.key, nodeId: read.nodeId });
        await finishRead(sql, mona, read.id, Buffer.from(read.nodeId));
        done.push(read.nodeId);
      }
      expect(done.sort()).toEqual(['1:2', '1:3']);
      expect(await designWait(sql, id)).toBeNull();
      expect(await allRead(sql, readIds)).toBe(true);
      const job = (await takeNext(sql, 'w'))!;
      expect(job.readIds).toEqual(readIds);
      expect(await readData(sql, readIds[1]!)).toEqual(Buffer.from('1:3'));
    });

    it('is read again when the plugin was closed, and not at all when the job was cancelled', async () => {
      const { id } = await queue();
      const read = await takeRead(sql, mona, file.key);
      expect(await takeRead(sql, mona, file.key)).toEqual(read);
      await requestCancel(sql, id, 'Mona');
      expect(await takeRead(sql, mona, file.key)).toBeNull();
    });

    it('stops the job with the reason when a frame cannot be read', async () => {
      const { id, readIds } = await queue();
      await failRead(sql, mona, readIds[0]!, 'No such frame.');
      expect((await getJob(sql, id))!.status).toBe('queued'); // nobody is reading it
      await takeRead(sql, mona, file.key);
      await failRead(sql, omar, readIds[0]!, 'Not mine.');
      expect((await getJob(sql, id))!.status).toBe('queued');
      await failRead(sql, mona, readIds[0]!, 'No such frame.');
      expect(await getJob(sql, id)).toMatchObject({ status: 'stopped', reason: 'No such frame.' });
    });

    it('knows the plugin closed or was disconnected', async () => {
      const { id } = await queue();
      await seePluginFile(sql, mona, file);
      await sql`UPDATE plugin_files SET seen_at = now() - interval '31 seconds'`;
      expect(await designWait(sql, id)).toMatchObject({ fileOpen: false });
      await seePluginFile(sql, mona, file);
      await disconnectPlugins(sql, mona);
      expect(await designWait(sql, id)).toMatchObject({ fileOpen: false });
    });

    it('is still being read when Figma is too busy to answer for a while', async () => {
      const { id } = await queue(['1:2', '1:3']);
      await seePluginFile(sql, mona, file);
      await takeRead(sql, mona, file.key);
      await sql`UPDATE plugin_files SET seen_at = now() - interval '2 minutes'`;
      expect(await designWait(sql, id)).toMatchObject({ fileOpen: true });
      await sql`UPDATE plugin_files SET seen_at = now() - interval '4 minutes'`;
      expect(await designWait(sql, id)).toMatchObject({ fileOpen: false });
    });

    it('waits for a Figma that has to be in front to load the file', async () => {
      const { id } = await queue();
      await seePluginFile(sql, mona, { ...file, paused: true });
      expect(await designWait(sql, id)).toMatchObject({ fileOpen: true, paused: true });
      await seePluginFile(sql, mona, file);
      expect(await designWait(sql, id)).toMatchObject({ fileOpen: true, paused: false });
    });

    it('shows each frame as a step of the job', async () => {
      const { id } = await queue(['1:2', '1:3']);
      for (let i = 0; i < 2; i++)
        await finishRead(sql, mona, (await takeRead(sql, mona, file.key))!.id, Buffer.from('x'));
      const steps = (await readLogs(sql, id)).map((l) => l.line);
      expect(steps).toHaveLength(2);
      expect(steps).toContain('reading frame 1 of 2 from Figma (S0)');
      expect(steps).toContain('reading frame 2 of 2 from Figma (S1)');
    });

    it('is kept as long as its job, and deleted after', async () => {
      const { readIds } = await queue();
      const [unused] = await startReads(sql, mona, file.key, ['1:9']);
      await sql`UPDATE design_reads SET created_at = now() - interval '8 days'`;
      expect(await deleteOldReads(sql, 90)).toBe(1);
      expect(await readData(sql, unused!)).toBeNull();
      const left = await sql<Array<{ id: string }>>`SELECT id FROM design_reads`;
      expect(left.map((r) => r.id)).toEqual(readIds);
    });
  });
});
