/**
 * The shapes shared by the whole machine, and the interfaces ("seams") that keep the core
 * free of any provider, design tool or UI stack. Nothing here knows about Android.
 */

/** One Figma frame the user picked, and the state name they gave it. */
export interface StateFrame {
  nodeId: string;
  state: string;
  isDefault: boolean;
}

/** Where the code goes: a new branch from a base, or a developer's own existing branch. */
export type Target = { kind: 'new-branch'; base: string } | { kind: 'existing-branch'; branch: string };

export interface JobRequest {
  id: string;
  /** Provider-specific repo id, e.g. "trianglz/mobil_care" or a local path. */
  repo: string;
  requester: string;
  target: Target;
  figmaUrl: string;
  frames: StateFrame[];
  screenName: string;
  module?: string;
  notes?: string;
}

// ---------------------------------------------------------------- git providers

export interface PullRequestInput {
  repo: string;
  source: string;
  target: string;
  title: string;
  body: string;
}

export interface GitProvider {
  readonly id: string;
  /** A URL git can clone and push with. It may hold a token: never log it. */
  remoteUrl(repo: string): Promise<string>;
  openPullRequest(pr: PullRequestInput): Promise<{ url: string }>;
  /** A link to a file on a branch, for pictures in the PR description. */
  fileUrl(repo: string, branch: string, path: string): string;
}

// ---------------------------------------------------------------- design source

export interface ExportedFrame {
  nodeId: string;
  /** Design Twin screen JSON, relative to the repo root. */
  screenFile: string;
  /** Figma's own picture of the frame, relative to the repo root, if Figma gave one. */
  referencePng: string | null;
}

export interface DesignSource {
  /** Exports the frames into `<repoDir>/design/` (Design Twin layout). */
  exportFrames(req: { figmaUrl: string; nodeIds: string[]; repoDir: string }): Promise<ExportedFrame[]>;
}

// ---------------------------------------------------------------- measurements (same for every adapter)

export type Severity = 'high' | 'medium' | 'low';

export interface Delta {
  severity: Severity;
  nodeId: string;
  name?: string;
  field: string;
  expected: unknown;
  actual: unknown;
}

export interface StateMeasure {
  state: string;
  nodeId: string;
  verdict: 'pass' | 'fail';
  headline: string;
  deltas: Delta[];
  /** Layers of the design nothing was measured for. They can only be judged in the picture. */
  notMeasured?: string[];
  /** How many visible layers the design has, without those the phone draws. */
  layers?: number;
  /** Relative to the job's output folder. */
  renderPng: string | null;
  sideBySidePng: string | null;
}

export type RenderOutcome =
  | {
      ok: true;
      states: StateMeasure[];
      log: string;
      /** Clear mistakes in the new code, found by the adapter without Claude. Shown to Claude and in the PR. */
      review?: string[];
      /** How to fix something this render showed. Only for Claude. */
      tips?: string[];
    }
  | { ok: false; kind: 'build-failed' | 'draw-failed' | 'compare-failed' | 'too-long'; log: string };

// ---------------------------------------------------------------- adapters

export interface ProjectInfo {
  repoDir: string;
  module: string;
  frames: Array<StateFrame & ExportedFrame>;
  locale: string | null;
  testTask: string | null;
  theme: string | null;
  /** Text the team does not want in new code (`avoid:` in the project's config). */
  avoid?: Array<{ text: string; use: string }>;
}

export interface Adapter {
  /** Matches `stack:` in `.ui-machine/config.yaml`, e.g. "android-compose". */
  readonly id: string;
  /** Docker image of the build box. */
  readonly buildImage: string;
  /** Paths the agent must never change, on top of the project's own list. */
  readonly forbiddenDefaults: readonly string[];
  /** Tells from a skill's name and description that it is about this UI stack. Never a project's own name. */
  readonly skillTopic?: RegExp;
  detect(repoDir: string): Promise<boolean>;
  listModules(repoDir: string): Promise<string[]>;
  defaultModule(modules: string[]): string | undefined;
  /** Writes the stack-specific render files (never committed) for every state. */
  prepare(project: ProjectInfo): Promise<void>;
  /** Stack-specific part of Claude's instructions. */
  agentInstructions(project: ProjectInfo): string;
  /** Paths written by `prepare` and by the design export, kept out of commits. */
  readonly scratchPaths: readonly string[];
  /**
   * Scratch files Claude is told to edit (e.g. the theme it draws the screen with). Every other file in the
   * scratch folders is put back as it was before Claude, so Claude cannot change the design data or how the
   * screen is measured.
   */
  readonly agentEditable?: readonly string[];
  /** Why Claude's edit to an `agentEditable` file is not allowed, or null when it is. */
  checkAgentEdit?(path: string, before: string, after: string): string | null;
  /** True when a failed build looks like a refused download of private libraries. */
  looksLikeMissingSecrets(buildLog: string): boolean;
  /** Checks after Claude's work that the PR must show at the top (e.g. the app's theme was not used). */
  warnings?(project: ProjectInfo): Promise<string[]>;
}

// ---------------------------------------------------------------- job boxes

export interface AgentResult {
  exitCode: number;
  finalMessage: string;
  costUsd: number | null;
  usageLimited: boolean;
  /** Claude did not accept the login: missing, expired or withdrawn. */
  loginRefused: boolean;
}

export interface JobBoxes {
  firstBuild(): Promise<RenderOutcome>;
  /** Final measurement of every state, without Claude. */
  render(): Promise<RenderOutcome>;
  runAgent(prompt: string): Promise<AgentResult>;
  dispose(): Promise<void>;
}

export interface Sandbox {
  start(opts: {
    jobId: string;
    adapter: Adapter;
    project: ProjectInfo;
    secrets: ProjectSecrets;
    claudeEnv: Record<string, string>;
    /** Volume with the requester's own Claude login. */
    claudeVolume?: string;
  }): Promise<JobBoxes>;
}

// ---------------------------------------------------------------- secrets and Claude

/**
 * A project's build values. `env` goes to the build box only, never to the agent box.
 * `masked` lists the names whose values are hidden in every log: real secrets. A plain value such as a
 * username is used but not masked, or common words in the code would vanish from the logs.
 */
export interface ProjectSecrets {
  env: Record<string, string>;
  masked: string[];
}

export interface SecretsBox {
  forProject(repo: string): Promise<ProjectSecrets>;
}

/** The values to mask in logs. */
export function maskedValues(s: ProjectSecrets): string[] {
  return s.masked.map((n) => s.env[n]).filter((v): v is string => !!v);
}

export interface ClaudeAuth {
  /** Environment for the agent box to log in to Claude. */
  env(): Promise<Record<string, string>>;
  /** Volume with a person's own login, instead of a token in `env`. */
  volume?: string;
  /** Told when Claude refuses this login. */
  refused?(): Promise<void>;
}

// ---------------------------------------------------------------- results

export interface JobResult {
  status: 'done' | 'stopped';
  reason?: string;
  branch?: string;
  prUrl?: string;
  states: StateMeasure[];
  decisions: string;
  costUsd: number | null;
  minutes: number;
}
