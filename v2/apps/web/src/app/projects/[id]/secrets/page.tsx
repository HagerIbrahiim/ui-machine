import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NotAllowed } from '@uim/auth';
import { deleteValue, saveValue } from '@/lib/actions';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { Card, ErrorNote, button, input } from '@/lib/ui';

export const dynamic = 'force-dynamic';

export default async function Secrets({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const id = Number((await params).id);
  const { error } = await searchParams;
  const m = machine();
  const project = await m.access.project(user.id, id).catch((e) => {
    if (e instanceof NotAllowed || !Number.isInteger(id)) notFound();
    throw e;
  });
  const isAdmin = project.permission === 'admin';
  const [values, history] = await Promise.all([m.store.list(id), isAdmin ? m.store.history(id) : []]);
  const save = saveValue.bind(null, id);
  const remove = deleteValue.bind(null, id);
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Build values</h1>
      <p className="mb-6 text-sm text-slate-600">
        <Link href={`/projects/${id}`} className="hover:underline">
          {project.repo}
        </Link>{' '}
        · Values are encrypted and never shown again, not even to you. Only the build step gets them; Claude
        never does.
      </p>
      <ErrorNote error={error} />
      {!isAdmin && (
        <p className="mb-6 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Only repo admins can add or change build values. Ask an admin of {project.repo}.
        </p>
      )}
      <Card title="Saved">
        {values.length === 0 ? (
          <p className="text-sm text-slate-600">None yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {values.map((v) => (
              <li key={v.name} className="flex items-center justify-between py-2">
                <span>
                  <span className="font-mono">{v.name}</span>{' '}
                  <span className="text-xs text-slate-500">
                    {v.kind === 'plain' ? 'not secret (shown in logs)' : 'secret (hidden in logs)'} ·{' '}
                    {v.updatedBy}, {v.updatedAt.toISOString().slice(0, 10)}
                  </span>
                </span>
                {isAdmin && (
                  <form action={remove}>
                    <input type="hidden" name="name" value={v.name} />
                    <button className="text-slate-500 hover:text-red-700">Delete</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {isAdmin && (
        <Card title="Add or replace a value">
          <p className="mb-3 text-sm text-slate-600">
            Use a token made just for UI Machine, with read-only access, not your CI or personal token.
          </p>
          <form action={save} className="flex flex-col gap-3" autoComplete="off">
            <input
              name="name"
              placeholder="NAME (for example AUTH_TOKEN)"
              className={`${input} font-mono`}
              required
            />
            <textarea
              name="value"
              placeholder="Value"
              rows={2}
              className={`${input} font-mono`}
              required
              spellCheck={false}
              autoComplete="off"
            />
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" name="notSecret" /> Not secret (for example a username): used, and shown
              in logs
            </label>
            <div>
              <button className={button}>Save</button>
            </div>
          </form>
        </Card>
      )}
      {isAdmin && history.length > 0 && (
        <Card title="History">
          <ul className="text-xs text-slate-600">
            {history.map((h, i) => (
              <li key={i} className="py-0.5">
                {h.at.toISOString().slice(0, 16).replace('T', ' ')} · {h.action} {h.name} · {h.by}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
