import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NotAllowed } from '@uim/auth';
import { getJob } from '@uim/store';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { Card, ProviderTag, button } from '@/lib/ui';

export const dynamic = 'force-dynamic';

const JOB_ID = /^\d{8}-\d{6}-[a-z0-9]{1,6}$/;

const said: Record<string, string> = {
  queued: 'Waiting in the queue',
  running: 'Running',
  cancel_requested: 'Stopping',
  done: 'Done',
  stopped: 'Stopped',
  cancelled: 'Cancelled',
  failed: 'Failed',
};

/** A simple job page. The full progress page (steps, live logs, cancel) comes next. */
export default async function ScreenJob({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!JOB_ID.test(id)) notFound();
  const m = machine();
  const job = await getJob(m.sql, id);
  if (!job) notFound();
  // Whoever can read the repo may see its jobs; anyone else gets "not found".
  const project = await m.access.project(user.id, job.projectId).catch((e) => {
    if (e instanceof NotAllowed) notFound();
    throw e;
  });
  const r = job.request;
  const prUrl = job.result?.prUrl;
  const finished = ['done', 'stopped', 'cancelled', 'failed'].includes(job.status);
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">{r.screenName}</h1>
      <Card title="Status">
        <p className="text-lg font-medium">
          {said[job.status] ?? job.status}
          {job.status === 'queued' && job.position ? ` (place ${job.position})` : ''}
          {job.status === 'running' && job.step ? `: ${job.step}` : ''}
        </p>
        {job.reason && <p className="mt-2 text-sm text-slate-700">{job.reason}</p>}
        {prUrl && /^https:\/\//.test(prUrl) && (
          <a href={prUrl} className={`${button} mt-4 inline-block`} target="_blank" rel="noreferrer">
            Open the pull request
          </a>
        )}
        {!finished && (
          <p className="mt-3 text-xs text-slate-500">Reload the page to see the latest status.</p>
        )}
      </Card>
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
