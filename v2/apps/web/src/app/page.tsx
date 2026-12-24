import Link from 'next/link';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { myScreens } from '@/lib/data';
import { Card, ProviderNotes, ProviderTag, button, hasProblems } from '@/lib/ui';
import { designSays } from './screens/[id]/status';

export const dynamic = 'force-dynamic';

const statusColour: Record<string, string> = {
  done: 'text-green-700',
  running: 'text-blue-700',
  queued: 'text-slate-600',
  stopped: 'text-amber-700',
  failed: 'text-red-700',
  cancelled: 'text-slate-500',
};

export default async function Home() {
  const user = await requireUser();
  const m = machine();
  const [{ projects, ...problems }, screens] = await Promise.all([
    m.access.myProjects(user.id),
    myScreens(m.sql, user.id),
  ]);
  return (
    <>
      <Card
        title="My projects"
        action={
          <Link href="/projects/add" className={button}>
            Add project
          </Link>
        }
      >
        <ProviderNotes {...problems} />
        {projects.length === 0 ? (
          !hasProblems(problems) && (
            <p className="text-sm text-slate-600">No projects yet. Add one of your repos to start.</p>
          )
        ) : (
          <ul className="divide-y divide-slate-100">
            {projects.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2">
                <Link href={`/projects/${p.id}`} className="font-medium hover:underline">
                  {p.repo}
                </Link>
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  {p.permission === 'admin' && 'admin'}
                  <ProviderTag provider={p.provider} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card
        title="My screens"
        action={
          projects.length > 0 && (
            <Link href="/screens/new" className={button}>
              New screen
            </Link>
          )
        }
      >
        {screens.length === 0 ? (
          <p className="text-sm text-slate-600">
            No screens yet. Press &ldquo;New screen&rdquo; to build one from a Figma design.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {screens.map((s) => (
              <li key={s.id} className="flex items-center justify-between py-2">
                <Link href={`/screens/${s.id}`} className="hover:underline">
                  <span className="font-medium">{s.screenName}</span>{' '}
                  <span className="text-slate-500">in {s.repo}</span>
                </Link>
                <span className={statusColour[s.status] ?? ''}>
                  {s.design ? designSays(s.design) : s.status === 'running' && s.step ? s.step : s.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
