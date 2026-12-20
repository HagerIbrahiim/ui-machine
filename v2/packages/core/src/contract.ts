/**
 * Paths inside the job boxes. Fixed, so prompts and adapters can name them.
 * The agent box sees the repo read-write and the job's outputs read-only; it never sees the build box's copy.
 */
export const AGENT_REPO_DIR = '/work/repo';
export const AGENT_OUT_DIR = '/work/out';

/** Inside the build box. */
export const BUILD_SHARED_REPO_DIR = '/shared/repo';
export const BUILD_PRIVATE_REPO_DIR = '/build/repo';
export const BUILD_OUT_DIR = '/job/out';
export const BUILD_SERVER_PORT = 7070;

/** Runs inside the build box. Every adapter implements one. */
export interface BuildRunner {
  firstBuild(): Promise<import('./types.ts').RenderOutcome>;
  render(): Promise<import('./types.ts').RenderOutcome>;
}
