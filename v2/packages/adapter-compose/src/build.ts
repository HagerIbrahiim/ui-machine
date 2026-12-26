/**
 * The Compose adapter's build side. Runs inside the build box, which holds the project's secrets.
 * It works on a private copy of the repo, so build outputs (which can hold secrets, e.g. BuildConfig)
 * never reach the agent box.
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import {
  BUILD_OUT_DIR,
  BUILD_PRIVATE_REPO_DIR,
  BUILD_SHARED_REPO_DIR,
  sideBySide,
  type BuildRunner,
  type Delta,
  type RenderOutcome,
  type StateMeasure,
} from '@uim/core';
import {
  builtPhoneChrome,
  fontDeltas,
  iconSizeDeltas,
  textFitDeltas,
  rawToMeasured,
  type Expected,
  type RawDump,
  type Screen,
  type ScreenNode,
} from './raw-to-measured.ts';
import { appHasFonts } from './app-fonts.ts';
import { matchPlaces, placeDeltas, visibleLayers } from './match-places.ts';
import { withPictures } from './one-picture.ts';
import { matchTexts, textDeltas } from './match-texts.ts';
import { designIds, LAYERS_FILE, parseLayerTags, uselessTags, withFigmaIds, type LayerTags } from './layer-tags.ts';
import { listGradleModules } from './gradle.ts';
import { appNames, evenSize, type AppNames } from './app-names.ts';
import { findAppTheme, themeProblem, type AppTheme } from './app-theme.ts';
import { codeFindings } from './code-check.ts';
import { RENDER_DIR, type RenderJob } from './render-files.ts';
import { readSources, stripComments, type SourceFile } from './sources.ts';

export interface ComposeBuildOptions {
  sharedRepo?: string;
  privateRepo?: string;
  outDir?: string;
  /** Private to the build box: the Gradle log can show secrets, so it never goes to the shared output. */
  logDir?: string;
  harnessDir?: string;
  pluginDir?: string;
  /** Where JDKs are installed; the newest one draws the screen. */
  jvmDir?: string;
  /** Runs a command; replaced in tests. Resolves with the exit code and the combined output. */
  exec?: (
    cmd: string,
    args: string[],
    opts: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs?: number },
  ) => Promise<{ code: number; output: string }>;
}

/** Told only when a text comes out taller than in Figma: most screens never need it. */
export const LINE_HEIGHT_TIP =
  'A text is taller than the line height Figma gives it, because a font can be taller than its line. For these texts ' +
  '(not for texts whose line height is `auto` in Figma) set `lineHeight` together with ' +
  '`lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.Both, ' +
  "LineHeightStyle.Mode.Tight)`, once, in the app's text styles. If the repo's Compose has no `Mode.Tight` (it came with Compose " +
  'BOM 2026.05), no line style makes a line shorter than its font. Then write one shared text part that reports the height ' +
  '`lineCount × lineHeight` with `Modifier.layout` and centres the letters in it (measure with no maximum height, so nothing ' +
  'is cut and longer texts still grow), and use it for these texts. No numbers of its own per text.';

const RENDER_TEST = 'uimachine.render.UiRenderTest';

/** One Gradle run. A build this long hangs; without a limit nothing would ever end it. */
const BUILD_LIMIT_MS = 60 * 60 * 1000;
/** What `timeout` answers too. */
const TIMED_OUT = 124;

function defaultExec(cmd: string, args: string[], opts: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs?: number }) {
  return new Promise<{ code: number; output: string }>((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (c: Buffer) => chunks.push(c));
    child.stderr.on('data', (c: Buffer) => chunks.push(c));
    child.on('error', reject);
    let late = false;
    const timer = opts.timeoutMs && setTimeout(() => ((late = true), child.kill('SIGKILL')), opts.timeoutMs);
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: late ? TIMED_OUT : (code ?? 1), output: Buffer.concat(chunks).toString('utf8') });
    });
  });
}

/** The lines of a Gradle log that say what went wrong. */
export function gradleErrors(log: string): string {
  const lines = log.split('\n');
  const picked = lines
    .filter((l) => /^e: |error:|FAILED|Caused by|Could not|Received status code/.test(l))
    .slice(0, 40);
  const what = lines.findIndex((l) => l.includes('What went wrong'));
  if (what >= 0) picked.push(...lines.slice(what, what + 8));
  return picked.join('\n');
}

