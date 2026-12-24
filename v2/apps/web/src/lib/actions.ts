'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  LoginRefused,
  NotAllowed,
  SESSION_COOKIE,
  createSession,
  deleteSession,
  disconnect,
  loginWithPersonalToken,
} from '@uim/auth';
import type { JobRequest } from '@uim/core';
import { ProviderAuthError, ProviderUnavailableError, type ProviderId } from '@uim/providers';
import {
  allRead,
  allowPlugin,
  cancelClaudeLogin,
  disconnectClaude,
  disconnectPlugins,
  enqueue,
  hasPlugin,
  newJobId,
  requestCancel,
  sendClaudeCode,
  startClaudeLogin,
  startReads,
} from '@uim/store';
import { requireClaude } from './claude';
import { readClaudeCode } from './claude-code';
import { CONNECT_COOKIE, pageAfterLogin } from './connect-cookie';
import { FINISHED, OPEN_JOBS_PER_USER, jobForUser, openJobs } from './jobs';
import { checkNewScreen, figmaFileKey } from './new-screen';
import { machine } from './server';
import { cookieOptions, currentUser, requireUser } from './session';

/** Known refusals go back to the page as a message; anything else is a real error. */
function refusal(e: unknown): string {
  if (e instanceof NotAllowed || e instanceof LoginRefused) return e.message;
  if (e instanceof ProviderAuthError || e instanceof ProviderUnavailableError) return e.message;
  if (e instanceof Error && /not a valid name|is empty|not a repo name/.test(e.message)) return e.message;
  throw e;
}

const back = (path: string, error?: string) =>
  redirect(error ? `${path}?error=${encodeURIComponent(error)}` : path);

