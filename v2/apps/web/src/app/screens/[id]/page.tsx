import Link from 'next/link';
import { notFound } from 'next/navigation';
import { designWait, readLogs } from '@uim/store';
import { cancelScreen, runAgain } from '@/lib/actions';
import { FINISHED, jobForUser } from '@/lib/jobs';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { Card, ErrorNote, ProviderTag } from '@/lib/ui';
import { Progress } from './progress';
import { Result } from './result';
import { statusOf } from './status';

export const dynamic = 'force-dynamic';

/** The progress page: live steps and logs, cancel and run again, and what was asked. */
export default async function ScreenJob({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const { error } = await searchParams;
  // Whoever can read the repo may see its jobs; anyone else gets "not found".
  const view = await jobForUser(user.id, id);
  if (!view) notFound();
  const { job, project, canCancel } = view;
  const { sql } = machine();
  const [lines, wait] = await Promise.all([readLogs(sql, id), designWait(sql, id)]);
  const r = job.request;
  const finished = FINISHED.includes(job.status);
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">{r.screenName}</h1>
      <ErrorNote error={error} />
      <Progress
        jobId={job.id}
        initialStatus={statusOf(job, wait)}
        initialLines={lines.map((l) => ({ ...l, at: l.at.toISOString() }))}
        cancelAction={canCancel && !finished ? cancelScreen.bind(null, job.id) : null}
        runAgainAction={finished && project.permission !== 'read' ? runAgain.bind(null, job.id) : null}
      />
      {job.result && <Result jobId={job.id} result={job.result} />}
      <Card title="Request">
        <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
          <dt className="text-slate-500">Job</dt>
          <dd className="font-mono text-xs">{job.id}</dd>
          <dt className="text-slate-500">Project</dt>
          <dd className="flex items-center gap-2">
            {project.repo} <ProviderTag provider={project.provider} />
          </dd>
          <dt className="text-slate-500">Base branch</dt>
          <dd className="font-mono text-xs">
            {r.target.kind === 'new-branch' ? r.target.base : `${r.target.branch} (existing)`}
          </dd>
          <dt className="text-slate-500">Figma</dt>
          <dd className="break-all">
            <a href={r.figmaUrl} className="text-blue-700 hover:underline" target="_blank" rel="noreferrer">
              {r.figmaUrl}
            </a>
          </dd>
          <dt className="text-slate-500">States</dt>
          <dd>
            {r.frames.map((f) => (
              <div key={f.nodeId}>
                {f.state} <span className="font-mono text-xs text-slate-500">{f.nodeId}</span>
                {f.isDefault && <span className="ml-1 text-xs text-slate-500">(default)</span>}
              </div>
            ))}
          </dd>
          {r.module && (
            <>
              <dt className="text-slate-500">Module</dt>
              <dd className="font-mono text-xs">{r.module}</dd>
            </>
          )}
          {r.notes && (
            <>
              <dt className="text-slate-500">Notes</dt>
              <dd className="whitespace-pre-wrap">{r.notes}</dd>
            </>
          )}
          <dt className="text-slate-500">Asked by</dt>
          <dd>
            {job.requester}, {job.createdAt.toLocaleString('en-GB', { timeZone: 'Africa/Cairo' })}
          </dd>
        </dl>
      </Card>
      <Link href="/" className="text-sm text-blue-700 hover:underline">
        ← All my screens
      </Link>
    </>
  );
}