/** Picks the unit-test task: testDebugUnitTest, else the first flavoured debug one (e.g. testStgDebugUnitTest). */
export function pickTestTask(tasksOutput: string): string | null {
  const tasks = [...tasksOutput.matchAll(/^(test\w*DebugUnitTest)\b/gm)].map((m) => m[1]!);
  return tasks.includes('testDebugUnitTest') ? 'testDebugUnitTest' : (tasks[0] ?? null);
}

/** The task that compiles a module's app code in the variant the screen is drawn in: compileStgDebugKotlin, or a plain Kotlin one. */
export function pickCompileTask(tasksOutput: string, testTask: string): string | null {
  const tasks = [...tasksOutput.matchAll(/^(compile\w*Kotlin)\b/gm)].map((m) => m[1]!);
  const same = testTask.replace(/^test(\w*)UnitTest$/, 'compile$1Kotlin');
  return [same, 'compileDebugKotlin'].find((t) => tasks.includes(t)) ?? tasks.find((t) => /DebugKotlin$/.test(t)) ?? tasks.find((t) => t === 'compileKotlin') ?? null;
}

/** The module a file is in: the one with the longest path around it. */
export function moduleOfFile(file: string, modules: readonly string[]): string | null {
  const around = modules.filter((m) => file.startsWith(`${m.split(':').join('/')}/`));
  return around.sort((a, b) => b.length - a.length)[0] ?? null;
}

/** The `java` of the newest JDK in a folder like /usr/lib/jvm (java-21-openjdk-amd64, openjdk-17…). */
export function newestJava(jvmDir: string): string | null {
  if (!existsSync(jvmDir)) return null;
  const versions = readdirSync(jvmDir)
    .map((name) => ({ name, v: Number(/(?:java-(?:1\.)?|openjdk-)(\d+)/.exec(name)?.[1] ?? 0) }))
    .filter((x) => x.v > 0 && existsSync(join(jvmDir, x.name, 'bin', 'java')))
    .sort((a, b) => b.v - a.v);
  return versions[0] ? join(jvmDir, versions[0].name, 'bin', 'java') : null;
}

