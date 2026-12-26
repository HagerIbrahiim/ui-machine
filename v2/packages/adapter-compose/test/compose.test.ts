import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  checkRenderTestEdit,
  composeAdapter,
  composeRules,
  listGradleModules,
  renderTestSource,
  usesCompose,
  writeRenderFiles,
} from '@uim/adapter-compose';
import { composeBuildRunner, figmaIdFindings, gradleErrors, moduleOfFile, newestJava, pickCompileTask, pickTestTask, withEvenSizes } from '@uim/adapter-compose/build';
import { builtPhoneChrome, fontDeltas, iconSizeDeltas, rawToMeasured, textFitDeltas } from '../src/raw-to-measured.ts';
import { designPlaces, matchPlaces, placeDeltas } from '../src/match-places.ts';
import { matchTexts, textDeltas } from '../src/match-texts.ts';
import { withPictures } from '../src/one-picture.ts';
import { appHasFonts } from '../src/app-fonts.ts';
import { appColors } from '../src/app-colors.ts';
import { appComponents } from '../src/app-components.ts';
import { appNames, appNamesMarkdown, evenSize, screenValues } from '../src/app-names.ts';
import { codeFindings } from '../src/code-check.ts';
import { parseLayerTags, uselessTags, withFigmaIds } from '../src/layer-tags.ts';
import { readSources, type SourceFile } from '../src/sources.ts';
import { findAppTheme, themeProblem } from '../src/app-theme.ts';

const tmp = () => mkdtempSync(join(tmpdir(), 'uim-compose-'));

function write(root: string, files: Record<string, string>): string {
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(join(root, p, '..'), { recursive: true });
    writeFileSync(join(root, p), c);
  }
  return root;
}

/** A small Design Twin screen: a column frame with a status bar, a title and an icon. */
const SCREEN = {
  nodes: [
    {
      id: '1:1',
      name: 'Card',
      type: 'FRAME',
      layout: { display: 'flex' },
      box: { w: 328, h: 141 },
      children: [
        { id: '1:2', name: 'Status Bar', box: { w: 328, h: 24 } },
        { id: '1:3', name: 'Title', type: 'TEXT', box: { w: 100, h: 20 }, text: 'تحدي', font: { lineHeight: { value: 20 } } },
        { id: '1:4', name: 'gift', asset: 'gift.svg', box: { w: 18, h: 18 } },
      ],
    },
  ],
};

describe('gradle detection', () => {
  const repo = write(tmp(), {
    'settings.gradle': `include ':app', ":common"\ninclude(":feature:home")\n// include ':old'\ninclude ':missing'`,
    'app/build.gradle': 'android { buildFeatures { compose true } }',
    'common/build.gradle.kts': 'dependencies {}',
    'feature/home/build.gradle.kts': '',
  });

  it('lists modules that exist on disk', async () => {
    expect(await listGradleModules(repo)).toEqual(['app', 'common', 'feature:home']);
  });

  it('detects Compose', async () => {
    expect(await usesCompose(repo)).toBe(true);
    expect(
      await usesCompose(
        write(tmp(), { 'settings.gradle': "include ':app'", 'app/build.gradle': 'xml views' }),
      ),
    ).toBe(false);
  });

  it('defaults to app', () => {
    expect(composeAdapter.defaultModule(['common', 'app'])).toBe('app');
    expect(composeAdapter.defaultModule(['common'])).toBe('common');
  });
});