export async function logout() {
  const jar = await cookies();
  await deleteSession(machine().sql, jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
  redirect('/login');
}

/** The token page's form: a login, or "connect another account" for someone who is already in. */
export async function connectWithToken(id: ProviderId, formData: FormData) {
  const me = await currentUser();
  const m = machine();
  const provider = m.providers[id];
  if (!provider) redirect('/login');
  let userId: number | null = null;
  let error: string | undefined;
  try {
    const pasted = String(formData.get('token') ?? '');
    ({ userId } = await loginWithPersonalToken(m.sql, m.keys, provider, pasted, me?.id ?? null));
  } catch (e) {
    error = refusal(e);
  }
  if (userId === null) redirect(`/auth/${provider.id}/token?error=${encodeURIComponent(error!)}`);
  if (me) redirect('/accounts');
  const jar = await cookies();
  const next = pageAfterLogin(jar.get(CONNECT_COOKIE)?.value);
  jar.delete({ name: CONNECT_COOKIE, path: '/auth' });
  const session = await createSession(m.sql, userId);
  jar.set(SESSION_COOKIE, session.token, cookieOptions(session.expiresAt));
  redirect(next);
}

export async function disconnectAccount(formData: FormData) {
  const user = await requireUser();
  let error: string | undefined;
  try {
    await disconnect(machine().sql, user.id, String(formData.get('provider')) as ProviderId);
  } catch (e) {
    error = refusal(e);
  }
  back('/accounts', error);
}

/** Starts a sign-in to the person's own Claude. The worker does it; the Accounts page shows each step. */
export async function connectClaude() {
  const user = await requireUser();
  await startClaudeLogin(machine().sql, user.id);
  back('/accounts');
}

export async function sendCode(formData: FormData) {
  const user = await requireUser();
  const code = readClaudeCode(String(formData.get('code') ?? ''));
  if (!code) back('/accounts', 'That is not a Claude code. Copy the whole code from the page Claude opened.');
  const m = machine();
  if (!(await sendClaudeCode(m.sql, m.keys, user.id, code!)))
    back('/accounts', 'This sign-in is over. Press Connect to start again.');
  back('/accounts');
}

export async function cancelClaude() {
  const user = await requireUser();
  await cancelClaudeLogin(machine().sql, user.id);
  back('/accounts');
}

export async function disconnectOwnClaude() {
  const user = await requireUser();
  const ok = await disconnectClaude(machine().sql, user.id);
  back(
    '/accounts',
    ok ? undefined : 'A screen is being built with this Claude. Wait for it to end, or cancel it.',
  );
}

/** The person allows the Figma plugin that asked. */
export async function allowFigmaPlugin(id: string) {
  const user = await requireUser();
  const ok = await allowPlugin(machine().sql, id, user.id);
  redirect(ok ? '/figma-plugin?allowed=1' : '/connect-figma');
}

export async function disconnectFigmaPlugin() {
  const user = await requireUser();
  await disconnectPlugins(machine().sql, user.id);
  back('/accounts');
}

export async function addProject(formData: FormData) {
  const user = await requireUser();
  let id: number | null = null;
  let error: string | undefined;
  try {
    id = await machine().access.addProject(
      user.id,
      String(formData.get('provider')) as ProviderId,
      String(formData.get('repo')),
    );
  } catch (e) {
    error = refusal(e);
  }
  if (id === null) back('/projects/add', error);
  else redirect(`/projects/${id}`);
}

export async function saveValue(projectId: number, formData: FormData) {
  const user = await requireUser();
  const path = `/projects/${projectId}/secrets`;
  let error: string | undefined;
  try {
    await machine().access.requireAdmin(user.id, projectId);
    const name = String(formData.get('name') ?? '').trim();
    // Pasted values often end with a line break that is not part of the value.
    const value = String(formData.get('value') ?? '').replace(/\r?\n$/, '');
    const kind = formData.get('notSecret') ? 'plain' : 'secret';
    await machine().store.set(projectId, name, value, kind, user.name);
  } catch (e) {
    error = refusal(e);
  }
  back(path, error);
}

export async function deleteValue(projectId: number, formData: FormData) {
  const user = await requireUser();
  const path = `/projects/${projectId}/secrets`;
  let error: string | undefined;
  try {
    await machine().access.requireAdmin(user.id, projectId);
    await machine().store.delete(projectId, String(formData.get('name')), user.name);
  } catch (e) {
    error = refusal(e);
  }
  back(path, error);
}

export interface NewScreenState {
  error?: string;
}

/** The "New screen" form: checks everything again on the server, then queues the same job the CLI queues. */
export async function createScreen(_prev: NewScreenState, formData: FormData): Promise<NewScreenState> {
  const user = await requireUser();
  const checked = checkNewScreen(formData);
  if (!checked.ok) return { error: checked.error };
  const v = checked.value;
  const m = machine();
  let id: string;
  try {
    // Asked from GitHub/Bitbucket now, not from the cache: only people who can push to the repo may queue a job.
    const project = await m.access.requireWriter(user.id, v.projectId);
    await requireClaude(user.id);
    await requirePlugin(user.id);
    if (!(await m.access.branchExists(user.id, project.id, v.base)))
      return { error: `Branch "${v.base}" is not on ${project.repo}. Pick one from the list.` };
    if ((await openJobs(user.id)) >= OPEN_JOBS_PER_USER) return { error: TOO_MANY };
    const request: JobRequest = {
      id: newJobId(),
      repo: project.repo,
      requester: user.name,
      target: { kind: 'new-branch', base: v.base },
      figmaUrl: v.figmaUrl,
      frames: v.frames,
      screenName: v.screenName,
      module: v.module,
      notes: v.notes,
    };
    await enqueue(m.sql, {
      projectId: project.id,
      provider: project.provider,
      request,
      userId: user.id,
      readIds: await readsFor(user.id, request),
    });
    id = request.id;
  } catch (e) {
    return { error: refusal(e) };
  }
  redirect(`/screens/${id}`);
}

/** The design is read with the person's own Figma, so the plugin must be connected before a job is queued. */
async function requirePlugin(userId: number): Promise<void> {
  if (!(await hasPlugin(machine().sql, userId)))
    throw new NotAllowed('Connect Figma on the Accounts page first.');
}

/** Asks the person's plugin for the request's frames. */
async function readsFor(userId: number, r: JobRequest): Promise<string[]> {
  const fileKey = figmaFileKey(r.figmaUrl);
  if (!fileKey) throw new NotAllowed('This is not a link to a Figma design file.');
  const nodeIds = r.frames.map((f) => f.nodeId);
  return startReads(machine().sql, userId, fileKey, nodeIds);
}

const TOO_MANY = `You already have ${OPEN_JOBS_PER_USER} screens waiting or running. Wait for one to end.`;

/** Stops a queued or running job. Only its requester or a repo admin (asked fresh) may. */
export async function cancelScreen(id: string): Promise<void> {
  const user = await requireUser();
  const view = await jobForUser(user.id, id);
  if (!view) back('/');
  let error: string | undefined;
  try {
    if (view!.job.userId !== user.id) await machine().access.requireAdmin(user.id, view!.project.id);
    await requestCancel(machine().sql, id, user.name);
  } catch (e) {
    error =
      e instanceof NotAllowed
        ? 'Only the person who asked for this screen, or a repo admin, can cancel it.'
        : refusal(e);
  }
  back(`/screens/${id}`, error);
}

/**
 * Queues the same request again, as a new job. It runs with the clicker's own token, so the clicker needs
 * write access, like on the New screen page.
 */
export async function runAgain(id: string): Promise<void> {
  const user = await requireUser();
  const view = await jobForUser(user.id, id);
  if (!view) back('/');
  const { job, project } = view!;
  let newId: string | null = null;
  let error: string | undefined;
  try {
    if (!FINISHED.includes(job.status)) throw new NotAllowed('This screen is still waiting or running.');
    await machine().access.requireWriter(user.id, project.id);
    await requireClaude(user.id);
    const read = await allRead(machine().sql, job.readIds);
    if (!read) await requirePlugin(user.id);
    if ((await openJobs(user.id)) >= OPEN_JOBS_PER_USER) throw new NotAllowed(TOO_MANY);
    const request: JobRequest = { ...job.request, id: newJobId(), requester: user.name };
    await enqueue(machine().sql, {
      projectId: project.id,
      provider: project.provider,
      request,
      userId: user.id,
      // The same design, without opening Figma again.
      readIds: read ? job.readIds : await readsFor(user.id, request),
    });
    newId = request.id;
  } catch (e) {
    error = refusal(e);
  }
  if (newId) redirect(`/screens/${newId}`);
  back(`/screens/${id}`, error);
}
