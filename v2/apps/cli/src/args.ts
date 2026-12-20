import { parseArgs } from 'node:util';
import type { JobRequest, StateFrame } from '@uim/core';

export const USAGE = `ui-machine run --repo <path to bare repo> --figma <link> --frame <node>=<state>[*] ... --name <screen>
  [--module <gradle module>] [--base <branch> | --into <existing branch>] [--notes <text>] [--requester <name>]

  --frame 58556:16208=Won*   one per state; * marks the default state`;

/** Turns command-line arguments into a job request. Throws with a readable message. */
export function parseRunArgs(argv: string[], id: string): JobRequest {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      repo: { type: 'string' },
      figma: { type: 'string' },
      frame: { type: 'string', multiple: true },
      name: { type: 'string' },
      module: { type: 'string' },
      base: { type: 'string' },
      into: { type: 'string' },
      notes: { type: 'string' },
      requester: { type: 'string' },
    },
  });
  if (positionals[0] !== 'run' && positionals[0] !== 'enqueue') throw new Error(USAGE);
  const need = (v: string | undefined, name: string) => {
    if (!v) throw new Error(`--${name} is required\n\n${USAGE}`);
    return v;
  };
  if (values.base && values.into)
    throw new Error('use --base (new branch) or --into (existing branch), not both');
  const frames: StateFrame[] = (values.frame ?? []).map((f) => {
    const m = /^([^=]+)=(.+?)(\*)?$/.exec(f);
    if (!m) throw new Error(`--frame must look like 123:456=State, got "${f}"`);
    return { nodeId: m[1]!, state: m[2]!, isDefault: !!m[3] };
  });
  if (frames.length === 1) frames[0]!.isDefault = true;
  return {
    id,
    repo: need(values.repo, 'repo'),
    requester: values.requester ?? 'cli',
    target: values.into
      ? { kind: 'existing-branch', branch: values.into }
      : { kind: 'new-branch', base: values.base ?? 'main' },
    figmaUrl: need(values.figma, 'figma'),
    frames,
    screenName: need(values.name, 'name'),
    module: values.module,
    notes: values.notes,
  };
}

export function newJobId(now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return `${stamp.slice(0, 8)}-${stamp.slice(8)}-${Math.random().toString(36).slice(2, 8)}`;
}