export function composeBuildRunner(o: ComposeBuildOptions = {}): BuildRunner {
  const shared = o.sharedRepo ?? BUILD_SHARED_REPO_DIR;
  const repo = o.privateRepo ?? BUILD_PRIVATE_REPO_DIR;
  const out = o.outDir ?? BUILD_OUT_DIR;
  const logDir = o.logDir ?? '/build';
  const harness = o.harnessDir ?? process.env.HARNESS_DIR ?? '/opt/uim/harness';
  const plugin = o.pluginDir ?? process.env.DESIGN_TWIN_DIR ?? '/opt/uim/design-twin';
  const exec = o.exec ?? defaultExec;
  // Robolectric needs a recent JDK to draw recent Android versions (SDK 36 needs Java 21).
  const renderJava = process.env.RENDER_JAVA ?? newestJava(o.jvmDir ?? '/usr/lib/jvm') ?? '';
  let testTask: string | null = null;
  let hasFonts: boolean | undefined;
  /** The app's code before Claude, and its names for sizes. Taken at the first build. */
  let before: { files: Map<string, string>; names: AppNames } | null = null;

  /** From layers.json, read again for every render. */
  let layerTags: LayerTags = {};
  /** What compiles each module. Asked once: Gradle needs a while to list its tasks. */
  const compileTasks = new Map<string, string | null>();

  const env = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({ ...process.env, ...extra });

  async function sync(): Promise<void> {
    await mkdir(repo, { recursive: true });
    const r = await exec(
      'rsync',
      [
        '-a',
        '--delete',
        '--exclude',
        'build/',
        '--exclude',
        '.gradle/',
        '--exclude',
        '/local.properties',
        '--exclude',
        '/design/verify/',
        `${shared}/`,
        `${repo}/`,
      ],
      { cwd: '/', env: env() },
    );
    if (r.code !== 0) throw new Error(`could not copy the repo: ${r.output.slice(0, 500)}`);
    // Only the SDK path. Secrets reach Gradle as environment variables, never as a file.
    await writeFile(
      join(repo, 'local.properties'),
      `sdk.dir=${process.env.ANDROID_HOME ?? '/opt/android-sdk'}\n`,
    );
  }

  async function job(): Promise<RenderJob> {
    return JSON.parse(await readFile(join(repo, RENDER_DIR, 'job.json'), 'utf8')) as RenderJob;
  }

  /** One Gradle command. One that takes too long is ended together with Gradle's daemon, which does the work and outlives it. */
  async function runGradle(args: string[], extra: Record<string, string> = {}): Promise<{ code: number; output: string }> {
    const r = await exec('bash', ['gradlew', ...args, '--console=plain'], { cwd: repo, env: env(extra), timeoutMs: BUILD_LIMIT_MS });
    if (r.code === TIMED_OUT) await exec('pkill', ['-9', '-f', 'GradleDaemon'], { cwd: '/', env: env() });
    return r;
  }

  async function gradle(
    j: RenderJob,
  ): Promise<{ ok: true } | { ok: false; kind: 'build-failed' | 'draw-failed' | 'too-long'; log: string }> {
    if (!testTask) testTask = j.testTask;
    if (!testTask) {
      const t = await runGradle(['-q', `:${j.module}:tasks`, '--all']);
      testTask = pickTestTask(t.output);
      if (!testTask)
        return {
          ok: false,
          kind: 'build-failed',
          log: `no debug unit-test task in :${j.module}\n${gradleErrors(t.output)}`,
        };
    }
    const rawDir = join(out, 'raw');
    await rm(rawDir, { recursive: true, force: true });
    // Last try's results stay in build/ (kept for speed): a failure file from then must never be read as this one.
    const results = join(repo, ...j.module.split(':'), 'build', 'test-results', testTask);
    await rm(results, { recursive: true, force: true });
    const r = await runGradle(
      ['-I', join(harness, 'ui.init.gradle'), `:${j.module}:${testTask}`, '--tests', RENDER_TEST, '--rerun', '--max-workers=2'],
      { UI_MODULE: j.module, RENDER_OUT: rawDir, HARNESS_DIR: harness, RENDER_LOCALE: j.locale ?? '', RENDER_JAVA: renderJava },
    );
    await mkdir(logDir, { recursive: true });
    await writeFile(join(logDir, 'gradle.log'), r.output);
    if (r.code === TIMED_OUT) {
      const minutes = BUILD_LIMIT_MS / 60_000;
      return { ok: false, kind: 'too-long', log: `one build took longer than ${minutes} minutes, so it was stopped.` };
    }
    const drawn = j.states.every((s) => existsSync(join(rawDir, `${s.key}.raw.json`)));
    if (r.code === 0 && drawn) return { ok: true };
    const xml = join(results, `TEST-${RENDER_TEST}.xml`);
    if (existsSync(xml)) {
      const text = await readFile(xml, 'utf8');
      const failure = /<failure[\s\S]{0,3000}/.exec(text)?.[0];
      if (failure)
        return {
          ok: false,
          kind: 'draw-failed',
          log: `The project builds, but the screen could not be drawn.\n${failure}`,
        };
    }
    return { ok: false, kind: 'build-failed', log: gradleErrors(r.output) || r.output.slice(-3000) };
  }

  async function verifyScreen(args: string[]): Promise<{ code: number; output: string }> {
    return exec(
      'bun',
      ['--no-install', '--no-env-file', join(plugin, 'scripts', 'verify-screen.js'), ...args],
      { cwd: repo, env: env() },
    );
  }

  async function measureState(s: RenderJob['states'][number]): Promise<StateMeasure> {
    const base = basename(s.screenFile, '.json');
    const expectedFile = join(repo, 'design', 'verify', `${base}.expected.json`);
    const expect = await verifyScreen(['--expect', s.screenFile]);
    if (expect.code !== 0 || !existsSync(expectedFile))
      throw new CompareError(`expectation for ${s.state}: ${expect.output.slice(0, 1500)}`);
    const expectedBytes = await readFile(expectedFile);
    const { screen, raw } = await drawnLayers(s);
    const measured = rawToMeasured({
      expected: JSON.parse(expectedBytes.toString('utf8')) as Expected,
      expectedBytes,
      screen,
      raw,
    });
    const measuredFile = join(repo, 'design', 'verify', `${base}.measured.json`);
    await writeFile(measuredFile, JSON.stringify(measured, null, 1));
    const compare = await verifyScreen(['--compare', expectedFile, measuredFile]);
    const reportFile = join(repo, 'design', 'verify', `${base}.report.json`);
    if (!existsSync(reportFile))
      throw new CompareError(`compare for ${s.state}: ${compare.output.slice(0, 1500)}`);
    const report = JSON.parse(await readFile(reportFile, 'utf8')) as {
      verdict: string;
      headline?: string;
      deltas?: Delta[];
    };

    const dir = join(out, s.key);
    await mkdir(dir, { recursive: true });
    await copyFile(join(out, 'raw', `${s.key}.render.png`), join(dir, 'app.png'));
    await copyFile(reportFile, join(dir, 'report.json'));
    await copyFile(expectedFile, join(out, 'verify', `${base}.expected.json`));
    const reference = s.referencePng ? join(repo, s.referencePng) : null;
    await sideBySide(
      reference && existsSync(reference) ? reference : null,
      join(dir, 'app.png'),
      join(dir, 'side-by-side.png'),
    );

    hasFonts ??= await appHasFonts(repo);
    // Checks the compare tool does not make.
    const own = [...iconSizeDeltas(screen, raw), ...placeDeltas(screen, raw), ...textDeltas(screen, raw), ...textFitDeltas(raw), ...fontDeltas(screen, raw, hasFonts)];
    const deltas = withEvenSizes(screen, [...(report.deltas ?? []), ...own]);
    const seen = new Set(raw.nodes.map((n) => n.nodeId));
    const layers = visibleLayers(screen);
    const blind = layers.filter((n) => !seen.has(n.id)).map((n) => `"${n.name ?? n.type ?? 'layer'}" (${n.id})`);
    const pass = report.verdict === 'pass' && !deltas.some((d) => d.severity === 'high');
    return {
      state: s.state,
      nodeId: s.nodeId,
      verdict: pass ? 'pass' : 'fail',
      headline: report.headline ?? `${deltas.length} differences`,
      deltas,
      notMeasured: blind,
      // An older harness cannot find what has no tag, so its share says nothing.
      ...(raw.boxes ? { layers: layers.length } : {}),
      renderPng: `${s.key}/app.png`,
      sideBySidePng: `${s.key}/side-by-side.png`,
    };
  }

  /** The design, and what the harness measured of it. What is inside reused components is found by its words and its place. */
  async function drawnLayers(s: RenderJob['states'][number]): Promise<{ screen: Screen; raw: RawDump }> {
    const dump = await rawDump(s);
    const screen = withPictures(await readJson<Screen>(join(repo, s.screenFile)), dump);
    return { screen, raw: matchPlaces(screen, matchTexts(screen, dump)) };
  }

  /** The harness only knows the app's tags. */
  async function rawDump(s: RenderJob['states'][number]): Promise<RawDump> {
    return withFigmaIds(await readJson<RawDump>(join(out, 'raw', `${s.key}.raw.json`)), layerTags[s.key]);
  }

  async function firstBuild(): Promise<RenderOutcome> {
    await sync();
    const sources = await readSources(repo);
    before = { files: new Map(sources.map((s) => [s.file, s.text])), names: appNames(sources) };
    return drawAndMeasure();
  }

  async function drawAndMeasure(): Promise<RenderOutcome> {
    const j = await job();
    await mkdir(join(out, 'verify'), { recursive: true });
    // Before the build: a slip in this file should not cost one.
    const tags = parseLayerTags(await readFile(join(repo, RENDER_DIR, LAYERS_FILE), 'utf8').catch(() => '{}'));
    if ('problem' in tags) return { ok: false, kind: 'draw-failed', log: `${RENDER_DIR}/${LAYERS_FILE} cannot be used: ${tags.problem}.` };
    layerTags = tags.tags;
    const g = await gradle(j);
    if (!g.ok) return g;
    try {
      const states: StateMeasure[] = [];
      for (const s of j.states) states.push(await measureState(s));
      return {
        ok: true,
        states,
        log: `measured ${states.length} state(s)`,
        review: await review(j),
        tips: [
          ...(states.some((s) => s.deltas.some((d) => d.field === 'textCut')) || (await textsTooTall(j)) ? [LINE_HEIGHT_TIP] : []),
          ...(await tagTips(j)),
        ],
      };
    } catch (e) {
      if (e instanceof CompareError) return { ok: false, kind: 'compare-failed', log: e.message };
      throw e;
    }
  }

  const readJson = async <T>(path: string) => JSON.parse(await readFile(path, 'utf8')) as T;

  /** What the code check finds in the code written since the first build. */
  async function review(j: RenderJob): Promise<string[]> {
    if (!before) return [];
    const sources = await readSources(repo);
    const found = [...(await brokenModules(j, sources)), ...codeFindings(before.files, sources, { avoid: j.avoid, ...before.names })];
    const chrome = new Set<string>();
    const ids = new Set<string>();
    for (const s of j.states) {
      const screen = await readJson<Screen>(join(repo, s.screenFile));
      for (const id of designIds(screen)) ids.add(id);
      for (const name of builtPhoneChrome(screen, await rawDump(s))) chrome.add(name);
    }
    for (const name of chrome) found.push(`"${name}" is drawn by the phone: remove it and leave its space with \`WindowInsets\`.`);
    found.push(...figmaIdFindings(before.files, sources, ids));
    return found;
  }

  /** The drawing builds one module and what it needs. The screen can also be used in a module nobody has built yet. */
  async function brokenModules(j: RenderJob, sources: readonly SourceFile[]): Promise<string[]> {
    const modules = await listGradleModules(repo);
    const now = new Map(sources.map((s) => [s.file, s.text]));
    const touched = [...new Set([...now.keys(), ...before!.files.keys()])].filter((f) => now.get(f) !== before!.files.get(f));
    const others = new Set(touched.map((f) => moduleOfFile(f, modules)).filter((m): m is string => !!m && m !== j.module));
    const out: string[] = [];
    for (const module of [...others].sort()) {
      if (!compileTasks.has(module)) {
        const t = await runGradle(['-q', `:${module}:tasks`, '--all']);
        // A list that failed says nothing about the module: ask again next time.
        if (t.code !== 0) {
          out.push(`the module \`${module}\` was changed, but Gradle cannot read it: ${shortErrors(t.output)}`);
          continue;
        }
        compileTasks.set(module, pickCompileTask(t.output, testTask!));
      }
      const task = compileTasks.get(module);
      if (!task) continue;
      const r = await runGradle([`:${module}:${task}`, '--max-workers=2']);
      if (r.code !== 0) out.push(`the module \`${module}\` was changed and does not build: ${shortErrors(r.output)}`);
    }
    return out;
  }

  async function tagTips(j: RenderJob): Promise<string[]> {
    const found: string[] = [];
    for (const s of j.states) {
      const raw = await readJson<RawDump>(join(out, 'raw', `${s.key}.raw.json`));
      const wrong = uselessTags(await readJson<Screen>(join(repo, s.screenFile)), raw, layerTags[s.key]);
      if (wrong.length > 0) found.push(`${LAYERS_FILE}, ${s.key}: ${wrong.slice(0, 8).join('; ')}`);
    }
    return found;
  }

  /** True when a text is higher on screen than its layer in Figma, by more than rounding. */
  async function textsTooTall(j: RenderJob): Promise<boolean> {
    for (const s of j.states) {
      const { screen, raw } = await drawnLayers(s);
      const heights = new Map(raw.nodes.filter((n) => n.textStyle).map((n) => [n.nodeId, n.height]));
      const tall = (n: ScreenNode): boolean =>
        (!!n.box && typeof n.font?.lineHeight?.value === 'number' && (heights.get(n.id) ?? 0) > n.box.h + 2) || (n.children ?? []).some(tall);
      if (screen.nodes.some(tall)) return true;
    }
    return false;
  }

  let theme: AppTheme | null | undefined;
  let signature: string | null | undefined;

  /** The public API of a library class, read from the jars Gradle downloaded (Claude's box has none). */
  async function librarySignature(fqn: string): Promise<string | null> {
    const dirs = [process.env.GRADLE_USER_HOME, process.env.GRADLE_RO_DEP_CACHE].filter((d): d is string => !!d);
    if (dirs.length === 0) return null;
    const path = `${fqn.replace(/\./g, '/')}.class`;
    const found = await exec('timeout', ['120', 'grep', '-rlF', '--include=*.jar', path, ...dirs], { cwd: '/', env: env() });
    const jar = found.output.split('\n').find((l) => l.endsWith('.jar'));
    if (!jar) return null;
    const javap = renderJava ? join(dirname(renderJava), 'javap') : 'javap';
    const r = await exec(javap, ['-public', '-cp', jar, fqn], { cwd: '/', env: env() });
    return r.code === 0 ? r.output.split('\n').slice(0, 80).join('\n') : null;
  }

  /** Claude's renders: first make sure the screen is drawn in the app's own theme. */
  async function checkedRender(): Promise<RenderOutcome> {
    await sync();
    if (theme === undefined) theme = await findAppTheme(repo);
    if (theme) {
      const source = await readFile(join(repo, RENDER_DIR, 'ProjectTheme.kt'), 'utf8').catch(() => '');
      if (themeProblem(source, theme, null)) {
        if (signature === undefined) signature = theme.type ? await librarySignature(theme.type) : null;
        return { ok: false, kind: 'draw-failed', log: themeProblem(source, theme, signature)! };
      }
    }
    return drawAndMeasure();
  }

  return {
    // The whole path (build, draw placeholders, measure) must work before Claude starts, in the plain theme.
    firstBuild,
    render: checkedRender,
  };
}

