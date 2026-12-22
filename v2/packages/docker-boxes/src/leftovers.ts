import type Docker from 'dockerode';

/**
 * Removes what an earlier try of the same job left behind. A try that ends normally removes its own boxes, but
 * when Docker or the PC stops in the middle, they stay, and the next try cannot reuse their names.
 */
export async function removeLeftovers(docker: Docker, jobId: string): Promise<void> {
  const filters = { label: [`uim.job=${jobId}`] };
  for (const { Id } of await docker.listContainers({ all: true, filters }))
    await docker.getContainer(Id).remove({ force: true });
  for (const { Id } of await docker.listNetworks({ filters })) {
    const network = docker.getNetwork(Id);
    // The proxy and the worker outlive the job. Docker keeps a network while anything is still on it.
    const { Containers } = (await network.inspect()) as { Containers?: Record<string, unknown> };
    for (const container of Object.keys(Containers ?? {}))
      await network.disconnect({ Container: container, Force: true });
    await network.remove();
  }
}
