import { checkFullName, postJson, type Fetch, type ProviderId } from './types.ts';

/**
 * What a job needs from the code host: a URL git can clone and push with, the pull request, and links to
 * files. The same shape as `GitProvider` in `@uim/core` (kept structural so this package does not depend on
 * the engine).
 */
export interface RepoGit {
  readonly id: string;
  /** Holds the token: never log it, never write it into a folder a job box can see. */
  remoteUrl(repo: string): Promise<string>;
  openPullRequest(pr: {
    repo: string;
    source: string;
    target: string;
    title: string;
    body: string;
  }): Promise<{ url: string }>;
  fileUrl(repo: string, branch: string, path: string): string;
}

/** Each path segment encoded, the slashes kept (branch names like `ui-machine/reports` have them). */
const segments = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/** GitHub with the requester's own GitHub App user token (needs Contents and Pull requests: write). */
export function githubGit(token: string, fetchFn: Fetch = fetch): RepoGit {
  return {
    id: 'github',
    async remoteUrl(repo) {
      return `https://x-access-token:${encodeURIComponent(token)}@github.com/${checkFullName(repo)}.git`;
    },
    async openPullRequest(pr) {
      const made = await postJson<{ html_url: string }>(
        fetchFn,
        'github',
        `https://api.github.com/repos/${checkFullName(pr.repo)}/pulls`,
        token,
        { title: pr.title, head: pr.source, base: pr.target, body: pr.body },
        { 'x-github-api-version': '2022-11-28' },
      );
      return { url: made.html_url };
    },
    fileUrl(repo, branch, path) {
      // `raw/` serves the image itself to anyone signed in who can read the repo.
      return `https://github.com/${checkFullName(repo)}/raw/${segments(branch)}/${segments(path)}`;
    },
  };
}

/** Bitbucket Cloud with the requester's own OAuth token (needs Repositories and Pull requests: write). */
export function bitbucketGit(token: string, fetchFn: Fetch = fetch): RepoGit {
  return {
    id: 'bitbucket',
    async remoteUrl(repo) {
      return `https://x-token-auth:${encodeURIComponent(token)}@bitbucket.org/${checkFullName(repo)}.git`;
    },
    async openPullRequest(pr) {
      const made = await postJson<{ links: { html: { href: string } } }>(
        fetchFn,
        'bitbucket',
        `https://api.bitbucket.org/2.0/repositories/${checkFullName(pr.repo)}/pullrequests`,
        token,
        {
          title: pr.title,
          description: pr.body,
          source: { branch: { name: pr.source } },
          destination: { branch: { name: pr.target } },
          close_source_branch: false,
        },
      );
      return { url: made.links.html.href };
    },
    fileUrl(repo, branch, path) {
      return `https://bitbucket.org/${checkFullName(repo)}/raw/${segments(branch)}/${segments(path)}`;
    },
  };
}

export function repoGit(provider: ProviderId, token: string, fetchFn: Fetch = fetch): RepoGit {
  return provider === 'github' ? githubGit(token, fetchFn) : bitbucketGit(token, fetchFn);
}
