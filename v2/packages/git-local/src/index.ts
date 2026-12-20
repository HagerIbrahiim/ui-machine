import { mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { GitProvider } from '@uim/core';

/**
 * A GitProvider for a bare repo on disk (the POC's test copy). Phase 1 only:
 * pull requests are written as Markdown files, because a bare repo has no PRs.
 */
export class LocalGitProvider implements GitProvider {
  readonly id = 'local';

  constructor(private readonly prDir: string) {}

  async remoteUrl(repo: string): Promise<string> {
    if (!isAbsolute(repo)) throw new Error(`local repos are given by absolute path, got "${repo}"`);
    return repo;
  }

  async openPullRequest(pr: {
    repo: string;
    source: string;
    target: string;
    title: string;
    body: string;
  }): Promise<{ url: string }> {
    await mkdir(this.prDir, { recursive: true });
    const file = join(this.prDir, `${pr.source.replace(/[^A-Za-z0-9._-]/g, '_')}.md`);
    await writeFile(file, `# ${pr.title}\n\n_${pr.source} → ${pr.target}_\n\n${pr.body}\n`);
    return { url: `file://${file}` };
  }

  fileUrl(repo: string, branch: string, path: string): string {
    return `file://${repo}?branch=${encodeURIComponent(branch)}&path=${encodeURIComponent(path)}`;
  }
}