class CompareError extends Error {}

const shortErrors = (log: string): string => {
  const lines = (gradleErrors(log) || log.trim().slice(-600)).split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.slice(0, 5).join(' | ').slice(0, 1200);
};

/** Figma's ids in the app's code. Only ids of this design count, so a time like "10:30" is left alone. */
export function figmaIdFindings(before: ReadonlyMap<string, string>, after: readonly SourceFile[], ids: ReadonlySet<string>): string[] {
  return after.flatMap(({ file, text }) => {
    if (!file.endsWith('.kt') || before.get(file) === text) return [];
    const old = before.get(file) ?? '';
    const found = [...stripComments(text).matchAll(/"([^"\n]*\d:\d[^"\n]*)"/g)].map((m) => m[1]!).filter((id) => ids.has(id) && !old.includes(`"${id}"`));
    if (found.length === 0) return [];
    return [`${file} - Figma ids in the app's code (${[...new Set(found)].slice(0, 3).join(', ')}): give the tag a readable name and put the id in ${RENDER_DIR}/${LAYERS_FILE}.`];
  });
}

const PLACE = new Set(['x', 'y', 'y (middle)', 'width', 'height', 'gap', 'padding']);
/** What the compare tool lets pass for a size anyway. */
const SIZE_TOLERANCE = 1;
const MAX_ROUNDING = 6;

/**
 * Sizes in the app are even, so a design with odd gaps comes out a little longer. A difference that small is the
 * rounding and not a fault: it stays in the report as low.
 */
export function withEvenSizes(screen: Screen, deltas: Delta[]): Delta[] {
  let rounded = 0;
  const walk = (n: ScreenNode & { layout?: { gap?: unknown; padding?: unknown } }): void => {
    if (n.hidden) return;
    for (const v of [n.layout?.gap, n.layout?.padding].flat(2))
      if (typeof v === 'number' && v > 1) rounded += Math.abs(evenSize(v) - v);
    n.children?.forEach(walk);
  };
  screen.nodes.forEach(walk);
  if (rounded === 0) return deltas;
  const room = Math.min(rounded, MAX_ROUNDING) + SIZE_TOLERANCE;
  return deltas.map((d) =>
    PLACE.has(d.field) && typeof d.expected === 'number' && typeof d.actual === 'number' && Math.abs(d.expected - d.actual) <= room
      ? { ...d, severity: 'low' }
      : d,
  );
}
