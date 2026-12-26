import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AGENT_OUT_DIR, PLAN_FILE, type Adapter, type ProjectInfo } from '@uim/core';
import { listGradleModules, usesCompose } from './gradle.ts';
import { RENDER_DIR, checkRenderTestEdit, writeRenderFiles } from './render-files.ts';
import { NO_THEME_MARK } from './app-theme.ts';
import { LAYERS_FILE } from './layer-tags.ts';

export {
  RENDER_DIR,
  checkRenderTestEdit,
  renderTestSkeleton,
  renderTestSource,
  writeRenderFiles,
  type RenderJob,
} from './render-files.ts';
export { listGradleModules, usesCompose } from './gradle.ts';

const MISSING_SECRETS =
  /Received status code 40[13]|status code: 40[13]|\b401 Unauthorized\b|\b403 Forbidden\b|Could not (GET|HEAD) '[^']+'\. Received status code 40[13]|Username must not be null|authentication (failed|required)/i;

/** The rules every Compose project gets (rules/compose.md), without the note for its editors. */
export function composeRules(): string {
  const file = join(import.meta.dirname, '..', 'rules', 'compose.md');
  return readFileSync(file, 'utf8').replace(/^<!--[\s\S]*?-->\s*/, '').trim();
}

export const composeAdapter: Adapter = {
  id: 'android-compose',
  buildImage: process.env.UIM_COMPOSE_IMAGE ?? 'uim-build-compose',
  forbiddenDefaults: [
    '**/*.gradle',
    '**/*.gradle.kts',
    'gradle/**',
    '**/gradle.properties',
    'gradlew',
    'gradlew.bat',
    'local.properties',
    'config/**',
    'signing/**',
    '**/*.jks',
    '**/*.keystore',
    '**/google-services.json',
    '**/proguard-rules.pro',
    '**/AndroidManifest.xml',
  ],
  scratchPaths: ['/design/', '/local.properties'],
  // Everything else in design/ (the Figma data, job.json, app-names.md) is put back before the final check.
  agentEditable: [`${RENDER_DIR}/ProjectTheme.kt`, `${RENDER_DIR}/UiRenderTest.kt`, `${RENDER_DIR}/${LAYERS_FILE}`, PLAN_FILE],
  checkAgentEdit: (path, before, after) =>
    path.endsWith('/UiRenderTest.kt') ? checkRenderTestEdit(before, after) : null,

  // Not the bare word "compose": "Compose Destinations" (navigation) and "docker compose" are other subjects.
  skillTopic: /jetpack[- ]compose|compose[- ](ui|multiplatform)|\bcomposables?\b/i,

  detect: usesCompose,
  listModules: listGradleModules,
  defaultModule: (modules) => (modules.includes('app') ? 'app' : modules[0]),

  async prepare(project: ProjectInfo) {
    await writeRenderFiles(project);
  },

  agentInstructions(project: ProjectInfo) {
    return `Jetpack Compose, module \`${project.module}\`.
- Write one stateless composable for the screen. It takes a small UI model (with the state) and lambdas.
  Add one sample composable per state with the Figma texts as sample data, and one @Preview per state.
  Labels that never change go in string resources like the rest of the app.
- Put a \`Modifier.testTag\` on every layer listed in ${AGENT_OUT_DIR}/verify/*.expected.json (written by the first build), icons
  included, so it can be measured. The tag is a name a person understands ("home_card_balance"), the same in every state, and never
  a Figma id: the app has no use for those. Which tag is which layer goes in ${RENDER_DIR}/${LAYERS_FILE}, per state (the key of its test):
  \`{"s1": {"home_card_balance": "12:34"}, "s2": {"home_card_balance": "56:78"}}\`. In a list each item needs a tag
  of its own. No tag on what the phone draws (status bar, home bar): that is never built. An app part you reuse gets the tag of its
  outermost layer only: what is inside it is found by its words and its place, so the sample needs exactly Figma's texts. Keep the
  tags together in one internal object, or where the app keeps its test tags. The tag goes before padding for a frame's outer size.
  A drawing of many layers without words (a pattern, an illustration) is one image in the app: put one tag on the image, for
  its whole group in Figma. The tags are only for measuring: a later step takes them out, so build nothing around them.
- In ${RENDER_DIR}/UiRenderTest.kt change only the lines marked CALL (and add their imports): each one calls
  the sample of its state.
- In ${RENDER_DIR}/ProjectTheme.kt replace the body with the app's own theme, set up exactly as the app sets
  it up${project.theme ? ` (the project says its theme is \`${project.theme}\`)` : ''}. This matters more than any
  other step: without it fonts, line heights and sizes are wrong and every measurement is off. Find it like this:
  1. Look at what the app's Activities pass to \`setContent { … }\`: the composable that wraps the screens.
  2. If that theme object is injected (Hilt or Koin), open the DI module that builds it (\`@Provides\`, \`@Binds\`,
     \`@IntoSet\`) and build the same object by hand in ProjectTheme with the same parts.
  3. Classes from compiled libraries (AAR or JAR dependencies) are on the test classpath and import like any
     other class. You will not find their files on your disk: libraries exist only in the build box. That is
     expected, not a sign they are missing. Copy the imports and calls the app's own code already uses (the
     Activity and the DI module show them), write ProjectTheme with them, and let the next build tell you if
     something does not compile. Never skip a part, or rebuild it by hand, because you cannot see its file.
     Set every part of the theme object in one go (colours, sizes, text styles, shapes, components): a missing one
     only shows as an error in the next build, and each build costs one of your runs.
     The render step refuses to measure until ProjectTheme uses the theme the Activities use, and then shows
     that class's public API read from the library.
  4. If a part lives only in a module that \`${project.module}\` cannot see (for example \`app\`), use the closest part
     \`${project.module}\` can see and say which one under "Decisions to review". If the theme itself cannot be
     used there, add the line \`// ${NO_THEME_MARK} <why>\` to ProjectTheme.kt (the PR then shows a warning).
  Do not wrap the samples in a theme yourself. Only if the app truly has no theme, leave the plain body and say so.
- Two lists made from the app's code: ${RENDER_DIR}/app-names.md has what this screen's colours, sizes, corners and
  text sizes are called in the app, and the files where a missing one is added; ${RENDER_DIR}/app-components.md has every composable to reuse.
- ${project.locale === 'ar' || project.locale === 'iw' ? 'The layout is right-to-left. In RTL, `Start` is the right side. Figma lists children left to right.' : 'Use the layout direction of the locale the render test sets.'}

${composeRules()}`;
  },

  looksLikeMissingSecrets: (log) => MISSING_SECRETS.test(log),

  async warnings(project: ProjectInfo) {
    const src = await readFile(join(project.repoDir, RENDER_DIR, 'ProjectTheme.kt'), 'utf8').catch(() => '');
    const skipped = new RegExp(`${NO_THEME_MARK}\\s*(.*)`).exec(src)?.[1]?.trim();
    if (skipped)
      return [`The screen was drawn and measured without the app's own theme (${skipped}), so fonts and sizes can be off.`];
    return (await themeIsPlain(project.repoDir))
      ? [
          "The screen was drawn and measured without the app's own theme, so fonts, line heights and sizes can be " +
            'off. Add `theme:` to `.ui-machine/config.yaml` to name it, then build again.',
        ]
      : [];
  },
};

/** True when ProjectTheme.kt is missing or its body still only calls content(). */
export async function themeIsPlain(repoDir: string): Promise<boolean> {
  const src = await readFile(join(repoDir, RENDER_DIR, 'ProjectTheme.kt'), 'utf8').catch(() => null);
  if (src === null) return true;
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const head = /fun\s+ProjectTheme\s*\([\s\S]*?\)\s*\{/.exec(code);
  if (!head) return true;
  const body = code.slice(head.index + head[0].length).replace(/\}\s*$/, '');
  return body.replace(/\s/g, '') === 'content()';
}
