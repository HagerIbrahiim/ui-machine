import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  composeAdapter,
  listGradleModules,
  renderTestSource,
  usesCompose,
  writeRenderFiles,
} from '@uim/adapter-compose';
import { composeBuildRunner, gradleErrors, newestJava, pickTestTask } from '@uim/adapter-compose/build';
import { iconSizeDeltas, rawToMeasured } from '../src/raw-to-measured.ts';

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
        { id: '1:3', name: 'Title', type: 'TEXT', box: { w: 100, h: 20 }, characters: 'تحدي' },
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
  async function setup(gradle: 'ok' | 'compile-error' | 'draw-error') {
    const root = tmp();
    const shared = join(root, 'shared');
    const priv = join(root, 'private');
    const out = join(root, 'out');
    write(shared, {
      'design/export/pages/P/Card__1_1.json': JSON.stringify(SCREEN),
      'settings.gradle': "include ':app'",
      'app/build.gradle': '',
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
          if (gradle === 'compile-error')
            return { code: 1, output: 'e: Card.kt:1 Unresolved reference: Foo\nBUILD FAILED' };
          if (gradle === 'draw-error') {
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
              nodes: [{ nodeId: '1:1', x: 0, y: 0, width: 30, height: 20, bgSample: '#ffffff' }],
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
    return { runner, calls, priv, out };
  }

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
