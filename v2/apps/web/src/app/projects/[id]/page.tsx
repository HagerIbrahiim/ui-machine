import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NotAllowed } from '@uim/auth';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { Plus } from '@/components/icons';
import { SetupBar } from '@/components/journey';
import { Card, ProviderTag, input, quietButton } from '@/lib/ui';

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
      <SetupBar userId={user.id} here="project" />
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="display flex flex-wrap items-center gap-4 text-3xl">
          {project.repo} <ProviderTag provider={project.provider} />
        </h1>
        {project.permission !== 'read' && (
          <Link href={`/screens/new?project=${id}`} className={quietButton}>
            <Plus className="h-4 w-4" /> New screen here
          </Link>
        )}
      </div>
      <Card
        title="Build values"
        action={
          <Link
            href={`/projects/${id}/secrets`}
            className="text-sm link"
          >
            {project.permission === 'admin' ? 'Manage' : 'View names'}
          </Link>
        }
      >
        <p className="text-mist">
          {values.length === 0
            ? 'None yet. Only needed if the project cannot build without them.'
            : `${values.length} saved: ${values.map((v) => v.name).join(', ')}`}
        </p>
      </Card>
      <Card title="Branches">
        <form className="mb-3">
          <input name="q" defaultValue={q} placeholder="Search branches" className={`${input} w-full`} />
        </form>
        <p className="mb-2 text-xs text-haze">
          Live from {project.provider === 'github' ? 'GitHub' : 'Bitbucket'}, newest first
          {project.defaultBranch ? `. Default: ${project.defaultBranch}` : ''}.
        </p>
        <ul className="max-h-96 divide-y divide-line overflow-auto text-sm">
          {branches.map((b) => (
            <li key={b} className="py-1.5 font-mono text-xs">
              {b}
            </li>
          ))}
          {branches.length === 0 && <li className="py-1.5 text-haze">No branch matches.</li>}
        </ul>
      </Card>
    </>
  );
}
