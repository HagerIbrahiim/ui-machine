'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { LoginRefused, NotAllowed, SESSION_COOKIE, deleteSession, disconnect } from '@uim/auth';
import type { JobRequest } from '@uim/core';
import type { ProviderId } from '@uim/providers';
import { enqueue, newJobId } from '@uim/store';
import { checkNewScreen } from './new-screen';
import { machine } from './server';
import { requireUser } from './session';

/** Known refusals go back to the page as a message; anything else is a real error. */
function refusal(e: unknown): string {
  if (e instanceof NotAllowed || e instanceof LoginRefused) return e.message;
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

/** At most this many of one user's jobs wait or run at once (stops double clicks and runaway loops). */
const OPEN_JOBS_PER_USER = 5;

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
    // Asked from GitHub/Bitbucket now, not from the cache: only people who can read the repo may queue a job.
    const project = await m.access.requireReader(user.id, v.projectId);
    if (!(await m.access.branchExists(user.id, project.id, v.base)))
      return { error: `Branch "${v.base}" is not on ${project.repo}. Pick one from the list.` };
    const [open] = await m.sql<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM jobs
      WHERE user_id = ${user.id} AND status IN ('queued', 'running', 'cancel_requested')`;
    if ((open?.n ?? 0) >= OPEN_JOBS_PER_USER)
      return { error: `You already have ${OPEN_JOBS_PER_USER} screens waiting or running. Wait for one to end.` };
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
    await enqueue(m.sql, { projectId: project.id, provider: project.provider, request, userId: user.id });
    id = request.id;
  } catch (e) {
    return { error: refusal(e) };
  }
  redirect(`/screens/${id}`);
}
