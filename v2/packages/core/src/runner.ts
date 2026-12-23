import { join } from 'node:path';
import { loadProjectSettings, type ProjectSettings } from './config.ts';
import { CancelledError, StopError, UsageLimitError } from './errors.ts';
import { forbiddenChanges } from './forbidden.ts';
import { figmaFileKey, guessLocale, slug, validateFrames } from './frames.ts';
import { addsClaudeLogin, changedPaths, cloneBranch, excludeLocally, git, pushFilesToBranch } from './git.ts';
import type { Logger } from './logger.ts';
import { buildPrompt } from './prompt.ts';
import { pullRequestBody, renderText } from './report.ts';
import { restoreScratch, snapshotScratch } from './scratch.ts';
import { findProjectSkills } from './skills.ts';
import type {
  Adapter,
  ClaudeAuth,
  DesignSource,
  GitProvider,
  JobBoxes,
  JobRequest,
  JobResult,
  ProjectInfo,
  RenderOutcome,
  Sandbox,
  SecretsBox,
  StateMeasure,
} from './types.ts';

export const REPORTS_BRANCH = 'ui-machine/reports';
/** Never changed by the agent, whatever the project says. */
export const ALWAYS_FORBIDDEN = ['.ui-machine/**', '.git/**', '.github/**', 'bitbucket-pipelines.yml'];

export interface RunnerDeps {
  git: GitProvider;
  design: DesignSource;
  adapters: readonly Adapter[];
  sandbox: Sandbox;
  secrets: SecretsBox;
  claude: ClaudeAuth;
  log: Logger;
  /** Where this job's folder is created: `<jobsRoot>/<job id>/`. */
  jobsRoot: string;
  /** The Figma file the design source has open (shared machine account). */
  openFigmaFileKey?: () => Promise<string | null>;
  /** Aborted to cancel the job (a user, or the time limit). Its reason is the message shown. */
  signal?: AbortSignal;
}

const MAX_TRIES_NOTE = 'up to 8 tries';

/**
 * One job, start to end: clone → design → first build → Claude → final check → branch + PR.
 * A StopError ends it with a clear reason. A UsageLimitError is passed up so the queue can pause.
 */
