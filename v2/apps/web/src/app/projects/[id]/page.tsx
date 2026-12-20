import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NotAllowed } from '@uim/auth';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { Card, ProviderTag, input } from '@/lib/ui';

export const dynamic = 'force-dynamic';

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await requireUser();
  const id = Number((await params).id);
  const { q = '' } = await searchParams;
  const m = machine();
  const project = await m.access.project(user.id, id).catch((e) => {
    if (e instanceof NotAllowed || !Number.isInteger(id)) notFound();
    throw e;
  });
  const [branches, values] = await Promise.all([
    m.access.branches(user.id, id, q.trim() || undefined),
    m.store.list(id),
  ]);
  return (
    <>
      <h1 className="mb-6 flex items-center gap-3 text-xl font-semibold">
        {project.repo} <ProviderTag provider={project.provider} />
      </h1>
      <Card
        title="Build values"
        action={
          <Link
            href={`/projects/${id}/secrets`}
            className="text-sm font-medium text-blue-700 hover:underline"
          >
            {project.permission === 'admin' ? 'Manage' : 'View names'}
          </Link>
        }
      >
        <p className="text-sm text-slate-600">
          {values.length === 0
            ? 'None yet. Only needed if the project cannot build without them.'
            : `${values.length} saved: ${values.map((v) => v.name).join(', ')}`}
        </p>
      </Card>
      <Card title="Branches">
        <form className="mb-3">
          <input name="q" defaultValue={q} placeholder="Search branches" className={`${input} w-full`} />
        </form>
        <p className="mb-2 text-xs text-slate-500">
          Live from {project.provider === 'github' ? 'GitHub' : 'Bitbucket'}, newest first
          {project.defaultBranch ? `. Default: ${project.defaultBranch}` : ''}.
        </p>
        <ul className="max-h-96 divide-y divide-slate-100 overflow-auto text-sm">
          {branches.map((b) => (
            <li key={b} className="py-1.5 font-mono text-xs">
              {b}
            </li>
          ))}
          {branches.length === 0 && <li className="py-1.5 text-slate-500">No branch matches.</li>}
        </ul>
      </Card>
    </>
  );
}
