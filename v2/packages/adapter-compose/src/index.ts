import { AGENT_OUT_DIR, type Adapter, type ProjectInfo } from '@uim/core';
import { listGradleModules, usesCompose } from './gradle.ts';
import { RENDER_DIR, writeRenderFiles } from './render-files.ts';

export { RENDER_DIR, renderTestSource, writeRenderFiles, type RenderJob } from './render-files.ts';
export { listGradleModules, usesCompose } from './gradle.ts';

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
  it up${project.theme ? ` (the project says its theme is \`${project.theme}\`)` : ''}. Do not wrap the samples in
  a theme yourself. If you cannot find the app's theme, leave the plain body and say so under "Decisions to review".
- ${project.locale === 'ar' || project.locale === 'iw' ? 'The layout is right-to-left. In RTL, `Start` is the right side. Figma lists children left to right.' : 'Use the layout direction of the locale the render test sets.'}
- A font can be taller than Figma's line height; then the text box grows and pushes its parent. Fix the line
  height the way the repo does. Never hide it with magic offsets, and never change a font size or spacing
  only to match a text width (Figma may have replaced a missing font).
- A shared app component can have its own inner spacing. If it differs from Figma, say so.
- Reuse an app icon only when it is the same drawing as the Figma one. Otherwise import the file from
  design/export/assets as a vector drawable.`;
  },

  looksLikeMissingSecrets: (log) => MISSING_SECRETS.test(log),
};
