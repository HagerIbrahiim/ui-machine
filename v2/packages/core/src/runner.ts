import { join } from 'node:path';
import { loadProjectSettings, type ProjectSettings } from './config.ts';
import { CancelledError, StopError, UsageLimitError } from './errors.ts';
import { forbiddenChanges } from './forbidden.ts';
import { faultsOf } from './gate.ts';
import { figmaFileKey, guessLocale, slug, validateFrames } from './frames.ts';
import {
  addsClaudeLogin,
  changedPaths,
  cloneBranch,
  excludeLocally,
  git,
  pushFilesToBranch,
  renewCredentials,
  restoreFiles,
  saveFiles,
} from './git.ts';
import type { Logger } from './logger.ts';
import { changedStates, keepPictures, putPicturesBack } from './pictures.ts';
import { buildCleanUpPrompt, buildFixPrompt, buildPrompt } from './prompt.ts';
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
  ProjectSecrets,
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
  /** The project's build values. */
  secrets: ProjectSecrets;
  claude: ClaudeAuth;
  log: Logger;
  /** Where this job's folder is created: `<jobsRoot>/<job id>/`. */
  jobsRoot: string;
  /** Aborted to cancel the job (a user, or the time limit). Its reason is the message shown. */
  signal?: AbortSignal;
}

const MAX_TRIES_NOTE = 'up to 8 tries';
const count = (faults: readonly string[]) => (faults.length === 1 ? '1 fault' : `${faults.length} faults`);
/** How often a screen with faults is sent back to be fixed. */
const MAX_FIX_ROUNDS = 2;

