import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AGENT_OUT_DIR, type Adapter, type ProjectInfo } from '@uim/core';
import { listGradleModules, usesCompose } from './gradle.ts';
import { RENDER_DIR, checkRenderTestEdit, writeRenderFiles } from './render-files.ts';
import { NO_THEME_MARK } from './app-theme.ts';

export {
  RENDER_DIR,
  checkRenderTestEdit,
  renderTestSkeleton,
  renderTestSource,
  writeRenderFiles,
  type RenderJob,
} from './render-files.ts';
export { listGradleModules, usesCompose } from './gradle.ts';
export { appColors, appColorsMarkdown, type AppColor } from './app-colors.ts';

const MISSING_SECRETS =
  /Received status code 40[13]|status code: 40[13]|\b401 Unauthorized\b|\b403 Forbidden\b|Could not (GET|HEAD) '[^']+'\. Received status code 40[13]|Username must not be null|authentication (failed|required)/i;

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
  // Everything else in design/ (the Figma data, job.json, app-colors.md) is put back before the final check.
  agentEditable: [`${RENDER_DIR}/ProjectTheme.kt`, `${RENDER_DIR}/UiRenderTest.kt`],
  checkAgentEdit: (path, before, after) =>
    path.endsWith('/UiRenderTest.kt') ? checkRenderTestEdit(before, after) : null,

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
- Put \`Modifier.testTag("<figma node id>")\` on every layer listed in ${AGENT_OUT_DIR}/verify/*.expected.json (written by the first build), icons
  included, so it can be measured. Keep the ids together in one private object. The tag goes before padding
  for a frame's outer size. If padding squeezes an icon below its Figma size, centre it without that padding.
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
     The render step refuses to measure until ProjectTheme uses the theme the Activities use, and then shows
     that class's public API read from the library.
  4. If a part lives only in a module that \`${project.module}\` cannot see (for example \`app\`), use the closest part
     \`${project.module}\` can see and say which one under "Decisions to review". If the theme itself cannot be
     used there, add the line \`// ${NO_THEME_MARK} <why>\` to ProjectTheme.kt (the PR then shows a warning).
  Do not wrap the samples in a theme yourself. Only if the app truly has no theme, leave the plain body and say so.
- ${RENDER_DIR}/app-colors.md lists every colour the app names, by value. When a Figma colour has exactly one
  of these values, use that name, never the raw value. When it is only close to one, use the Figma value and
  name the close app colour under "Decisions to review".
- ${project.locale === 'ar' || project.locale === 'iw' ? 'The layout is right-to-left. In RTL, `Start` is the right side. Figma lists children left to right.' : 'Use the layout direction of the locale the render test sets.'}
- A font can be taller than Figma's line height; then the text box grows and pushes its parent. Set Figma's
  \`lineHeight\` with \`lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center,
  LineHeightStyle.Trim.Both, LineHeightStyle.Mode.Tight)\`: only \`Mode.Tight\` lets a line be shorter than the
  font's own height. If the repo's Compose has no \`Mode.Tight\` (it came with Compose BOM 2026.05), do not work
  around it: say under "Decisions to review" that the base branch needs a newer Compose. Never force a text's
  height with \`height()\`, \`requiredHeight()\` or a custom layout, and never hide it with magic offsets: the
  check reports a text taller than its box as "textCut", because its letters get cut. Never change a font size
  or spacing only to match a text width (Figma may have replaced a missing font).
- A shared app component can have its own inner spacing. If it differs from Figma, say so.
- Reuse an app icon only when it is the same drawing as the Figma one. Otherwise import the file from
  design/export/assets as a vector drawable.`;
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