describe('render files', () => {
  it('writes one test per state, a neutral theme and the job file', async () => {
    const repo = write(tmp(), { 'design/export/pages/P/Card__1_1.json': JSON.stringify(SCREEN) });
    const job = await writeRenderFiles({
      repoDir: repo,
      module: 'common',
      locale: 'ar',
      testTask: null,
      theme: null,
      frames: [
        {
          nodeId: '1:1',
          state: 'Won',
          isDefault: true,
          screenFile: 'design/export/pages/P/Card__1_1.json',
          referencePng: null,
        },
        {
          nodeId: '1:1',
          state: 'Lost "$x"',
          isDefault: false,
          screenFile: 'design/export/pages/P/Card__1_1.json',
          referencePng: null,
        },
      ],
    });
    expect(job.states.map((s) => [s.key, s.width, s.height, s.statusBar])).toEqual([
      ['s1', 328, 141, 24],
      ['s2', 328, 141, 24],
    ]);
    const test = readFileSync(join(repo, 'design/render/UiRenderTest.kt'), 'utf8');
    expect(test).toContain('fun s1() = renderUi(name = "s1", frameW = 328, frameH = 141, statusBarDp = 24)');
    expect(test).toContain('qualifiers = "ar-w360dp-h800dp-440dpi"');
    expect(test).toContain('"placeholder Lost \\"\\$x\\""'); // Kotlin-safe string
    const theme = readFileSync(join(repo, 'design/render/ProjectTheme.kt'), 'utf8');
    expect(theme).not.toMatch(/import .*(MobilCare|trianglz)/);
    expect(existsSync(join(repo, 'design/target.json'))).toBe(true);
  });

  it('warns when the theme was left plain, and not once it is filled', async () => {
    const repo = write(tmp(), { 'design/export/pages/P/Card__1_1.json': JSON.stringify(SCREEN) });
    const project = {
      repoDir: repo,
      module: 'common',
      locale: 'ar',
      testTask: null,
      theme: null,
      frames: [
        {
          nodeId: '1:1',
          state: 'Won',
          isDefault: true,
          screenFile: 'design/export/pages/P/Card__1_1.json',
          referencePng: null,
        },
      ],
    };
    await composeAdapter.prepare(project);
    expect((await composeAdapter.warnings!(project)).join()).toMatch(/without the app's own theme/);

    writeFileSync(
      join(repo, 'design/render/ProjectTheme.kt'),
      `package uimachine.render
import androidx.compose.runtime.Composable
import com.example.core.BaseTheme
@Composable
fun ProjectTheme(content: @Composable () -> Unit) {
    BaseTheme().apply { colors = AppColors() }.Base_Theme(darkTheme = false) { content() }
}
`,
    );
    expect(await composeAdapter.warnings!(project)).toEqual([]);
  });

  it('lists the app colours by value, from Kotlin and XML, skipping builds and tests', async () => {
    const repo = write(tmp(), {
      'common/src/main/java/a/theme/Color.kt':
        'package a.theme\nval Nevada = Color(0xFF6D6E71)\nval Shade: Color = Color(0x806D6E71)\nprivate val Red = Color(0xFFFE000C)\n',
      'common/src/main/res/values/colors.xml':
        '<resources><color name="brand_blue">#0045A1</color><color name="hint">#80FFFFFF</color></resources>',
      'common/build/generated/X.kt': 'val Ghost = Color(0xFF123456)',
      'common/src/test/java/T.kt': 'val TestOnly = Color(0xFF654321)',
    });
    const list = appColors(await readSources(repo));
    expect(list).toEqual([
      { hex: '#0045A1', name: 'R.color.brand_blue', file: 'common/src/main/res/values/colors.xml' },
      { hex: '#6D6E71', name: 'Nevada', file: 'common/src/main/java/a/theme/Color.kt' },
      { hex: '#6D6E71 50%', name: 'Shade', file: 'common/src/main/java/a/theme/Color.kt' },
      { hex: '#FE000C', name: 'Red', file: 'common/src/main/java/a/theme/Color.kt' },
      { hex: '#FFFFFF 50%', name: 'R.color.hint', file: 'common/src/main/res/values/colors.xml' },
    ]);
  });

  it('tells Claude where the theme is and that library classes import', () => {
    const text = composeAdapter.agentInstructions({
      repoDir: '/r',
      module: 'common',
      locale: 'ar',
      testTask: null,
      theme: null,
      frames: [],
    });
    expect(text).toMatch(/setContent/);
    expect(text).toMatch(/@Provides|@Binds/);
    expect(text).toMatch(/compiled librar(y|ies).*import/i);
    expect(text).toMatch(/not find their files on your disk/);
  });

  it('has no locale prefix when the locale is unknown', () => {
    const src = renderTestSource({
      module: 'app',
      testTask: null,
      locale: null,
      states: [
        {
          key: 's1',
          state: 'A',
          nodeId: '1:1',
          screenFile: 'x',
          referencePng: null,
          width: 400,
          height: 900,
          statusBar: 0,
        },
      ],
    });
    expect(src).toContain('qualifiers = "w400dp-h900dp-440dpi"');
  });
});

describe('the generic harness', () => {
  it('imports nothing from any project', () => {
    const kt = readFileSync(join(__dirname, '..', 'harness', 'DesignTwinHarness.kt'), 'utf8');
    const imports = [...kt.matchAll(/^import (\S+)/gm)].map((m) => m[1]!);
    expect(imports.every((i) => /^(android|androidx|org\.json|org\.junit|java|kotlin)\./.test(i))).toBe(true);
    expect(kt).toContain('ProjectTheme { content() }');
  });
});

describe('rawToMeasured', () => {
  const expected = {
    nodes: [
      { nodeId: '1:1', type: 'FRAME', backgroundColor: '#0045a11a' },
      { nodeId: '1:2', type: 'FRAME' },
      { nodeId: '1:3', type: 'TEXT' },
    ],
  };
  const raw = {
    frame: { w: 328, h: 141 },
    density: 2.75,
    layoutDirection: 'rtl',
    locale: 'ar',
    nodes: [
      // 10% of #0045a1 over white is about #e6ecf6.
      { nodeId: '1:1', x: 0, y: 0, width: 328, height: 141.0909, bgSample: '#e6ecf6' },
      {
        nodeId: '1:3',
        x: 10,
        y: 30,
        width: 100,
        height: 20,
        bgSample: '#ffffff',
        text: 'تحدي',
        textStyle: { fontSize: 14, lineHeight: 20, fontWeight: 600, letterSpacing: 0, color: '#ff333333' },
        textBox: { x: 12.345, w: 80 },
      },
      { nodeId: '1:4', x: 10, y: 60, width: 16, height: 16, bgSample: '#ffffff' },
    ],
  };
  const m = rawToMeasured({
    expected,
    expectedBytes: Buffer.from('x'),
    screen: SCREEN,
    raw,
    now: new Date('2026-12-20T10:00:00.123Z'),
  }) as {
    nodes: Array<{ nodeId: string; styles: Record<string, unknown>; unmeasured: Record<string, string> }>;
    notMeasured: Array<{ nodeId: string; why: string }>;
    viewport: string;
    measuredAt: string;
  };

  it('does not compare a see-through colour on a gradient', () => {
    const got = rawToMeasured({
      expected: { nodes: [{ nodeId: '2', type: 'FRAME', backgroundColor: '#ffffff1a' }] },
      expectedBytes: Buffer.from('{}'),
      screen: { nodes: [{ id: '1', fills: [{ type: 'gradient' }], children: [{ id: '2', fills: [{ type: 'solid' }] }] }] },
      raw: { frame: { w: 9, h: 9 }, density: 1, nodes: ['1', '2'].map((nodeId) => ({ nodeId, x: 0, y: 0, width: 9, height: 9, bgSample: '#245398' })) },
    }) as { nodes: Array<{ styles: Record<string, unknown>; unmeasured: Record<string, string> }> };
    expect(got.nodes[0]!.styles.backgroundColor).toBeNull();
    expect(got.nodes[0]!.unmeasured.backgroundColor).toContain('gradient');
  });

  it('says why a size given in em is not measured, instead of guessing one', () => {
    const raw2 = structuredClone(raw) as { nodes: Array<{ textStyle?: { fontSize: number | null } }> };
    raw2.nodes[1]!.textStyle!.fontSize = null;
    const got = rawToMeasured({ expected, expectedBytes: Buffer.from('x'), screen: SCREEN, raw: raw2 } as Parameters<typeof rawToMeasured>[0]) as {
      nodes: Array<{ nodeId: string; styles: Record<string, unknown>; unmeasured: Record<string, string> }>;
    };
    const text = got.nodes.find((n) => n.nodeId === '1:3')!;
    expect(text.styles.fontSize).toBeNull();
    expect(text.unmeasured.fontSize).toContain('em');
    expect(text.styles.fontWeight).toBe(600);
  });

  it('reports a see-through colour that fits the design as that colour', () => {
    expect(m.nodes[0]!.styles.backgroundColor).toBe('rgba(0,69,161,0.102)');
    expect(m.nodes[0]!.styles.height).toBe(141.09);
  });

  it('says why a layer was not measured', () => {
    expect(m.notMeasured).toEqual([{ nodeId: '1:2', why: 'drawn by the phone, not by the app' }]);
  });

  it('reads text styles and the visible gap', () => {
    const t = m.nodes[1]!.styles;
    expect(t).toMatchObject({
      fontSize: 14,
      fontWeight: 600,
      color: 'rgb(51,51,51)',
      text: 'تحدي',
      textBox: { x: 12.35, w: 80 },
    });
    expect(m.nodes[0]!.styles.gapVisual).toBe(10); // title ends at 50, icon starts at 60
    expect(m.nodes[0]!.unmeasured.fontSize).toBe('not a text node');
    expect(m.viewport).toBe('328x141dp @2.75 RTL ar');
    expect(m.measuredAt).toBe('2026-12-20T10:00:00Z');
  });

  it('flags icons of the wrong size', () => {
    expect(iconSizeDeltas(SCREEN, raw)).toEqual([
      {
        severity: 'high',
        nodeId: '1:4',
        name: 'gift',
        field: 'iconSize',
        expected: '18 x 18',
        actual: '16 x 16',
      },
    ]);
  });
});

describe('text fit', () => {
  const node = (nodeId: string, height: number, textHeight?: number) => ({
    nodeId, x: 0, y: 0, width: 50, height, text: 'Mobilawy',
    ...(textHeight === undefined ? {} : { textHeight }),
  });
  it('flags text taller than its visible box, because its letters can be cut', () => {
    const raw = { frame: { w: 360, h: 100 }, density: 2.75, nodes: [
      node('1:1', 18, 30.18), // box pinned to Figma's height: letters cut
      node('1:2', 20, 20),    // Mode.Tight: fits
      node('1:3', 20, 20.6),  // rounding: fine
      node('1:4', 20),        // old harness: nothing to say
    ] };
    expect(textFitDeltas(raw)).toEqual([
      { severity: 'high', nodeId: '1:1', name: 'Mobilawy', field: 'textCut',
        expected: 'letters fit inside the box', actual: 'text 30.18 tall in a 18 box' },
    ]);
  });
});

describe('texts inside a component the app already has', () => {
  const layer = (id: string, text: string, y: number, h = 24, x = 0) => ({
    id, type: 'TEXT', name: id, text, box: { w: 80, h }, renderBox: { x, y: 1000 + y, w: 80, h }, font: { lineHeight: { value: h } },
  });
  const screen = (...children: object[]) => ({
    nodes: [{ id: '1:1', type: 'FRAME', box: { w: 360, h: 330, x: 0, y: 1000 }, children }],
  }) as Parameters<typeof matchTexts>[0];
  const drawn = (text: string, y: number, height = 24, nodeId = '', x = 0) => ({
    nodeId, x, y, width: 80, height, text, textHeight: height,
    textStyle: { fontSize: 16, lineHeight: 24, fontWeight: 600, letterSpacing: 0, color: null, lineCount: 1 },
  });
  const dump = (texts: object[], nodes: object[] = []) =>
    ({ frame: { w: 360, h: 330 }, density: 2.75, nodes, texts }) as Parameters<typeof matchTexts>[1];
  const check = (s: ReturnType<typeof screen>, raw: ReturnType<typeof dump>) => textDeltas(s, matchTexts(s, raw));

  it('are found by their words, also under a tag of the app itself, and measured', () => {
    const s = screen(layer('1:2', 'مر\u200fحبا\u00a0بك', 44, 16), layer('1:3', 'عدلي', 64));
    const raw = matchTexts(s, dump([drawn('عدلي', 64)], [drawn('مرحبا بك', 44, 16, 'home_welcome_text')]));
    expect(raw.nodes.filter((n) => n.matchedBy).map((n) => [n.nodeId, n.y])).toEqual([['1:2', 44], ['1:3', 64]]);
    const m = rawToMeasured({ expected: { nodes: [{ nodeId: '1:3', type: 'TEXT' }] }, expectedBytes: Buffer.from(''), screen: s, raw });
    expect(m.nodes).toMatchObject([{ nodeId: '1:3', matchedBy: 'text', styles: { fontSize: 16, height: 24 } }]);
    expect(textDeltas(s, raw)).toEqual([]);
  });

  it('are a fault from the point where everybody sees that they are too low', () => {
    const s = screen(layer('1:2', 'Name', 64));
    expect([5, 7, 14].map((down) => check(s, dump([drawn('Name', 64 + down)])).map((d) => d.severity))).toEqual([[], ['medium'], ['high']]);
  });

  it('are high when their line is taller than in Figma, and say when that pushed the others down', () => {
    const s = screen(layer('1:2', 'Name', 64), layer('1:3', 'Points', 100), layer('1:4', 'Redeem', 290));
    expect(check(s, dump([drawn('Name', 64, 30.2), drawn('Points', 113), drawn('Redeem', 340)]))).toMatchObject([
      { severity: 'high', nodeId: '1:2', field: 'height', expected: 24, actual: 30.2 },
      { severity: 'high', nodeId: '1:3', field: 'y (middle)', expected: 112, actual: 125 },
      { severity: 'high', nodeId: '1:4', field: 'y (middle)' },
    ]);
  });

  it('are the same words when only an invisible mark or the thousands separator differs', () => {
    const s = screen(layer('1:2', '٢،٣٤٥', 64), layer('1:3', '1230 points', 100));
    const raw = matchTexts(s, dump([drawn('\u200f ٢٬٣٤٥', 64), drawn('1,230 points', 100)]));
    expect(raw.nodes.map((n) => [n.nodeId, n.text])).toEqual([['1:2', '٢،٣٤٥'], ['1:3', '1230 points']]);
  });

  it('are high when nothing of them can be seen', () => {
    const cut = { ...drawn('Redeem', 341, 26), visible: false };
    const s = screen(layer('1:4', 'Redeem', 290));
    expect(check(s, dump([cut]))).toMatchObject([{ severity: 'high', nodeId: '1:4', field: 'outside' }]);
    expect(textFitDeltas(matchTexts(s, dump([cut])))).toEqual([]);
  });

  it('pair the same words by place, and are not guessed when the counts differ', () => {
    const s = screen(layer('left', 'Buy', 50, 24, 10), layer('right', 'Buy', 50, 24, 200), layer('low', 'Buy', 90));
    const three = [drawn('Buy', 90), drawn('Buy', 51, 24, '', 200), drawn('Buy', 50, 24, '', 10)];
    const found = matchTexts(s, dump(three)).nodes;
    expect(Object.fromEntries(found.map((n) => [n.nodeId, [n.x, n.y]]))).toEqual({ left: [10, 50], right: [200, 51], low: [0, 90] });
    expect(matchTexts(s, dump(three.slice(1))).nodes).toEqual([]);
  });

  it('are named when the words are not on the screen; an older dump says nothing', () => {
    const s = screen(layer('1:2', '1230 points', 64), { ...layer('1:3', 'Hidden', 90), hidden: true });
    expect(check(s, dump([drawn('1,231 points', 64)]))).toMatchObject([{ severity: 'high', nodeId: '1:2', field: 'text' }]);
    expect(check(s, { ...dump([]), texts: undefined })).toEqual([]);
  });
});

describe('fonts', () => {
  const text = (id: string, family: string, name = 'Title') => ({ id, name, font: { family } });
  const drawn = (nodeId: string, systemFont?: boolean) => ({
    nodeId, x: 0, y: 0, width: 50, height: 20,
    textStyle: { fontSize: 14, lineHeight: 20, fontWeight: 400, letterSpacing: 0, color: null, systemFont },
  });
  const dump = (...nodes: ReturnType<typeof drawn>[]) => ({ frame: { w: 360, h: 100 }, density: 2.75, nodes });
  const screen = {
    nodes: [text('1:1', 'Univers Next Arabic'), text('1:2', 'Roboto'), text('1:3', 'EMprint', 'Status Bar')],
  };

  it("flags text drawn with Android's font instead of the app's", () => {
    const found = fontDeltas(screen, dump(drawn('1:1', true), drawn('1:2', true), drawn('1:3', true)), true);
    expect(found).toMatchObject([{ severity: 'high', nodeId: '1:1', field: 'fontFamily' }]);
  });

  it("accepts the app's font, an app without fonts, and an older dump", () => {
    expect(fontDeltas(screen, dump(drawn('1:1', false)), true)).toEqual([]);
    expect(fontDeltas(screen, dump(drawn('1:1', true)), false)).toEqual([]);
    expect(fontDeltas(screen, dump(drawn('1:1')), true)).toEqual([]);
  });

  it('knows that an app has fonts from a library when another text uses one', () => {
    const raw = dump(drawn('1:1', true), drawn('1:9', false));
    expect(fontDeltas(screen, raw, false)).toHaveLength(1);
  });

  it('finds the fonts an app ships, not those of a build', async () => {
    expect(await appHasFonts(write(tmp(), { 'common/src/main/res/font/a.ttf': '' }))).toBe(true);
    expect(await appHasFonts(write(tmp(), { 'app/build/x/res/font/a.ttf': '', 'app/font/a.ttf': '' }))).toBe(false);
  });
});

describe('Compose rules', () => {
  it('reach Claude, and name no project', () => {
    const rules = composeRules();
    const told = composeAdapter.agentInstructions({
      repoDir: '/r', module: 'app', locale: 'ar', testTask: null, theme: null, frames: [],
    });
    expect(told).toContain(rules);
    for (const n of [1, 2, 3, 4]) expect(rules).toMatch(new RegExp(`^## ${n}\\. `, 'm'));
    expect(rules).not.toMatch(/mobil|trianglz|univers|emprint/i);
    expect(rules).not.toContain('<!--');
  });
});

describe('app theme', () => {
  const ACTIVITY = `package com.example.home
import com.example.lib.ui.BaseTheme
class HomeActivity : ComponentActivity() {
    @Inject lateinit var baseTheme: BaseTheme
    override fun onCreate(b: Bundle?) {
        setContent {
            val focus = LocalFocusManager.current
            baseTheme.Base_Theme(darkTheme = false) { Home() }
        }
    }
}`;
  const OVERLAY = 'class Overlay { fun show() { view.setContent { TrackingOverlay() } } }';

  it('finds what the Activities wrap their screens in, and the library class it comes from', async () => {
    const repo = write(tmp(), {
      'app/src/main/java/com/example/home/HomeActivity.kt': ACTIVITY,
      'app/src/main/java/com/example/home/Overlay.kt': OVERLAY,
      'app/build/tmp/Old.kt': 'setContent { OldTheme { } }',
    });
    expect(await findAppTheme(repo)).toEqual({
      call: 'baseTheme.Base_Theme',
      name: 'Base_Theme',
      type: 'com.example.lib.ui.BaseTheme',
      file: 'app/src/main/java/com/example/home/HomeActivity.kt',
    });
  });

  it('finds a plain theme composable and returns null when there is none', async () => {
    const plain = write(tmp(), { 'a/src/main/java/M.kt': 'import x.y.ShopTheme\nsetContent {\n ShopTheme { App() } }' });
    expect(await findAppTheme(plain)).toEqual({ call: 'ShopTheme', name: 'ShopTheme', type: 'x.y.ShopTheme', file: 'a/src/main/java/M.kt' });
    expect(await findAppTheme(write(tmp(), { 'a/M.kt': 'setContent { App() }' }))).toBeNull();
  });

  it('refuses a ProjectTheme that skips the app theme, unless it says why', () => {
    const theme = { call: 'baseTheme.Base_Theme', name: 'Base_Theme', type: 'com.example.lib.ui.BaseTheme', file: 'A.kt' };
    const wrap = (body: string) => `fun ProjectTheme(content: @Composable () -> Unit) {\n${body}\n}`;
    const msg = themeProblem(wrap('MaterialTheme(typography = Typography) { content() }'), theme, 'public class BaseTheme {}');
    expect(msg).toContain('Base_Theme');
    expect(msg).toContain('A.kt');
    expect(msg).toMatch(/compiles/);
    expect(msg).toContain('public class BaseTheme {}');
    expect(themeProblem(wrap('BaseTheme().apply { }.Base_Theme(darkTheme = false) { content() }'), theme, null)).toBeNull();
    expect(themeProblem(wrap('// Base_Theme\nMaterialTheme { content() }'), theme, null)).not.toBeNull();
    expect(themeProblem('// ui-machine: no app theme: it lives in :app\n' + wrap('content()'), theme, null)).toBeNull();
  });
});

describe('build helpers', () => {
  it('picks the newest JDK', () => {
    const jvm = tmp();
    for (const d of ['java-1.8.0-openjdk-amd64', 'java-17-openjdk-amd64', 'openjdk-21', 'default-java']) {
      write(jvm, { [`${d}/bin/java`]: '' });
    }
    expect(newestJava(jvm)).toBe(join(jvm, 'openjdk-21', 'bin', 'java'));
    expect(newestJava(join(jvm, 'none'))).toBeNull();
  });

  it('picks the unit-test task', () => {
    expect(pickTestTask('testDebugUnitTest - x\ntestReleaseUnitTest')).toBe('testDebugUnitTest');
    expect(pickTestTask('testProdDebugUnitTest\ntestStgDebugUnitTest')).toBe('testProdDebugUnitTest');
    expect(pickTestTask('assemble')).toBeNull();
  });

  it('keeps only the lines that explain a failure', () => {
    expect(
      gradleErrors('ok\ne: Foo.kt:3 Unresolved reference\nnoise\n* What went wrong:\nCompilation failed'),
    ).toBe('e: Foo.kt:3 Unresolved reference\n* What went wrong:\nCompilation failed');
  });

  it('recognizes a refused download of private libraries', () => {
    expect(
      composeAdapter.looksLikeMissingSecrets(
        "Could not GET 'https://repo/x.pom'. Received status code 401 from server",
      ),
    ).toBe(true);
    expect(composeAdapter.looksLikeMissingSecrets('e: Unresolved reference: Foo')).toBe(false);
  });
});

describe('composeBuildRunner', () => {
  async function setup(gradle: 'ok' | 'compile-error' | 'draw-error' | 'hangs', extra: Record<string, string> = {}) {
    const mode: { gradle: typeof gradle; texts?: object[]; tag?: string; module?: string } = { gradle };
    const root = tmp();
    const shared = join(root, 'shared');
    const priv = join(root, 'private');
    const out = join(root, 'out');
    write(shared, {
      'design/export/pages/P/Card__1_1.json': JSON.stringify(SCREEN),
      'settings.gradle': "include ':app'",
      'app/build.gradle': '',
      ...extra,
    });
    await writeRenderFiles({
      repoDir: shared,
      module: 'app',
      locale: 'ar',
      testTask: 'testDebugUnitTest',
      theme: null,
      frames: [
        {
          nodeId: '1:1',
          state: 'Won',
          isDefault: true,
          screenFile: 'design/export/pages/P/Card__1_1.json',
          referencePng: null,
        },
      ],
    });
    const png = await sharp({ create: { width: 30, height: 20, channels: 3, background: '#ffffff' } })
      .png()
      .toBuffer();
    const calls: string[] = [];
    const runner = composeBuildRunner({
      sharedRepo: shared,
      privateRepo: priv,
      outDir: out,
      logDir: join(root, 'log'),
      harnessDir: '/h',
      pluginDir: '/p',
      exec: async (cmd, args, { env }) => {
        calls.push(`${cmd} ${args.join(' ')}`);
        if (cmd === 'rsync') {
          cpSync(shared, priv, { recursive: true });
          return { code: 0, output: '' };
        }
        if (cmd === 'bash') {
          if (args.includes(':lib:tasks')) return { code: 0, output: 'compileProdDebugKotlin - x\ncompileDebugKotlin - y' };
          if (args.includes(':lib:compileDebugKotlin')) return { code: mode.module ? 1 : 0, output: mode.module ?? '' };
          if (mode.gradle === 'hangs') return { code: 124, output: '' };
          if (mode.gradle === 'compile-error')
            return { code: 1, output: 'e: Card.kt:1 Unresolved reference: Foo\nBUILD FAILED' };
          if (mode.gradle === 'draw-error') {
            write(priv, {
              'app/build/test-results/testDebugUnitTest/TEST-uimachine.render.UiRenderTest.xml':
                '<testcase><failure message="boom">stack</failure></testcase>',
            });
            return { code: 1, output: 'FAILED' };
          }
          mkdirSync(env.RENDER_OUT!, { recursive: true });
          writeFileSync(join(env.RENDER_OUT!, 's1.render.png'), png);
          writeFileSync(
            join(env.RENDER_OUT!, 's1.raw.json'),
            JSON.stringify({
              frame: { w: 30, h: 20 },
              density: 1,
              nodes: [{ nodeId: mode.tag ?? '1:1', x: 0, y: 0, width: 30, height: 20, bgSample: '#ffffff' }],
              texts: mode.texts,
            }),
          );
          return { code: 0, output: 'BUILD SUCCESSFUL' };
        }
        // bun verify-screen.js
        const verify = join(priv, 'design', 'verify');
        mkdirSync(verify, { recursive: true });
        if (args.includes('--expect'))
          writeFileSync(
            join(verify, 'Card__1_1.expected.json'),
            JSON.stringify({ nodes: [{ nodeId: '1:1', type: 'FRAME' }] }),
          );
        else
          writeFileSync(
            join(verify, 'Card__1_1.report.json'),
            JSON.stringify({ verdict: 'pass', headline: 'all match', deltas: [] }),
          );
        return { code: 0, output: '' };
      },
    });
    return { runner, calls, priv, out, mode, shared };
  }

  it('stops a build that hangs, and the Gradle that goes on behind it', async () => {
    const { runner, calls } = await setup('hangs');
    expect(await runner.render()).toMatchObject({ ok: false, kind: 'too-long', log: expect.stringContaining('60 minutes') });
    expect(calls.at(-1)).toBe('pkill -9 -f GradleDaemon');
  });

  it('builds on a private copy, measures every state and makes the pictures', async () => {
    const { runner, calls, priv, out } = await setup('ok');
    const r = await runner.render();
    expect(r).toMatchObject({
      ok: true,
      states: [{ state: 'Won', verdict: 'pass', sideBySidePng: 's1/side-by-side.png' }],
    });
    expect(calls[1]).toContain(':app:testDebugUnitTest --tests uimachine.render.UiRenderTest');
    expect(calls[1]).toContain(
      '-I /h/ui.init.gradle'.replace(/\//g, process.platform === 'win32' ? '\\' : '/'),
    );
    expect(readFileSync(join(priv, 'local.properties'), 'utf8')).toMatch(/^sdk\.dir=/);
    expect(existsSync(join(out, 's1', 'side-by-side.png'))).toBe(true);
    expect(existsSync(join(out, 'verify', 'Card__1_1.expected.json'))).toBe(true);
    expect(existsSync(join(out, 'gradle.log'))).toBe(false); // the log can hold secrets: never shared
  });

  it('measures a text without a tag, and tells how to fix one that is too tall', async () => {
    const { runner, mode } = await setup('ok');
    mode.texts = [{ nodeId: '', x: 0, y: 0, width: 20, height: 38, text: 'تحدي', textStyle: { fontSize: 14, lineHeight: 20, fontWeight: 400, letterSpacing: 0, color: null, lineCount: 1 } }];
    const r = await runner.render();
    expect(r).toMatchObject({ ok: true, tips: [expect.stringContaining('Trim.Both')] });
    expect(r.ok && r.states[0]).toMatchObject({ verdict: 'fail' });
    expect(r.ok && r.states[0]!.deltas).toContainEqual(expect.objectContaining({ nodeId: '1:3', field: 'height', actual: 38 }));
  });

  it("builds the other modules Claude changed, and says when one does not", async () => {
    const lib = 'lib/src/main/java/Home.kt';
    const { runner, calls, mode, shared } = await setup('ok', { 'settings.gradle': "include ':app', ':lib'", 'lib/build.gradle': '', [lib]: 'fun a() = 1' });
    await runner.firstBuild();
    expect(calls.join()).not.toContain(':lib:');
    write(shared, { [lib]: 'fun a() = b()' });
    expect(await runner.render()).toMatchObject({ ok: true, review: [] });
    mode.module = 'e: Home.kt:1 Unresolved reference: b';
    expect(await runner.render()).toMatchObject({ ok: true, review: [expect.stringMatching(/`lib` was changed and does not build: e: Home\.kt:1 Unresolved/)] });
    expect(calls.filter((c) => c.includes(':lib:tasks'))).toHaveLength(1);
    expect(calls.filter((c) => c.includes(':lib:compileDebugKotlin'))).toHaveLength(2);
  });

  it('measures layers by readable tags, and explains a wrong list before it builds', async () => {
    const { runner, calls, mode, shared } = await setup('ok');
    mode.tag = 'card';
    const list = (text: string) => write(shared, { 'design/render/layers.json': text });
    list('{"s1": {"card": "1:1", "gone": "1:3", "typo": "9:9"}}');
    const r = await runner.render();
    expect(r.ok && r.tips).toEqual([expect.stringMatching(/s1: "gone" \(1:3\): nothing.*"typo": Figma has no layer 9:9/)]);
    const measured = JSON.parse(readFileSync(join(shared, '..', 'private/design/verify/Card__1_1.measured.json'), 'utf8')) as { nodes: Array<{ nodeId: string }> };
    expect(measured.nodes.map((n) => n.nodeId)).toEqual(['1:1']);
    const built = calls.filter((c) => c.startsWith('bash')).length;
    list('{"s1": {"card": "1:1",}}');
    expect(await runner.render()).toMatchObject({ ok: false, log: expect.stringMatching(/layers\.json cannot be used: it is not valid JSON/) });
    expect(calls.filter((c) => c.startsWith('bash'))).toHaveLength(built);
  });

  it("refuses to measure Claude's work until ProjectTheme uses the app's theme, but not the first build", async () => {
    const activity = { 'app/src/main/java/A.kt': 'import lib.ShopTheme\nsetContent { ShopTheme { App() } }' };
    const { runner, calls } = await setup('ok', activity);
    expect(await runner.firstBuild()).toMatchObject({ ok: true });
    const r = await runner.render();
    expect(r).toMatchObject({ ok: false, kind: 'draw-failed', log: expect.stringContaining('ShopTheme') });
    expect(calls.filter((c) => c.startsWith('bash'))).toHaveLength(1); // only the first build drew
  });

  it('never reports an old drawing error again: each try starts without the last test results', async () => {
    const { runner, mode } = await setup('draw-error');
    expect(await runner.render()).toMatchObject({ kind: 'draw-failed' });
    mode.gradle = 'compile-error';
    expect(await runner.render()).toMatchObject({ kind: 'build-failed', log: expect.stringContaining('Unresolved') });
    mode.gradle = 'ok';
    expect(await runner.render()).toMatchObject({ ok: true });
  });

  it('tells a compile error from a drawing error', async () => {
    expect(await (await setup('compile-error')).runner.render()).toMatchObject({
      ok: false,
      kind: 'build-failed',
      log: expect.stringContaining('Unresolved reference'),
    });
    expect(await (await setup('draw-error')).runner.render()).toMatchObject({
      ok: false,
      kind: 'draw-failed',
      log: expect.stringContaining('boom'),
    });
  });
});

describe('Figma ids and the app', () => {
  it('are found in new code only, and a time is no id', () => {
    const ids = new Set(['59395:83022', '10:30']);
    const find = (before: string, text: string) => figmaIdFindings(new Map([['a.kt', before]]), [{ file: 'a.kt', text }], ids);
    expect(find('', 'val a = "59395:83022"')).toEqual([expect.stringContaining('layers.json')]);
    expect(find('val a = "59395:83022"', 'val a = "59395:83022"\nval b = 1')).toEqual([]);
    expect(find('', 'val open = "09:15"\n// "59395:83022"')).toEqual([]);
  });

  it('are put in place of the tags; the tags of the app itself stay', () => {
    const node = (nodeId: string) => ({ nodeId, x: 0, y: 0, width: 1, height: 1 });
    const raw = { frame: { w: 1, h: 1 }, density: 1, nodes: [node('card'), node('home_welcome'), node('toString')] };
    expect(withFigmaIds(raw, { card: '1:1' }).nodes.map((n) => n.nodeId)).toEqual(['1:1', 'home_welcome', 'toString']);
    expect(uselessTags(SCREEN, raw, { card: '1:1' })).toEqual([]);
    expect(parseLayerTags('{"s1": ["1:1"]}')).toHaveProperty('problem');
  });
});

describe('modules', () => {
  it('are told from the path, the closest one first', () => {
    const modules = ['feature', 'feature:home', 'app'];
    expect(moduleOfFile('feature/home/src/A.kt', modules)).toBe('feature:home');
    expect(moduleOfFile('feature/src/A.kt', modules)).toBe('feature');
    expect(moduleOfFile('buildSrc/A.kt', modules)).toBeNull();
  });

  it('are compiled in the variant the screen is drawn in, or the closest there is', () => {
    const pick = (...tasks: string[]) => pickCompileTask(tasks.map((t) => `${t} - Compiles`).join('\n'), 'testStgDebugUnitTest');
    expect(pick('compileProdDebugKotlin', 'compileStgDebugKotlin', 'compileStgDebugUnitTestKotlin')).toBe('compileStgDebugKotlin');
    expect(pick('compileDebugKotlin', 'compileReleaseKotlin')).toBe('compileDebugKotlin');
    expect(pick('compileKotlin', 'compileTestKotlin')).toBe('compileKotlin');
    expect(pick('assemble')).toBeNull();
  });
});

describe('UiRenderTest edits', () => {
  const before = renderTestSource({
    module: 'common',
    testTask: null,
    locale: 'ar',
    states: [
      { key: 's1', state: 'Won', nodeId: '1:2', screenFile: 'a.json', referencePng: null, width: 360, height: 640, statusBar: 0 },
      { key: 's2', state: 'Lost', nodeId: '1:3', screenFile: 'b.json', referencePng: null, width: 360, height: 640, statusBar: 0 },
    ],
  });
  const callSample = (src: string) =>
    src.replace(/^\s*androidx\.compose\.foundation\.text\.BasicText\(.*CALL (s\d).*$/gm, (_l, k: string) => {
      const name = k === 's1' ? 'Won' : 'Lost';
      return `        ProjectTheme {\n            CardSample(state = "${name}")\n        } // CALL ${k}`;
    });
  const withImport = (src: string) =>
    src.replace('import org.junit.Test', 'import org.junit.Test\nimport com.app.ui.CardSample');

  it('allows the CALL lines (even over several lines) and imports', () => {
    expect(checkRenderTestEdit(before, withImport(callSample(before)))).toBeNull();
  });

  it('refuses a change to the frame size, the device or the test list', () => {
    const ok = withImport(callSample(before));
    expect(checkRenderTestEdit(before, ok.replace('frameW = 360', 'frameW = 400'))).toMatch(/only the lines marked CALL/);
    expect(checkRenderTestEdit(before, ok.replace('440dpi', '320dpi'))).toMatch(/only the lines marked CALL/);
    expect(checkRenderTestEdit(before, ok.replace(/@Test\s+@Config[^\n]*\n\s*fun s2[\s\S]*?\n {4}}\n/, ''))).toMatch(
      /only the lines marked CALL/,
    );
  });

  it('refuses test set-up added inside a test body', () => {
    const sneaky = callSample(before).replace(
      'CardSample(state = "Lost")',
      'CardSample(state = "Lost")\n        }\n    }\n    @org.junit.Before fun cheat() {\n        run {',
    );
    expect(checkRenderTestEdit(before, sneaky)).toMatch(/set-up, rules or classes/);
  });

  it('the adapter keeps only these files and the plan', () => {
    expect(composeAdapter.agentEditable).toEqual([
      'design/render/ProjectTheme.kt',
      'design/render/UiRenderTest.kt',
      'design/render/layers.json',
      'design/plan.md',
    ]);
    expect(composeAdapter.checkAgentEdit?.('design/render/ProjectTheme.kt', 'a', 'b')).toBeNull();
  });
});

describe('skillTopic', () => {
  it('knows a Compose UI skill from other subjects', () => {
    const about = (text: string) => composeAdapter.skillTopic!.test(text);
    expect(about('Rules for Jetpack Compose screens')).toBe(true);
    expect(about('ACTIVATE when code touches @Composable functions')).toBe(true);
    expect(about('Navigation with Compose Destinations')).toBe(false);
    expect(about('Start the servers with docker compose')).toBe(false);
  });
});

describe("the app's names for a screen", () => {
  const src = (file: string, text: string): SourceFile => ({ file, text });
  const THEME = [
    src('theme/Color.kt', 'val Brand = Color(0xFF0045A1)\nval Soft = Color(0x80FFFFFF)'),
    src(
      'theme/Dimens.kt',
      `class D : Base {
    override val buttonHeight: Dp
        get() = 50.dp
}
val Base.gapSmall get() = 8.dp
val Base.gapLarge get() = 16.dp
val Base.iconMedium get() = 24.dp
val Base.dot: Dp get() = 4.dp`,
    ),
    src('Screen.kt', 'val local = 16.dp'),
    src(
      'theme/Shape.kt',
      'val S = Shapes(small = RoundedCornerShape(10.dp), medium = RoundedCornerShape(12.dp))\nval Shapes.mid: CornerBasedShape\n  get() =\n    RoundedCornerShape(16.dp)',
    ),
    src(
      'theme/Type.kt',
      `val T = Typography(
  body2 = TextStyle(fontWeight = FontWeight.Normal, fontSize = 14.sp, platformStyle = PlatformTextStyle(includeFontPadding = false)),
  button = TextStyle(color = Color.White, fontWeight = FontWeight.W600, fontSize = 16.sp),
)`,
    ),
  ];

  it('looks up only the values the screen has', () => {
    const md = appNamesMarkdown(
      appNames(THEME),
      screenValues([
        {
          id: '1',
          radius: 16,
          fills: [{ color: '#0045a1' }],
          layout: { gap: 16, padding: [8, 8, 8, 7] },
          children: [
            { id: '2', font: { size: 14, weight: 'Bold', weightValue: 600, color: '#0c479d' } },
            { id: '3', asset: 'x.svg', box: { w: 24, h: 24 }, fills: [{ color: '#123456' }] },
            { id: '4', hidden: true, layout: { gap: 50 } },
            { id: '5', name: 'Status Bar', layout: { gap: 50 } },
          ],
        } as never,
      ]),
    );
    expect(md).toContain('| #0045A1 | `Brand` (theme/Color.kt) |');
    expect(md).toContain('| #0C479D | no name: add one; close, but not the same: `Brand` #0045A1 |');
    expect(md).toContain('| 16 | `gapLarge` |');
    expect(md).toContain('| 7 | 8 (sizes are even): `gapSmall` |');
    expect(md).toContain('| 24 | `iconMedium` |');
    expect(md).toContain('| 16 | `mid` |');
    expect(md).toContain('| 14/600 | same size, other weight: `body2 14/400` |');
    for (const other of ['buttonHeight', '123456', '`local`', 'Soft']) expect(md).not.toContain(other);
  });

  it('puts the name the app really uses first', () => {
    const names = appNames([...THEME, src('Other.kt', 'val a = MaterialTheme.dimens.wide\nval b = dimens.wide'), src('D2.kt',
      ['rare', 'wide', 'x1', 'x2', 'x3'].map((n, i) => `val B.${n} get() = ${i < 2 ? 16 : 90}.dp`).join('\n'))]);
    expect(names.sizes.filter((s) => s.value === 16).map((s) => s.name)[0]).toBe('wide');
  });

  it('lists shared composables, most used first', () => {
    const list = appComponents([
      src('Bar.kt', '@Composable\nfun BottomBar(x: Int) {}\n@Composable private fun Part() {}\n@Preview @Composable fun BarPreview() {}'),
      src('Text.kt', '@Composable\ninternal fun TextItem(t: String) {}'),
      src('A.kt', '@Composable fun A() { TextItem("a"); BottomBar(1) }'),
      src('B.kt', '@Composable fun B() { TextItem("b") /* BottomBar( */ }'),
    ]);
    expect(list.map((c) => [c.name, c.usedIn])).toEqual([
      ['TextItem', 2],
      ['BottomBar', 1],
      ['A', 0],
      ['B', 0],
    ]);
  });
});

describe('codeFindings', () => {
  const check = (text: string, before = new Map<string, string>(), rules = {}) =>
    codeFindings(before, [{ file: 'a/Screen.kt', text }], rules).join('\n');

  it('finds what has a clear yes or no', () => {
    const found = check(
      [
        'import androidx.compose.ui.graphics.Color',
        '@Composable fun S() {',
        '  Box(Modifier.background(Color(0xFF112233)).padding(16.dp))',
        '  Text("a", style = TextStyle(',
        '    fontSize = 18.sp))',
        '  CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {}',
        '  val w: androidx.compose.ui.unit.Dp = 3.dp',
        '  Image(painterResource(R.drawable.x), null)',
        '}',
      ].join('\n'),
      undefined,
      { avoid: [{ text: 'painterResource(', use: 'use ImageFromRes' }], sizes: [{ value: 16, name: 'gapLarge', file: 'D.kt' }], shapes: [], textStyles: [] },
    );
    expect(found).toMatch(/Screen\.kt:3 - a colour written/);
    expect(found).toMatch(/Screen\.kt:4 - a `TextStyle/);
    expect(found).toMatch(/Screen\.kt:6 - the direction/);
    expect(found).toMatch(/Screen\.kt:7 - a full package name/);
    expect(found).toMatch(/Screen\.kt:8 - the team does not use `painterResource\(`.*ImageFromRes/);
    expect(found).toMatch(/Screen\.kt:3 - gaps and paddings written as numbers.*16 = gapLarge/);
  });

  it('knows the only line style that makes a line as short as in Figma', () => {
    const style = (trim: string, mode: string) =>
      check(`val s = LineHeightStyle(\n  alignment = LineHeightStyle.Alignment.Center,\n  trim = LineHeightStyle.Trim.${trim},\n  mode = LineHeightStyle.Mode.${mode},\n)`);
    expect(style('None', 'Tight')).toMatch(/Screen\.kt:1 - `Mode\.Tight` without `Trim\.Both`/);
    expect(style('Both', 'Tight')).toBe('');
    expect(style('None', 'Fixed')).toBe('');
  });

  it('names a size only where the kind is certain', () => {
    const rules = {
      sizes: [
        { value: 44, name: 'filterHeight', file: 'D.kt' },
        { value: 16, name: 'gapLarge', file: 'D.kt' },
        { value: 24, name: 'iconMedium', file: 'D.kt' },
      ],
      shapes: [{ value: 16, name: 'mediumPlus', file: 'S.kt' }],
    };
    const found = check(
      ['.height(44.dp)', '.size(44.dp)', '.padding(top = 24.dp)', '.size(24.dp)', 'private val S = RoundedCornerShape(16.dp)'].join('\n'),
      undefined,
      rules,
    );
    expect(found.split('\n')).toHaveLength(3);
    expect(found).toMatch(/kt:1, 2, 3 - a size written in the code.*add one to D\.kt or S\.kt/);
    expect(found).toMatch(/kt:4 - icon sizes.*24 = iconMedium/);
    expect(found).toMatch(/kt:5 - corners.*16 = mediumPlus/);
  });

  it('wants no size that was made for another feature', () => {
    const src = (file: string, text: string) => ({ file, text });
    const names = appNames([
      src('theme/Dimens.kt', ['profileFilterHeight', 'gapA', 'gapB', 'spaceWide', 'tutorialArrow'].map((n) => `val D.${n} get() = 44.dp`).join('\n')),
      src('driver_profile/Filter.kt', 'Modifier.height(dimens.profileFilterHeight)'),
      src('spaces/A.kt', 'dimens.spaceWide'),
      src('in_app_tutorial/Tip.kt', 'x'),
    ]);
    expect(names.sizes.filter((s) => s.feature).map((s) => [s.name, s.feature])).toEqual([['profileFilterHeight', 'profile'], ['tutorialArrow', 'tutorial']]);
    const use = 'Modifier.height(dimens.profileFilterHeight).width(dimens.spaceWide)';
    const find = (file: string) => codeFindings(new Map(), [{ file, text: use }], names);
    expect(find('home/Card.kt')).toEqual([expect.stringMatching(/a size of another feature.*profileFilterHeight is for profile\).*Dimens\.kt/)]);
    expect(find('profile/Edit.kt')).toEqual([]);
    const md = appNamesMarkdown(names, screenValues([{ id: '1', layout: { gap: 44 } }] as never));
    expect(md).toMatch(/\| 44 \| `spaceWide`, `gapA`, `gapB`, `profileFilterHeight` \(only for profile\)/);
  });

  it('leaves good code, comments and the code that was there before alone', () => {
    const old = 'val x = 1\nBox(Modifier.background(Color(0xFF112233)))';
    expect(check(`${old}\nval Gold = Color(0xFFF3D980)\n// Color(0xFF000000)\nTextStyle(fontFamily = f)`, new Map([['a/Screen.kt', old]]))).toBe('');
  });

  const THEME = {
    colors: ['Mercury', 'Sand', 'Night'].map((name, i) => ({ name, hex: ['#E5E5E5', '#FFF3D9', '#092650'][i]!, file: 'app/src/main/Color.kt' })),
    sizes: [{ value: 4, name: 'gapTiny', file: 'app/src/main/Dimens.kt' }],
    shapes: [],
    textStyles: [{ name: 'caption', size: 12, weight: 400, file: 'app/src/main/Type.kt' }],
  };
  const inFile = (file: string, text: string) => codeFindings(new Map(), [{ file, text }], THEME).join('\n');

  it("wants every value to be a name of the app's theme", () => {
    const screen = 'app/src/main/Card.kt';
    expect(inFile(screen, 'Box(Modifier.background(Color.White.copy(alpha = 0.1f)))')).toMatch(/a colour written in the code.*Color\.kt/);
    expect(inFile(screen, 'Box(Modifier.background(Sand.copy(alpha = 0.5F)))')).toMatch(/a colour written in the code/);
    expect(inFile(screen, 'Text(style = caption.copy(color = Sand))')).toBe('');
    expect(inFile(screen, 'val Glass = Color(0x1AFFFFFF)')).toMatch(/a colour written in the code/);
    expect(inFile(screen, 'private val LabelGap = 14.dp')).toMatch(/a size written in the code.*Dimens\.kt/);
    expect(inFile(screen, 'private val LabelSize = 15.sp')).toMatch(/a text size written in the code.*Type\.kt/);
    expect(inFile(screen, 'Box(Modifier.background(Color.Transparent).border(1.dp, line))')).toBe('');
    expect(inFile('app/src/main/CardSamples.kt', 'Box(Modifier.width(360.dp))')).toBe('');
    expect(inFile('app/src/main/Color.kt', 'val Glass = Color(0x1AFFFFFF)')).toBe('');
    expect(inFile('app/src/main/Dimens.kt', 'val BaseDimens.labelGap get() = 14.dp')).toBe('');
  });

  it('finds a second name for a colour, only where this module surely sees the first', () => {
    const again = 'val Gallery = Color(0xFFE5E5E5)';
    expect(inFile('app/src/main/Color.kt', again)).toMatch(/a second name.*`Mercury`/);
    const other = { ...THEME, colors: [...THEME.colors, ...THEME.colors.map((c) => ({ ...c, hex: '#000000', file: 'lib/src/main/Colors.kt' }))] };
    expect(codeFindings(new Map(), [{ file: 'lib/src/main/Colors.kt', text: again }], other)).toEqual([]);
  });

  it('wants even sizes, also in the theme, but leaves lines alone', () => {
    expect([1, 2.5, 3, 5, 6, 14.75, 26.22, 145].map(evenSize)).toEqual([1, 2, 4, 6, 6, 14, 26, 146]);
    expect(inFile('app/src/main/Dimens.kt', 'val BaseDimens.tiny get() = 3.dp')).toMatch(/an odd size/);
    expect(inFile('app/src/main/Card.kt', 'Divider(thickness = 3.dp)')).toBe('');
  });

  it('sees what the team avoids in an import too', () => {
    expect(check('import androidx.compose.material3.Text', undefined, { avoid: [{ text: 'compose.material3.', use: 'Material 2' }] })).toMatch(/Material 2/);
  });

  it('asks to split a very long file', () => {
    expect(check('val a = 1\n'.repeat(500))).toMatch(/lines in one file/);
  });

  it('finds the clock and battery drawn by the screen', () => {
    const raw = { frame: { w: 1, h: 1 }, density: 1, nodes: [{ nodeId: '1:2', x: 0, y: 0, width: 1, height: 1 }] };
    expect(builtPhoneChrome(SCREEN, raw)).toEqual(['Status Bar']);
    expect(builtPhoneChrome(SCREEN, { ...raw, nodes: [] })).toEqual([]);
  });
});

describe('layers without a tag', () => {
  const solid = [{ type: 'solid' }];
  // A button on the page at 100,200: an icon, a gap of 8 and a label, in the middle.
  const button = {
    id: 'b', name: 'Button', type: 'FRAME', box: { w: 100, h: 40 }, fills: solid,
    layout: { display: 'flex', flexDirection: 'row', gap: 8, padding: [10, 10, 10, 10], justifyContent: 'center', alignItems: 'center' },
    children: [
      { id: 'i', name: 'Icon', type: 'INSTANCE', asset: true, box: { w: 20, h: 20 } },
      { id: 't', name: 'Label', type: 'TEXT', text: 'Go', box: { w: 32, h: 16 } },
    ],
  };
  const screen = {
    nodes: [{
      id: 'f', name: 'Card', type: 'FRAME', box: { w: 300, h: 100, x: 100, y: 200 },
      layout: { display: 'flex', flexDirection: 'column', gap: 10, padding: [20, 20, 20, 20] }, children: [button],
    }],
  };
  const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
  const label = { ...box(68, 32, 32, 16), nodeId: 't', text: 'Go', textStyle: { fontSize: 14, lineHeight: 16, fontWeight: 400, letterSpacing: 0, color: null } };
  const raw = (...boxes: ReturnType<typeof box>[]) => ({
    frame: { w: 300, h: 100 }, density: 1, nodes: [{ ...box(0, 0, 300, 100), nodeId: 'f' }, label], texts: [], boxes,
  });

  it('have a place that follows from the rows and columns of the design', () => {
    const at = designPlaces(screen);
    expect(at.get('b')).toEqual(box(20, 20, 100, 40));
    expect(at.get('i')).toEqual(box(40, 30, 20, 20));
    expect(at.get('t')).toEqual(box(68, 32, 32, 16));
  });

  it('are found by the words inside them and by their place', () => {
    const found = matchPlaces(screen, raw(box(0, 0, 300, 100), box(20, 20, 104, 40), box(41, 30, 20, 20)));
    expect(found.nodes.filter((n) => n.matchedBy === 'place').map((n) => [n.nodeId, n.x, n.width])).toEqual([['b', 20, 104], ['i', 41, 20]]);
    expect(placeDeltas(screen, found)).toEqual([]);
  });

  it('are still found when something above pushed them down, next to their label', () => {
    const low = { ...raw(box(20, 60, 100, 40), box(40, 70, 20, 20)), nodes: [{ ...box(0, 0, 300, 140), nodeId: 'f' }, { ...label, y: 72 }] };
    const found = matchPlaces(screen, low);
    expect(found.nodes.filter((n) => n.matchedBy === 'place').map((n) => [n.nodeId, n.y])).toEqual([['b', 60], ['i', 70]]);
    expect(placeDeltas(screen, found)).toEqual([]);
  });

  it('are a fault when an icon is on the other side; an older dump says nothing', () => {
    const wrong = matchPlaces(screen, raw(box(20, 20, 100, 40), box(100, 30, 20, 20)));
    expect(placeDeltas(screen, wrong)).toMatchObject([{ severity: 'high', nodeId: 'i', field: 'place', expected: '20 x 20 at 40, 30' }]);
    const old = { ...raw(), boxes: undefined };
    expect(placeDeltas(screen, matchPlaces(screen, old))).toEqual([]);
  });
});

describe('a drawing of many layers', () => {
  const line = (id: string, x: number) => ({ id, name: 'Vector', type: 'VECTOR', asset: true, absolute: true, box: { w: 10, h: 10, x: 100 + x, y: 100 } });
  const pattern = { id: 'p', name: 'Pattern', type: 'FRAME', box: { w: 300, h: 100, x: 100, y: 100 }, fills: [{ type: 'solid' }], children: [line('v1', 0), line('v2', 150)] };
  const screenOf = (...children: object[]) =>
    ({ nodes: [{ id: 'f', name: 'Card', type: 'FRAME', box: { w: 300, h: 100, x: 100, y: 100 }, children }] }) as Parameters<typeof withPictures>[0];
  const raw = (node: object) => ({
    frame: { w: 300, h: 100 }, density: 1, texts: [], boxes: [],
    nodes: [{ nodeId: 'f', x: 0, y: 0, width: 300, height: 100 }, { nodeId: 'p', x: 0, y: 0, width: 300, height: 100, ...node }],
  });
  const missing = (screen: Parameters<typeof withPictures>[0], node: object) => {
    const seen = withPictures(screen, raw(node));
    return placeDeltas(seen, matchPlaces(seen, raw(node))).map((d) => d.nodeId);
  };

  it('is one layer when the app shows it as one image', () => {
    expect(missing(screenOf(pattern), { picture: true })).toEqual([]);
    expect(iconSizeDeltas(withPictures(screenOf(pattern), raw({ picture: true })), raw({ picture: true, width: 200 }))).toMatchObject([{ nodeId: 'p', severity: 'high' }]);
  });

  it('still answers for every layer when there is no image, or when it has words', () => {
    expect(missing(screenOf(pattern), {})).toEqual(['v1', 'v2']);
    const words = { ...pattern, children: [...pattern.children, { id: 't', type: 'TEXT', text: 'Go', box: { w: 9, h: 9 } }] };
    expect(missing(screenOf(words), { picture: true })).toEqual(['v1', 'v2']);
  });
});

describe('withEvenSizes', () => {
  const screen = { nodes: [{ id: '1', layout: { display: 'flex', gap: 5, padding: [3, 12, 3, 12] } }] };
  const delta = (field: string, expected: number, actual: number) => ({ severity: 'high' as const, nodeId: '1', field, expected, actual });

  it('does not call the rounding of odd sizes a fault, and hides nothing bigger', () => {
    const got = withEvenSizes(screen, [delta('height', 22, 24), delta('height', 22, 30), delta('fontSize', 14, 15)]);
    expect(got.map((d) => d.severity)).toEqual(['low', 'high', 'high']);
    expect(withEvenSizes({ nodes: [{ id: '1' }] }, [delta('height', 22, 24)])[0]!.severity).toBe('high');
  });
});
