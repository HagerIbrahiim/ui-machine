import type Docker from 'dockerode';
import { describe, expect, it } from 'vitest';
import { removeLeftovers } from '../src/leftovers.ts';

/** Just enough of Docker: like the real one, it refuses to remove a network that is still in use. */
function fakeDocker() {
  const boxes = new Map([
    ['box-1', 'job-1'],
    ['box-2', 'job-2'],
  ]);
  const networks = new Map([
    ['net-1', { job: 'job-1', members: new Set(['egress']) }],
    ['net-2', { job: 'job-2', members: new Set(['egress']) }],
  ]);
  type Query = { filters: { label: string[] } };
  const wanted = (job: string, q: Query) => q.filters.label.includes(`uim.job=${job}`);
  const docker = {
    listContainers: async (q: Query) => [...boxes].filter(([, j]) => wanted(j, q)).map(([Id]) => ({ Id })),
    getContainer: (id: string) => ({ remove: async () => void boxes.delete(id) }),
    listNetworks: async (q: Query) =>
      [...networks].filter(([, n]) => wanted(n.job, q)).map(([Id]) => ({ Id })),
    getNetwork: (id: string) => {
      const { members } = networks.get(id)!;
      return {
        inspect: async () => ({ Containers: Object.fromEntries([...members].map((m) => [m, {}])) }),
        disconnect: async (o: { Container: string }) => void members.delete(o.Container),
        remove: async () => {
          if (members.size) throw new Error('network has active endpoints');
          networks.delete(id);
        },
      };
    },
  };
  return { docker: docker as unknown as Docker, boxes, networks };
}

describe('removeLeftovers', () => {
  it("removes the job's old boxes and network, and leaves other jobs alone", async () => {
    const { docker, boxes, networks } = fakeDocker();
    await removeLeftovers(docker, 'job-1');
    expect([...boxes.keys()]).toEqual(['box-2']);
    expect([...networks.keys()]).toEqual(['net-2']);
  });

  it('does nothing on a first try', async () => {
    const { docker, boxes, networks } = fakeDocker();
    await removeLeftovers(docker, 'job-3');
    expect([boxes.size, networks.size]).toEqual([2, 2]);
  });
});
