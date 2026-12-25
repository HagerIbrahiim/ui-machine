import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ProjectInfo } from '@uim/core';
import { appComponents, appComponentsMarkdown } from './app-components.ts';
import { appNames, appNamesMarkdown, screenValues } from './app-names.ts';
import type { Avoid } from './code-check.ts';
import { readFrameSize } from './frame.ts';
import { LAYERS_FILE } from './layer-tags.ts';
import type { Screen, ScreenNode } from './raw-to-measured.ts';
import { readSources } from './sources.ts';

/** What the build box needs to draw and measure every state. Written to design/render/job.json. */
export interface RenderJob {
  module: string;
  testTask: string | null;
  locale: string | null;
  /** The team's `avoid:` list, for the code check. */
  avoid?: Avoid[];
  states: Array<{
    /** Safe file and method name: s1, s2… (state names can be Arabic or have spaces). */
    key: string;
    state: string;
    nodeId: string;
    screenFile: string;
    referencePng: string | null;
    width: number;
    height: number;
    statusBar: number;
  }>;
}

export const RENDER_DIR = 'design/render';

const kotlinString = (s: string) => JSON.stringify(s).replace(/\$/g, '\\$');

export function renderTestSource(job: RenderJob): string {
  const lang = job.locale ? `${job.locale}-` : '';
  const tests = job.states
    .map(
      (s) => `
    @Test
    @Config(qualifiers = "${lang}w${Math.max(360, s.width)}dp-h${Math.max(800, s.height)}dp-440dpi")
    fun ${s.key}() = renderUi(name = "${s.key}", frameW = ${s.width}, frameH = ${s.height}, statusBarDp = ${s.statusBar}) {
        androidx.compose.foundation.text.BasicText(${kotlinString(`placeholder ${s.state}`)}) // CALL ${s.key}: the sample for state ${kotlinString(s.state)}
    }`,
    )
    .join('\n');
  return `package uimachine.render

import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

// Written by UI Machine, never committed. Change only the lines marked CALL (and add imports).
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], application = android.app.Application::class)
class UiRenderTest : DesignTwinHarness() {${tests}
}
`;
}

export const PROJECT_THEME_SOURCE = `package uimachine.render

import androidx.compose.runtime.Composable

// Written by UI Machine, never committed. Replace the body with the app's own theme,
// set up exactly as the app sets it up, so the screen is drawn with the app's real colours and fonts.
@Composable
fun ProjectTheme(content: @Composable () -> Unit) {
    content()
}
`;

export async function writeRenderFiles(project: ProjectInfo): Promise<RenderJob> {
  const states: RenderJob['states'] = [];
  const design: ScreenNode[] = [];
  for (const [i, f] of project.frames.entries()) {
    design.push(...((JSON.parse(await readFile(join(project.repoDir, f.screenFile), 'utf8')) as Partial<Screen>).nodes ?? []));
    const size = await readFrameSize(project.repoDir, f.screenFile);
    states.push({
      key: `s${i + 1}`,
      state: f.state,
      nodeId: f.nodeId,
      screenFile: f.screenFile,
      referencePng: f.referencePng,
      width: size.width,
      height: size.height,
      statusBar: size.statusBar,
    });
  }
  const job: RenderJob = {
    module: project.module,
    testTask: project.testTask,
    locale: project.locale,
    avoid: project.avoid ?? [],
    states,
  };
  const dir = join(project.repoDir, RENDER_DIR);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'job.json'), JSON.stringify(job, null, 2));
  await writeFile(join(dir, 'UiRenderTest.kt'), renderTestSource(job));
  await writeFile(join(dir, 'ProjectTheme.kt'), PROJECT_THEME_SOURCE);
  await writeFile(join(dir, LAYERS_FILE), JSON.stringify(Object.fromEntries(states.map((s) => [s.key, {}])), null, 2));
  const sources = await readSources(project.repoDir);
  await writeFile(join(dir, 'app-names.md'), appNamesMarkdown(appNames(sources), screenValues(design)));
  await writeFile(join(dir, 'app-components.md'), appComponentsMarkdown(appComponents(sources)));
  await writeFile(
    join(project.repoDir, 'design', 'target.json'),
    JSON.stringify({ profile: 'android-compose', detectedFrom: 'UI Machine compose adapter' }),
  );
  return job;
}

/** What Claude must not change in UiRenderTest.kt: everything except the imports and each test's body. */
export function renderTestSkeleton(source: string): string {
  const code = source
    .replace(/\r/g, '')
    .split('\n')
    .filter((l) => !/^\s*import\s/.test(l))
    .join('\n');
  const [head = '', ...tests] = code.split('@Test');
  const kept = tests.map((t) => /^[\s\S]*?renderUi\([^)]*\)\s*\{/.exec(t)?.[0] ?? t);
  return [head, ...kept].join('@Test').replace(/\s+/g, ' ').trim();
}

/** Test set-up, rules and new classes would change how the screen is drawn or measured. */
const RISKY = /@(?:[A-Za-z_][\w.]*\.)?(Before|After|BeforeClass|AfterClass|Rule|ClassRule|Config|GraphicsMode|RunWith|Test)\b|\boverride\b|\b(class|object|interface)\s|\binit\s*\{/g;

/** Why Claude's edit to UiRenderTest.kt is not allowed, or null. Claude may change only the CALL lines and imports. */
export function checkRenderTestEdit(before: string, after: string): string | null {
  if (renderTestSkeleton(before) !== renderTestSkeleton(after))
    return 'only the lines marked CALL (and imports) may change';
  const count = (s: string) => (s.match(RISKY) ?? []).length;
  if (count(after) > count(before)) return 'it adds test set-up, rules or classes';
  return null;
}
