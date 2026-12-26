import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { fakeAdapter } from '@uim/adapter-fake';
import {
  CancelledError,
  Masker,
  MaskedLogger,
  REPORTS_BRANCH,
  UsageLimitError,
  runJob,
  type AgentResult,
  type JobBoxes,
  type JobRequest,
  type ProjectSecrets,
  type PullRequestInput,
  type RenderOutcome,
  type RunnerDeps,
} from '@uim/core';
import { makeRemote, sh, tempDir } from './helpers.ts';

const SECRET = 'very-secret-token-123';

interface Harness {
  deps: RunnerDeps;
  remote: string;
  prs: PullRequestInput[];
  logs: string[];
  sandboxCalls: Array<{ secrets: ProjectSecrets; claudeVolume: string }>;
  prompts: string[];
}

function setup(
  opts: {
    files?: Record<string, string>;
    agent?: (repoDir: string) => Partial<AgentResult>;
    /** What Claude does in the clean-up at the end. Nothing by default. */
    cleanUp?: (repoDir: string) => Partial<AgentResult>;
    firstBuild?: RenderOutcome;
    adapter?: Parameters<typeof fakeAdapter>[0];
    /** Called when the final check draws, to see the files it measures. */
    onRender?: (repoDir: string) => void;
    /** What the code check says at each render; the last one stays. Nothing by default. */
    reviews?: string[][];
    /** What the screen looks like, from the files. White by default. */
    colour?: (repoDir: string) => string;
  } = {},
): Harness {
  const remote = makeRemote(opts.files ?? { 'fake-stack': '', 'common/A.txt': 'a', 'feature/B.txt': 'b' });
  const jobsRoot = tempDir('uim-jobs-');
  const prs: PullRequestInput[] = [];
  const logs: string[] = [];
  const sandboxCalls: Harness['sandboxCalls'] = [];
  const prompts: string[] = [];
  let renders = 0;
  const masker = new Masker([SECRET]);

  const deps: RunnerDeps = {
    jobsRoot,
    adapters: [fakeAdapter(opts.adapter)],
    log: new MaskedLogger(masker, (kind, line) => logs.push(`${kind}: ${line}`)),
    secrets: {
      env: { PRIVATE_LIBS_TOKEN: SECRET, LIBS_USER: 'mobilawy' },
      masked: ['PRIVATE_LIBS_TOKEN'],
    },
    claude: { volume: 'claude-of-the-requester' },
    git: {
      id: 'local',
      remoteUrl: async () => remote,
      openPullRequest: async (pr) => {
        prs.push(pr);
        return { url: `local://pr/${prs.length}` };
      },
      fileUrl: (_repo, branch, path) => `local://${branch}/${path}`,
    },
    design: {
      exportFrames: async ({ nodeIds, repoDir }) => {
        mkdirSync(join(repoDir, 'design', 'export'), { recursive: true });
        return nodeIds.map((nodeId) => {
          const file = `design/export/${nodeId.replace(':', '_')}.json`;
          writeFileSync(join(repoDir, file), '{}');
          return { nodeId, screenFile: file, referencePng: null };
        });
      },
    },
    sandbox: {
      start: async ({ jobId, project, secrets, claudeVolume }) => {
        sandboxCalls.push({ secrets, claudeVolume });
        const outDir = join(jobsRoot, jobId, 'out');
        const boxes: JobBoxes = {
          firstBuild: async () => opts.firstBuild ?? { ok: true, states: [], log: 'ok' },
          render: async () => {
            opts.onRender?.(project.repoDir);
            const png = await sharp({ create: { width: 20, height: 10, channels: 3, background: opts.colour?.(project.repoDir) ?? '#ffffff' } }).png().toBuffer();
            const states = project.frames.map((f) => {
              mkdirSync(join(outDir, f.state), { recursive: true });
              writeFileSync(join(outDir, f.state, 'side-by-side.png'), png);
              writeFileSync(join(outDir, f.state, 'app.png'), png);
              return {
                state: f.state,
                nodeId: f.nodeId,
                verdict: 'pass' as const,
                headline: 'no differences',
                deltas: [],
                renderPng: `${f.state}/app.png`,
                sideBySidePng: `${f.state}/side-by-side.png`,
              };
            });
            return {
              ok: true,
              states,
              log: '',
              review: opts.reviews?.[Math.min(renders++, opts.reviews.length - 1)] ?? [],
              tips: ['only for Claude'],
            };
          },
          runAgent: async (prompt) => {
            prompts.push(prompt);
            const cleaning = prompt.includes('Your only task now: take out');
            const custom = (cleaning ? opts.cleanUp : opts.agent)?.(project.repoDir) ?? {};
            if (!opts.agent && !cleaning) writeFileSync(join(project.repoDir, 'common', 'Screen.txt'), 'screen');
            return {
              exitCode: 0,
              finalMessage: 'Built it.',
              costUsd: 0.5,
              usageLimited: false,
              loginRefused: false,
              ...custom,
            };
          },
          dispose: async () => {},
        };
        return boxes;
      },
    },
  };
  return { deps, remote, prs, logs, sandboxCalls, prompts };
}

