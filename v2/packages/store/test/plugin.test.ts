import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { JobRequest } from '@uim/core';
import {
  allowPlugin,
  deleteOldDesigns,
  designData,
  designOf,
  designPicture,
  disconnectPlugins,
  enqueue,
  ensureProject,
  getJob,
  hasPlugin,
  lastProjectForFile,
  pluginRequest,
  pluginUser,
  requestPlugin,
  saveDesign,
  takePluginKey,
} from '../src/index.ts';
import { freshDb, hasDb } from './helpers.ts';

describe.skipIf(!hasDb)('the Figma plugin', async () => {
  const sql = hasDb ? await freshDb() : (null as never);
  const project = hasDb ? await ensureProject(sql, 'local', '/repos/app.git') : (null as never);
  let mona = 0;
  let omar = 0;
  const user = async (name: string) =>
    (await sql<Array<{ id: number }>>`INSERT INTO users (name) VALUES (${name}) RETURNING id::int`)[0]!.id;
  const design = {
    fileKey: 'AbCdEfGhIjKl',
    fileName: 'Loyalty',
    data: Buffer.from('zipped'),
    frames: [
      { nodeId: '1:2', name: 'Gold', picture: Buffer.from('png') },
      { nodeId: '1:3', name: 'Empty', picture: null },
    ],
  };

  beforeEach(async () => {
    await sql`DELETE FROM jobs`;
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

  it('shows a design only to the person who sent it', async () => {
    const id = await saveDesign(sql, mona, design);
    expect(await designOf(sql, mona, id)).toEqual({
      id,
      fileKey: design.fileKey,
      fileName: 'Loyalty',
      frames: [
        { nodeId: '1:2', name: 'Gold' },
        { nodeId: '1:3', name: 'Empty' },
      ],
    });
    expect(await designPicture(sql, mona, id, 0)).toEqual(Buffer.from('png'));
    expect(await designPicture(sql, mona, id, 1)).toBeNull();
    expect(await designOf(sql, omar, id)).toBeNull();
    expect(await designPicture(sql, omar, id, 0)).toBeNull();
    expect(await designOf(sql, mona, randomUUID())).toBeNull();
  });

  it('keeps a job’s design, remembers its project, and deletes old unused ones', async () => {
    const used = await saveDesign(sql, mona, design);
    const unused = await saveDesign(sql, mona, design);
    const request: JobRequest = {
      id: 'job-1',
      repo: '/repos/app.git',
      requester: 'Mona',
      target: { kind: 'new-branch', base: 'main' },
      figmaUrl: 'https://www.figma.com/design/AbCdEfGhIjKl/x',
      frames: [{ nodeId: '1:2', state: 'A', isDefault: true }],
      screenName: 'Card',
    };
    expect(await lastProjectForFile(sql, mona, design.fileKey)).toBeNull();
    await enqueue(sql, { projectId: project.id, provider: 'local', request, userId: mona, designId: used });
    expect((await getJob(sql, 'job-1'))!.designId).toBe(used);
    expect(await lastProjectForFile(sql, mona, design.fileKey)).toBe(project.id);
    expect(await lastProjectForFile(sql, omar, design.fileKey)).toBeNull();
    await sql`UPDATE designs SET created_at = now() - interval '8 days'`;
    expect(await deleteOldDesigns(sql, 90)).toBe(1);
    expect(await designData(sql, unused)).toBeNull();
    expect(await designData(sql, used)).toEqual(design.data);
  });
});
