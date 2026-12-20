import { existsSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Adapter, ProjectInfo } from '@uim/core';

/**
 * A tiny adapter for core tests. It proves the core needs nothing from Android:
 * a repo is "fake" when it has a `fake-stack` file, and modules are its top-level folders.
 */
export function fakeAdapter(overrides: Partial<Adapter> = {}): Adapter & { prepared: ProjectInfo[] } {
  const prepared: ProjectInfo[] = [];
  return {
    id: 'fake',
    buildImage: 'uim-fake-build',
    forbiddenDefaults: ['build-config/**'],
    scratchPaths: ['/design/'],
    prepared,
    async detect(repoDir) {
      return existsSync(join(repoDir, 'fake-stack'));
    },
    async listModules(repoDir) {
      return (await readdir(repoDir, { withFileTypes: true }))
        .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'design')
        .map((d) => d.name);
    },
    defaultModule: (modules) => modules[0],
    async prepare(project) {
      prepared.push(project);
      await mkdir(join(project.repoDir, 'design', 'render'), { recursive: true });
      await writeFile(
        join(project.repoDir, 'design', 'render', 'states.txt'),
        project.frames.map((f) => f.state).join('\n'),
      );
    },
    agentInstructions: () => 'Write plain text files.',
    looksLikeMissingSecrets: (log) => log.includes('401 Unauthorized'),
    ...overrides,
  };
}