/**
 * One job, start to end: clone → design → first build → Claude → final check → clean-up → branch + PR.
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
    if (!figmaFileKey(req.figmaUrl)) throw new StopError('the Figma link is not a Figma design link.');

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
      secrets: deps.secrets,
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
      if (first.kind === 'too-long') throw new StopError(first.log);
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
    const prompt = buildPrompt({
      screenName: req.screenName,
      notes: req.notes,
      project,
      settings,
      skills,
      stackInstructions: adapter.agentInstructions(project),
      forbidden,
    });
    const agent = await boxes.runAgent(prompt);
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
    if ((await changedPaths(repoDir, baseSha)).length === 0)
      throw new StopError(`Claude changed nothing (exit code ${agent.exitCode}).`);

    // 6. Measured again, without Claude, on the design data and measuring files the machine wrote.
    const running = boxes;
    const check = async () => {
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
      return running.render();
    };
    let final = await check();
    if (!final.ok) {
      log.info(final.log);
      throw new StopError(`the final check failed (${final.kind}).`);
    }

    // 7. A screen with faults goes back to be fixed, by a Claude that did not write it.
    let faults = faultsOf(final.states, final.review);
    let claudeEnded = false;
    for (let round = 1; faults.length > 0 && round <= MAX_FIX_ROUNDS; round++) {
      log.info(renderText(final, 'out'));
      step(`Claude is writing the UI: fixing ${count(faults)} (round ${round} of ${MAX_FIX_ROUNDS})`);
      const good = await saveFiles(repoDir);
      const goodScratch = await snapshotScratch(repoDir, adapter.scratchPaths);
      const fixer = await boxes.runAgent(buildFixPrompt(prompt, faults, decisions));
      if (fixer.costUsd !== null) costUsd = (costUsd ?? 0) + fixer.costUsd;
      const ended = fixer.usageLimited || fixer.loginRefused || /^\s*STOPPED:/i.test(fixer.finalMessage);
      const next = await check();
      const left = next.ok ? faultsOf(next.states, next.review) : null;
      if (next.ok && left && left.length <= faults.length) {
        final = next;
        faults = left;
        if (!ended) decisions = fixer.finalMessage;
      } else {
        // The round made it worse. Its pictures are drawn over the good ones, so draw those again.
        log.step(`the fix made it worse (${left ? `${count(left)}` : 'it does not build'}): going back`);
        await restoreFiles(repoDir, good);
        // The samples and the theme of the measuring go with the code they were written for.
        await restoreScratch(repoDir, adapter.scratchPaths, goodScratch);
        const again = await check();
        if (!again.ok) throw new StopError(`the final check failed (${again.kind}).`);
        final = again;
      }
      claudeEnded = ended;
      if (ended) break;
    }

    // 8. What was only there for the measuring goes out. Undone when a picture changed.
    const outDir = join(deps.jobsRoot, req.id, 'out');
    if (!claudeEnded) {
      step('cleaning up what was only there for the check');
      const measured = await saveFiles(repoDir);
      const measuredScratch = await snapshotScratch(repoDir, adapter.scratchPaths);
      const pictures = await keepPictures(outDir, final.states);
      const known = new Set(final.review);
      const cleaner = await boxes.runAgent(buildCleanUpPrompt(prompt, decisions));
      if (cleaner.costUsd !== null) costUsd = (costUsd ?? 0) + cleaner.costUsd;

      const whyNot = async (): Promise<string | null> => {
        if (cleaner.usageLimited || cleaner.loginRefused || cleaner.exitCode !== 0 || /^\s*STOPPED:/i.test(cleaner.finalMessage))
          return 'Claude did not finish it';
        if ((await saveFiles(repoDir)) === measured) return null;
        const after = await check();
        if (!after.ok) return `the screen cannot be drawn any more (${after.kind})`;
        const added = (after.review ?? []).filter((f) => !known.has(f));
        if (added.length > 0) return `the code check found something new: ${added[0]}`;
        const other = await changedStates(outDir, pictures, after.states);
        return other.length > 0 ? `the picture changed in ${other.join(', ')}` : null;
      };
      // The screen is finished without this step, so a clean-up that goes wrong never stops the job.
      const undo = await whyNot().catch((e: unknown) => {
        if (e instanceof StopError) return e.reason;
        throw e;
      });
      if (undo) {
        log.step(`the clean-up was undone: ${undo}`);
        await restoreFiles(repoDir, measured);
        await restoreScratch(repoDir, adapter.scratchPaths, measuredScratch);
      } else decisions = cleaner.finalMessage;
      // The pull request shows the pictures that were measured.
      await putPicturesBack(outDir, pictures);
    }
    const changed = await changedPaths(repoDir, baseSha);
    states = final.states;
    log.info(renderText(final, 'out'));
    const warnings = (await adapter.warnings?.(project)) ?? [];
    for (const w of warnings) log.step(`WARNING: ${w}`);

    // 9. Nothing forbidden, then branch, pictures and PR.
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
    const pushTo = await deps.git.remoteUrl(req.repo);
    renewCredentials(repoDir, pushTo);
    await git(repoDir, ['push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`]);

    const pictures = states.flatMap((s) => (s.sideBySidePng ? [s.sideBySidePng] : []));
    if (pictures.length > 0) {
      await pushFilesToBranch({
        remote: pushTo,
        branch: REPORTS_BRANCH,
        prefix: req.id,
        files: pictures.map((p) => ({ from: join(outDir, p), to: p })),
        message: `Report pictures: ${req.screenName} (${req.id})`,
      });
    }
    const result =
      faults.length > 0
        ? `❌ not finished, ${count(faults)} left`
        : states.every((s) => s.verdict === 'pass')
          ? '✅ matches Figma'
          : '✅ built, only small differences left';
    const pr = await deps.git.openPullRequest({
      repo: req.repo,
      source: branch,
      target: into,
      title: `${faults.length > 0 ? '[Not finished] ' : ''}UI: ${req.screenName}`,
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
        faults,
      }),
    });
    log.step(`pull request ready: ${pr.url}`);
    if (faults.length > 0) {
      const reason = `not finished: ${count(faults)} left after fixing. First: ${faults[0]}`;
      log.step(`STOPPED: ${reason}`);
      return {
        status: 'stopped',
        reason,
        branch,
        prUrl: pr.url,
        states,
        decisions,
        costUsd,
        minutes: minutes(),
      };
    }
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