function request(over: Partial<JobRequest> = {}): JobRequest {
  return {
    id: 'job-20261220-abcdef',
    repo: 'team/app',
    requester: 'ahmed',
    target: { kind: 'new-branch', base: 'main' },
    figmaUrl: 'https://www.figma.com/design/KEY123/App?node-id=1-1',
    frames: [
      { nodeId: '1-2', state: 'Won', isDefault: true },
      { nodeId: '1-3', state: 'Lost', isDefault: false },
    ],
    screenName: 'Challenge Card',
    ...over,
  };
}

describe('runJob', () => {
  it('puts back the measuring files Claude changed before the final check', async () => {
    const seen: Record<string, string | boolean> = {};
    const h = setup({
      agent: (repo) => {
        writeFileSync(join(repo, 'common', 'Screen.txt'), 'screen');
        // Through Bash, Claude could change the design data and the measuring files.
        writeFileSync(join(repo, 'design', 'export', '1_2.json'), '{"faked":true}');
        writeFileSync(join(repo, 'design', 'render', 'states.txt'), 'all good');
        writeFileSync(join(repo, 'design', 'render', 'Extra.kt'), 'override the measuring');
        return {};
      },
      onRender: (repo) => {
        seen.export = readFileSync(join(repo, 'design', 'export', '1_2.json'), 'utf8');
        seen.states = readFileSync(join(repo, 'design', 'render', 'states.txt'), 'utf8');
        seen.extra = existsSync(join(repo, 'design', 'render', 'Extra.kt'));
      },
    });
    const result = await runJob(request(), h.deps);

    expect(result.status).toBe('done');
    expect(seen).toEqual({ export: '{}', states: 'Won\nLost', extra: false });
    expect(h.logs.join('\n')).toMatch(
      /WARNING: Claude changed the machine's measuring files.*design\/export\/1_2\.json/,
    );
  });

  it('shows in the PR what the code check still finds, without the tips for Claude', async () => {
    const h = setup({ reviews: [['Screen.kt:3 - a colour value']] });
    await runJob(request(), h.deps);
    expect(h.prs[0]!.body).toContain('- Screen.kt:3 - a colour value');
    expect(h.prs[0]!.body).not.toContain('only for Claude');
  });

  it('sends a screen with faults back until they are gone', async () => {
    const h = setup({ reviews: [['fault A', 'fault B'], ['fault B'], []] });
    const result = await runJob(request(), h.deps);
    expect(h.prompts).toHaveLength(4);
    expect(h.prompts[1]).toContain('- fault A\n- fault B');
    expect(h.prompts[1]).toContain('Built it.');
    expect(h.prompts[2]).not.toContain('fault A');
    expect(result).toMatchObject({ status: 'done', costUsd: 2 });
    expect(h.prs[0]!.title).toBe('UI: Challenge Card');
  });

  it('says that it is not finished when faults stay, and never calls it done', async () => {
    const h = setup({ reviews: [['fault A']] });
    const result = await runJob(request(), h.deps);
    expect(h.prompts).toHaveLength(4);
    expect(result).toMatchObject({ status: 'stopped', prUrl: 'local://pr/1' });
    expect(result.reason).toContain('not finished: 1 fault left');
    expect(h.prs[0]!.title).toBe('[Not finished] UI: Challenge Card');
    expect(h.prs[0]!.body).toMatch(/do not merge[\s\S]*fault A/);
  });

  it('goes back to the better version when a fix makes it worse', async () => {
    let run = 0;
    const h = setup({
      reviews: [['A'], ['A', 'B'], ['A'], ['A', 'B'], ['A']],
      agent: (repo) => {
        writeFileSync(join(repo, 'common', 'Screen.txt'), `version ${++run}`);
        if (run > 1) writeFileSync(join(repo, 'common', `Extra${run}.txt`), 'x');
        return {};
      },
    });
    const result = await runJob(request(), h.deps);
    expect(sh(h.remote, 'show', `${result.branch}:common/Screen.txt`)).toBe('version 1');
    expect(sh(h.remote, 'ls-tree', '-r', '--name-only', result.branch!)).not.toContain('Extra');
  });

  describe('the clean-up at the end', () => {
    const TAGGED = 'screen testTag';
    const cleanUp = async (clean: (repo: string) => Partial<AgentResult>, more: Parameters<typeof setup>[0] = {}) => {
      const h = setup({ ...more, agent: write(TAGGED), cleanUp: (repo) => ({ finalMessage: 'Cleaned.', ...clean(repo) }) });
      const result = await runJob(request(), h.deps);
      return { h, result, screen: sh(h.remote, 'show', `${result.branch}:common/Screen.txt`) };
    };
    const write = (text: string) => (repo: string) => {
      writeFileSync(join(repo, 'common', 'Screen.txt'), text);
      return {};
    };

    it('takes out what only the measuring needed', async () => {
      const { h, result, screen } = await cleanUp(write('screen'));
      expect(h.prompts).toHaveLength(2);
      expect(h.prompts[1]).toContain('Built it.');
      expect(screen).toBe('screen');
      expect(result).toMatchObject({ status: 'done', decisions: 'Cleaned.', costUsd: 1 });
    });

    it('is undone when a picture changed, and the PR shows the measured one', async () => {
      const { h, result, screen } = await cleanUp(write('other'), {
        colour: (repo) => (readFileSync(join(repo, 'common', 'Screen.txt'), 'utf8') === TAGGED ? '#0c479d' : '#f8f8f8'),
      });
      expect(screen).toBe(TAGGED);
      expect(result).toMatchObject({ status: 'done', decisions: 'Built it.' });
      expect(h.logs.join('\n')).toContain('the clean-up was undone: the picture changed in Won, Lost');
      const shown = await sharp(readFileSync(join(h.deps.jobsRoot, request().id, 'out', 'Won', 'side-by-side.png'))).raw().toBuffer();
      expect([...shown.subarray(0, 3)]).toEqual([0x0c, 0x47, 0x9d]);
    });

    it('is undone when Claude stops half way or the code check finds something new', async () => {
      const half = await cleanUp((repo) => ({ ...write('half')(repo), usageLimited: true }));
      expect(half).toMatchObject({ screen: TAGGED, result: { status: 'done' } });
      const worse = await cleanUp(write('worse'), { reviews: [[], ['raw colour']] });
      expect(worse).toMatchObject({ screen: TAGGED, result: { status: 'done' } });
      expect(worse.h.prs[0]!.body).not.toContain('raw colour');
    });

    it('never stops the job, not even when Claude touches the measuring', async () => {
      const { h, result, screen } = await cleanUp(
        (repo) => {
          writeFileSync(join(repo, 'design', 'render', 'states.txt'), 'cheat');
          return write('screen')(repo);
        },
        { adapter: { agentEditable: ['design/render/states.txt'], checkAgentEdit: () => 'it is a cheat' } },
      );
      expect({ screen, status: result.status }).toEqual({ screen: TAGGED, status: 'done' });
      expect(h.logs.join('\n')).toMatch(/the clean-up was undone: .*it is a cheat/);
    });
  });

  it("gives Claude the full text of the repo's skill for the stack and logs it", async () => {
    const h = setup({
      files: {
        'fake-stack': '',
        'common/A.txt': 'a',
        '.claude/skills/our-ui/SKILL.md': '---\ndescription: fake-ui screens\n---\nNever use raw colours.',
      },
      adapter: { skillTopic: /fake-ui/ },
    });
    expect((await runJob(request({ module: 'common' }), h.deps)).status).toBe('done');
    expect(h.prompts[0]).toContain('Never use raw colours.');
    expect(h.logs.join('\n')).toContain('skills Claude gets in full: our-ui');
  });

  it("keeps Claude's edits to the files it is told to edit", async () => {
    let theme = '';
    const h = setup({
      adapter: { agentEditable: ['design/render/theme.txt'] },
      agent: (repo) => {
        writeFileSync(join(repo, 'common', 'Screen.txt'), 'screen');
        writeFileSync(join(repo, 'design', 'render', 'theme.txt'), 'the app theme');
        return {};
      },
      onRender: (repo) => {
        theme = readFileSync(join(repo, 'design', 'render', 'theme.txt'), 'utf8');
      },
    });
    const result = await runJob(request(), h.deps);

    expect(result.status).toBe('done');
    expect(theme).toBe('the app theme');
    expect(h.logs.join('\n')).not.toContain('measuring files');
  });

  it('stops when an editable measuring file was changed beyond what is allowed', async () => {
    const h = setup({
      adapter: {
        agentEditable: ['design/render/states.txt'],
        checkAgentEdit: (_path, before, after) =>
          after.startsWith(before) ? null : 'only lines may be added',
      },
      agent: (repo) => {
        writeFileSync(join(repo, 'common', 'Screen.txt'), 'screen');
        writeFileSync(join(repo, 'design', 'render', 'states.txt'), 'rewritten');
        return {};
      },
    });
    const result = await runJob(request(), h.deps);

    expect(result).toMatchObject({ status: 'stopped' });
    expect(result.reason).toBe(
      'Claude changed the measuring file design/render/states.txt in a way that is not allowed: only lines may be added.',
    );
    expect(h.prs).toHaveLength(0);
  });

  it('builds, pushes a new branch, the pictures, and opens a PR', async () => {
    const h = setup();
    const result = await runJob(request(), h.deps);

    expect(result.status).toBe('done');
    expect(result.branch).toBe('ui-machine/challenge-card-abcdef');
    const files = sh(h.remote, 'ls-tree', '-r', '--name-only', result.branch!);
    expect(files.split('\n')).toContain('common/Screen.txt');
    expect(files).not.toContain('design/'); // machine scratch files are never committed
    const pics = sh(h.remote, 'ls-tree', '-r', '--name-only', REPORTS_BRANCH);
    expect(pics.split('\n')).toEqual([
      'job-20261220-abcdef/Lost/side-by-side.png',
      'job-20261220-abcdef/Won/side-by-side.png',
    ]);

    expect(h.prs).toHaveLength(1);
    expect(h.prs[0]).toMatchObject({ source: result.branch, target: 'main', title: 'UI: Challenge Card' });
    expect(h.prs[0]!.body).toContain(`local://${REPORTS_BRANCH}/job-20261220-abcdef/Won/side-by-side.png`);
  });

  it('gives secrets to the build side only, and never to Claude or the logs', async () => {
    const h = setup({
      firstBuild: { ok: false, kind: 'build-failed', log: `401 Unauthorized with ${SECRET}` },
    });
    const result = await runJob(request(), h.deps);

    expect(h.sandboxCalls[0]!.secrets.env).toEqual({ PRIVATE_LIBS_TOKEN: SECRET, LIBS_USER: 'mobilawy' });
    expect(h.sandboxCalls[0]!.claudeVolume).toBe('claude-of-the-requester');
    expect(result.reason).toContain('Ask your team lead to add build secrets');
    expect(h.logs.join('\n')).not.toContain(SECRET);
    expect(h.logs.join('\n')).toContain('401 Unauthorized with ••••');
  });

  it('passes the whole state list to the adapter and to Claude', async () => {
    const h = setup();
    await runJob(request(), h.deps);
    expect(h.prompts[0]).toContain('| Won (default) | 1:2 |');
    expect(h.prompts[0]).toContain('| Lost | 1:3 |');
  });

  it("opens the PR into the developer's existing branch", async () => {
    const h = setup();
    const result = await runJob(request({ target: { kind: 'existing-branch', branch: 'main' } }), h.deps);
    expect(result.status).toBe('done');
    expect(h.prs[0]!.target).toBe('main');
  });

  it('stops, and pushes nothing, when a forbidden file changed', async () => {
    const h = setup({
      agent: (repoDir) => {
        writeFileSync(join(repoDir, 'common', 'Screen.txt'), 'screen');
        mkdirSync(join(repoDir, 'build-config'));
        writeFileSync(join(repoDir, 'build-config', 'x'), 'changed');
        return {};
      },
    });
    const result = await runJob(request(), h.deps);
    expect(result).toMatchObject({ status: 'stopped' });
    expect(result.reason).toContain('build-config/x');
    expect(h.prs).toHaveLength(0);
    expect(sh(h.remote, 'branch', '--list', 'ui-machine/*')).toBe('');
  });

  it('stops when the module does not exist', async () => {
    const h = setup();
    const result = await runJob(request({ module: 'nope' }), h.deps);
    expect(result.reason).toBe('module "nope" does not exist. Modules: common, feature.');
  });

  it('stops on an invalid .ui-machine/config.yaml', async () => {
    const h = setup({
      files: { 'fake-stack': '', 'common/A.txt': 'a', '.ui-machine/config.yaml': 'colour: red\n' },
    });
    const result = await runJob(request(), h.deps);
    expect(result.reason).toContain('.ui-machine/config.yaml is invalid');
  });

  it('stops when the stack is unknown', async () => {
    const h = setup({ files: { 'README.md': 'x' } });
    const result = await runJob(request(), h.deps);
    expect(result.reason).toContain('could not tell which UI stack');
  });

  it('stops when Claude says it must stop', async () => {
    const h = setup({ agent: () => ({ finalMessage: 'STOPPED: rules A and B contradict.\nMore text.' }) });
    const result = await runJob(request(), h.deps);
    expect(result.reason).toBe('Claude stopped: rules A and B contradict.');
  });

  it('stops when Claude changed nothing', async () => {
    const h = setup({ agent: () => ({ exitCode: 1 }) });
    const result = await runJob(request(), h.deps);
    expect(result.reason).toBe('Claude changed nothing (exit code 1).');
  });

  it('passes a usage limit up so the queue can pause', async () => {
    const h = setup({ agent: () => ({ usageLimited: true, finalMessage: 'limit reached' }) });
    await expect(runJob(request(), h.deps)).rejects.toThrow(UsageLimitError);
  });

  it('stops when Claude refuses the login, and says so to its owner', async () => {
    let told = 0;
    const h = setup({ agent: () => ({ loginRefused: true, finalMessage: 'Not logged in' }) });
    h.deps.claude.refused = async () => void told++;
    const result = await runJob(request(), h.deps);
    expect(result.reason).toContain('Connect Claude again on the Accounts page');
    expect(told).toBe(1);
    expect(h.prs).toHaveLength(0);
  });

  it('pushes nothing when a Claude login is in the change, even in a commit Claude made and undid', async () => {
    const login = 'sk-ant-oat01-abcDEF123456';
    const changes: Array<(repo: string) => void> = [
      (repo) => writeFileSync(join(repo, 'common', 'Screen.txt'), `x = "${login}"`),
      (repo) => {
        const file = join(repo, 'common', 'Screen.txt');
        writeFileSync(file, login);
        sh(repo, 'add', 'common');
        sh(repo, '-c', 'user.name=c', '-c', 'user.email=c@x', 'commit', '-m', 'one');
        writeFileSync(file, 'clean');
      },
      (repo) => {
        writeFileSync(join(repo, 'common', 'Screen.txt'), 'clean');
        sh(repo, 'add', 'common');
        sh(repo, '-c', 'user.name=c', '-c', 'user.email=c@x', 'commit', '-m', `key ${login}`);
        writeFileSync(join(repo, 'common', 'Screen.txt'), 'more');
      },
    ];
    for (const change of changes) {
      const h = setup({ agent: (repo) => (change(repo), {}) });
      const result = await runJob(request(), h.deps);
      expect(result.reason).toBe('the change contains a Claude login or key, so nothing was pushed.');
      expect(sh(h.remote, 'branch', '--list', 'ui-machine/*')).toBe('');
    }
  }, 20_000); // three whole jobs

  it('stops a cancelled job at once, removes its boxes and pushes nothing', async () => {
    const controller = new AbortController();
    let disposed = 0;
    const h = setup({
      agent: () => {
        controller.abort('cancelled by ahmed');
        return {};
      },
    });
    const start = h.deps.sandbox.start;
    h.deps.sandbox = {
      start: async (o) => {
        const boxes = await start(o);
        return { ...boxes, dispose: async () => void disposed++ };
      },
    };
    h.deps.signal = controller.signal;
    await expect(runJob(request(), h.deps)).rejects.toThrow(new CancelledError('cancelled by ahmed'));
    expect(disposed).toBeGreaterThanOrEqual(1);
    expect(h.prs).toHaveLength(0);
    expect(sh(h.remote, 'branch', '--list', 'ui-machine/*')).toBe('');
  });

  it('does not start a job that was cancelled while queued', async () => {
    const h = setup();
    h.deps.signal = AbortSignal.abort('cancelled');
    await expect(runJob(request(), h.deps)).rejects.toThrow(CancelledError);
    expect(h.sandboxCalls).toHaveLength(0);
  });

  it('keeps the job folder readable after a stop', async () => {
    const h = setup();
    await runJob(request({ module: 'nope' }), h.deps);
    expect(
      readFileSync(join(h.deps.jobsRoot, 'job-20261220-abcdef', 'repo', 'common', 'A.txt'), 'utf8'),
    ).toBe('a');
  });
});
