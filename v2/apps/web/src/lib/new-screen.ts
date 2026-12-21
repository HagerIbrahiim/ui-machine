/**
 * Checks the "New screen" form and turns it into the parts of a job request. Pure: no database, no provider,
 * so it is unit tested. Every message is shown to the user as is.
 */
import type { StateFrame } from '@uim/core';

export const LIMITS = { frames: 12, state: 40, screen: 60, notes: 2000, branch: 200 } as const;

export interface NewScreenInput {
  projectId: number;
  base: string;
  figmaUrl: string;
  frames: StateFrame[];
  screenName: string;
  module?: string;
  notes?: string;
}

export type Checked = { ok: true; value: NewScreenInput } | { ok: false; error: string };

const FIGMA_HOSTS = new Set(['figma.com', 'www.figma.com']);

/** A Figma design link: https://www.figma.com/design/<file key>/<name>... (or the older /file/). */
export function checkFigmaUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !FIGMA_HOSTS.has(url.hostname)) return null;
  if (!/^\/(design|file)\/[A-Za-z0-9]{10,}(\/|$)/.test(url.pathname)) return null;
  return url.toString();
}

/** The design file a link points to, or null. */
export function figmaFileKey(link: string): string | null {
  const ok = checkFigmaUrl(link);
  return ok ? (/^\/(?:design|file)\/([A-Za-z0-9]+)/.exec(new URL(ok).pathname)?.[1] ?? null) : null;
}

export interface FrameRef {
  nodeId: string;
  /** The design file, when a link was given (a bare id has none). */
  fileKey: string | null;
  /** The link as given, with only `node-id` kept (Figma adds tracking values). */
  link: string | null;
}

/**
 * A frame as people get it from Figma: the frame's link ("Copy link to selection", `...?node-id=57339-18059`),
 * or just its id, `57339:18059` or `57339-18059`. Null when it is neither.
 */
export function readFrame(raw: string): FrameRef | null {
  const v = raw.trim();
  if (/^https?:\/\//i.test(v)) {
    const ok = checkFigmaUrl(v);
    if (!ok) return null;
    const url = new URL(ok);
    const m = /^(\d+)[:-](\d+)$/.exec(url.searchParams.get('node-id') ?? '');
    if (!m) return null;
    const nodeId = `${m[1]}:${m[2]}`;
    url.search = `?node-id=${m[1]}-${m[2]}`;
    url.hash = '';
    return { nodeId, fileKey: figmaFileKey(ok), link: url.toString() };
  }
  const m = /^(\d+)[:-](\d+)$/.exec(v);
  return m ? { nodeId: `${m[1]}:${m[2]}`, fileKey: null, link: null } : null;
}

/** Just the id of a frame link or id, `57339:18059`, or null. */
export function normaliseNodeId(raw: string): string | null {
  return readFrame(raw)?.nodeId ?? null;
}

const STATE = /^[A-Za-z][A-Za-z0-9 _-]*$/;
const SCREEN = /^[A-Za-z][A-Za-z0-9 ]*$/;
const MODULE = /^:?[A-Za-z0-9_-]+(:[A-Za-z0-9_-]+)*$/;
const BRANCH = /^[^\s~^:?*[\\]+$/;

const text = (f: FormData, name: string) => String(f.get(name) ?? '').trim();

/** Reads the form. Frames come as parallel lists `frameNode` / `frameState`, and `default` = the row index. */
export function checkNewScreen(f: FormData): Checked {
  const fail = (error: string): Checked => ({ ok: false, error });

  const projectId = Number(f.get('projectId'));
  if (!Number.isInteger(projectId) || projectId <= 0) return fail('Pick a project.');

  const base = text(f, 'base');
  if (!base) return fail('Pick the base branch.');
  if (base.length > LIMITS.branch || !BRANCH.test(base) || base.includes('..'))
    return fail(`"${base}" is not a valid branch name.`);

  const nodes = f.getAll('frameNode').map(String);
  const states = f.getAll('frameState').map((s) => String(s).trim());
  const defaultRow = Number(f.get('default') ?? 0);
  const frames: StateFrame[] = [];
  const links: string[] = [];
  const files = new Set<string>();
  for (let i = 0; i < nodes.length; i++) {
    const rawNode = nodes[i]!.trim();
    const state = states[i] ?? '';
    if (!rawNode && !state) continue; // an empty row is ignored
    const row = `Frame ${i + 1}`;
    const ref = readFrame(rawNode);
    if (!ref)
      return fail(
        `${row}: paste the frame's link from Figma (right-click the frame → Copy link to selection).`,
      );
    const nodeId = ref.nodeId;
    if (ref.link) links.push(ref.link);
    if (ref.fileKey) files.add(ref.fileKey);
    if (!state) return fail(`${row}: give the state a name, e.g. Gold.`);
    if (state.length > LIMITS.state || !STATE.test(state))
      return fail(`${row}: a state name uses letters, digits, spaces, - or _, and starts with a letter.`);
    frames.push({ nodeId, state, isDefault: i === defaultRow });
  }
  if (frames.length === 0) return fail('Add at least one frame.');
  if (frames.length > LIMITS.frames) return fail(`At most ${LIMITS.frames} frames per screen.`);
  const seenNodes = new Set<string>();
  const seenStates = new Set<string>();
  for (const fr of frames) {
    if (seenNodes.has(fr.nodeId)) return fail(`Frame ${fr.nodeId} is added twice.`);
    if (seenStates.has(fr.state.toLowerCase())) return fail(`Two frames are both named "${fr.state}".`);
    seenNodes.add(fr.nodeId);
    seenStates.add(fr.state.toLowerCase());
  }
  if (files.size > 1)
    return fail('The frames come from different Figma files. One screen is built from one file.');
  // The first frame's link stands for the design: the engine reads the file from it, the PR links to it.
  const figmaUrl = links[0];
  if (!figmaUrl)
    return fail(
      "Paste at least one frame's link from Figma, so the machine knows which design file to open.",
    );
  if (frames.filter((fr) => fr.isDefault).length !== 1) {
    if (frames.length > 1) return fail('Mark one frame as the default state.');
    frames[0]!.isDefault = true;
  }

  const screenName = text(f, 'screenName').replace(/\s+/g, ' ');
  if (!screenName) return fail('Give the screen a name, e.g. Loyalty Main Card.');
  if (screenName.length > LIMITS.screen || !SCREEN.test(screenName))
    return fail('The screen name uses letters, digits and spaces, and starts with a letter.');

  const module = text(f, 'module') || undefined;
  if (module && !MODULE.test(module)) return fail(`"${module}" is not a Gradle module name (e.g. common).`);

  const notes = text(f, 'notes') || undefined;
  if (notes && notes.length > LIMITS.notes) return fail(`Notes are limited to ${LIMITS.notes} characters.`);

  return { ok: true, value: { projectId, base, figmaUrl, frames, screenName, module, notes } };
}