export async function runJob(req: JobRequest, deps: RunnerDeps): Promise<JobResult> {
  const started = Date.now();
  const minutes = () => Math.round((Date.now() - started) / 60000);
  const { log } = deps;
  let boxes: JobBoxes | null = null;
  let states: StateMeasure[] = [];
  let decisions = '';
  let costUsd: number | null = null;
  const { signal } = deps;
  const cancelled = () => new CancelledError(String(signal?.reason ?? 'cancelled'));
  /** A new step starts only if the job was not cancelled. */
  const step = (name: string) => {
    if (signal?.aborted) throw cancelled();
    log.step(name);
  };
  // Cancelling stops the job's containers at once, whatever step is running.
  const onAbort = () => void boxes?.dispose();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    step('started');
    const frames = validateFrames(req.frames);
    const wanted = figmaFileKey(req.figmaUrl);
    if (!wanted) throw new StopError('the Figma link is not a Figma design link.');
    if (deps.openFigmaFileKey) {
      const open = await deps.openFigmaFileKey().catch((e: Error) => {
        throw new StopError(
          `the Figma box cannot be reached (${e.message}). Ask the machine's admin to check it.`,
        );
      });
      if (open !== null && open !== wanted) {
        throw new StopError('this link is from another Figma file than the one the machine has open.');
      }
    }

    // 1. A fresh folder and a clone of only the branch we need.
    const repoDir = join(deps.jobsRoot, req.id, 'repo');
    const remote = await deps.git.remoteUrl(req.repo);
    const startBranch = req.target.kind === 'new-branch' ? req.target.base : req.target.branch;
    step(`cloning ${req.repo} (${startBranch})`);
    await cloneBranch(remote, startBranch, repoDir);
    const baseSha = await git(repoDir, ['rev-parse', 'HEAD']);

    // 2. Project settings and the adapter.
    const settings = await loadProjectSettings(repoDir);
    const adapter = await pickAdapter(deps.adapters, settings, repoDir);
    log.info(`stack: ${adapter.id}`);
    const skills = await findProjectSkills(repoDir, adapter.skillTopic, settings.config.skills);
    log.step(
      `skills Claude gets in full: ${skills.included.map((s) => s.name).join(', ') || 'none'}` +
        (skills.mustLoad.length > 0 ? ` · told to load: ${skills.mustLoad.join(', ')}` : '') +
        (skills.others.length > 0 ? ` · its choice: ${skills.others.join(', ')}` : ''),
    );
    const modules = await adapter.listModules(repoDir);
    const module = req.module ?? settings.config.defaultModule ?? adapter.defaultModule(modules);
    if (!module || !modules.includes(module)) {
      throw new StopError(
        `module "${module ?? '(none)'}" does not exist. Modules: ${modules.join(', ') || 'none found'}.`,
      );
    }
    await excludeLocally(repoDir, adapter.scratchPaths);

    // 3. Design.
    step('getting the design from Figma');
    const exported = await deps.design.exportFrames({
      figmaUrl: req.figmaUrl,
      nodeIds: frames.map((f) => f.nodeId),
      repoDir,
    });
    const project: ProjectInfo = {
      repoDir,
      module,
      locale:
        settings.config.locale ??
        (await guessLocale(
          repoDir,
          exported.map((e) => e.screenFile),
        )),
      testTask: settings.config.testTask ?? null,
      theme: settings.config.theme ?? null,
      avoid: settings.config.avoid,
      frames: frames.map((f) => {
        const e = exported.find((x) => x.nodeId === f.nodeId);
        if (!e) throw new StopError(`Figma gave no data for frame ${f.nodeId}.`);
        return { ...f, ...e };
      }),
    };
    await adapter.prepare(project);
    // The design data and measuring files as the machine wrote them, kept where Claude cannot reach.
    const scratch = await snapshotScratch(repoDir, adapter.scratchPaths);

    // 4. The project must build before any change.
    boxes = await deps.sandbox.start({
      jobId: req.id,
      adapter,
      project,
      secrets: await deps.secrets.forProject(req.repo),
      claudeEnv: await deps.claude.env(),
      claudeVolume: deps.claude.volume,
    });
    step('first build (the project must build before any change)');
    const first = await boxes.firstBuild();
    if (!first.ok) {
      log.info(first.log);
      if (adapter.looksLikeMissingSecrets(first.log)) {
        throw new StopError(
          'the build could not download private libraries. Ask your team lead to add build secrets for this project.',
        );
      }
      throw new StopError(
        first.kind === 'build-failed'
          ? 'the project does not build before any change.'
          : `the project builds, but the machine's own drawing or measuring step failed before any change (${first.kind}). This is a machine problem, not a problem in the project.`,
      );
    }

    // 5. Claude writes the code.
    const forbidden = [
      ...ALWAYS_FORBIDDEN,
      ...adapter.forbiddenDefaults,
      ...(settings.config.forbidden ?? []),
    ];
    step(`Claude is writing the UI (${MAX_TRIES_NOTE})`);
    const agent = await boxes.runAgent(
      buildPrompt({
        screenName: req.screenName,
        notes: req.notes,
        project,
        settings,
        skills,
        stackInstructions: adapter.agentInstructions(project),
        forbidden,
      }),
    );
    costUsd = agent.costUsd;
    decisions = agent.finalMessage;
    if (agent.loginRefused) {
      await deps.claude.refused?.();
      throw new StopError(
        'Claude refused the login. Connect Claude again on the Accounts page, then run again.',
      );
    }
    if (agent.usageLimited) throw new UsageLimitError(agent.finalMessage.slice(0, 200));
    if (/^\s*STOPPED:/i.test(agent.finalMessage)) {
      throw new StopError(
        `Claude stopped: ${agent.finalMessage.replace(/^\s*STOPPED:\s*/i, '').split('\n')[0]}`,
      );
    }
    const changed = await changedPaths(repoDir, baseSha);
    if (changed.length === 0) throw new StopError(`Claude changed nothing (exit code ${agent.exitCode}).`);

    // 6. Measured again, without Claude, on the design data and measuring files the machine wrote.
    step('checking the result again without Claude');
    const restored = await restoreScratch(
      repoDir,
      adapter.scratchPaths,
      scratch,
      adapter.agentEditable,
      adapter.checkAgentEdit?.bind(adapter),
    );
    if (restored.refused) throw new StopError(restored.refused);
    if (restored.putBack.length > 0) {
      log.step(
        `WARNING: Claude changed the machine's measuring files; they were put back before the check: ${restored.putBack.join(', ')}`,
      );
    }
    const final = await boxes.render();
    if (!final.ok) {
      log.info(final.log);
      throw new StopError(`the final check failed (${final.kind}).`);
    }
    states = final.states;
    log.info(renderText(final, 'out'));
    const warnings = (await adapter.warnings?.(project)) ?? [];
    for (const w of warnings) log.step(`WARNING: ${w}`);

    // 7. Nothing forbidden, then branch, pictures and PR.
    const bad = forbiddenChanges(changed, forbidden);
    if (bad.length > 0)
      throw new StopError(`the change touches files the machine must not change: ${bad.join(', ')}`);

    const branch = `ui-machine/${slug(req.screenName)}-${req.id.slice(-6)}`;
    const into = startBranch;
    step(`pushing branch ${branch}`);
    await git(repoDir, ['checkout', '--quiet', '-b', branch]);
    await git(repoDir, ['add', '--all']);
    await git(repoDir, [
      'commit',
      '--quiet',
      '-m',
      `UI: ${req.screenName} (from Figma)`,
      '-m',
      `Built by UI Machine for ${req.requester}.`,
    ]);
    // Claude can read its own login, so nothing it wrote leaves before this check.
    if (await addsClaudeLogin(repoDir, baseSha))
      throw new StopError('the change contains a Claude login or key, so nothing was pushed.');
    await git(repoDir, ['push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`]);

    const outDir = join(deps.jobsRoot, req.id, 'out');
    const pictures = states.flatMap((s) => (s.sideBySidePng ? [s.sideBySidePng] : []));
    if (pictures.length > 0) {
      await pushFilesToBranch({
        remote,
        branch: REPORTS_BRANCH,
        prefix: req.id,
        files: pictures.map((p) => ({ from: join(outDir, p), to: p })),
        message: `Report pictures: ${req.screenName} (${req.id})`,
      });
    }
    const result = states.every((s) => s.verdict === 'pass')
      ? '✅ matches Figma'
      : '⚠️ built, differences left';
    const pr = await deps.git.openPullRequest({
      repo: req.repo,
      source: branch,
      target: into,
      title: `UI: ${req.screenName}`,
      body: pullRequestBody({
        screenName: req.screenName,
        figmaUrl: req.figmaUrl,
        result,
        states,
        pictureUrl: (p) => deps.git.fileUrl(req.repo, REPORTS_BRANCH, `${req.id}/${p}`),
        claudeMessage: decisions,
        minutes: minutes(),
        costUsd,
        warnings,
        review: final.review,
      }),
    });
    log.step(`pull request ready: ${pr.url}`);
    return { status: 'done', branch, prUrl: pr.url, states, decisions, costUsd, minutes: minutes() };
  } catch (e) {
    // Whatever failed while the job was being cancelled failed because of the cancel.
    if (signal?.aborted && !(e instanceof CancelledError)) throw cancelled();
    if (e instanceof StopError) {
      log.step(`STOPPED: ${e.reason}`);
      return { status: 'stopped', reason: e.reason, states, decisions, costUsd, minutes: minutes() };
    }
    throw e;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (boxes) await boxes.dispose();
  }
}

async function pickAdapter(
  adapters: readonly Adapter[],
  settings: ProjectSettings,
  repoDir: string,
): Promise<Adapter> {
  const named = settings.config.stack;
  if (named) {
    const a = adapters.find((x) => x.id === named);
    if (!a)
      throw new StopError(
        `stack "${named}" is not supported. Supported: ${adapters.map((x) => x.id).join(', ')}.`,
      );
    return a;
  }
  for (const a of adapters) if (await a.detect(repoDir)) return a;
  throw new StopError(
    `could not tell which UI stack this repo uses. Supported: ${adapters.map((x) => x.id).join(', ')}.`,
  );
}

export type { RenderOutcome };
