'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { LoginRefused, NotAllowed, SESSION_COOKIE, deleteSession, disconnect } from '@uim/auth';
import type { ProviderId } from '@uim/providers';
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
