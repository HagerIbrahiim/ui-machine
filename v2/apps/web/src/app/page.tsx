import Link from 'next/link';
import type { CSSProperties } from 'react';
import { hasProblems } from '@uim/auth';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { myScreens, type ScreenRow } from '@/lib/data';
import { setupSteps } from '@/lib/setup';
import { STAGES, stageOf } from '@/lib/stages';
import { ProviderNotes, ProviderTag, button, quietButton } from '@/lib/ui';
import { Plus } from '@/components/icons';
import { Journey } from '@/components/journey';
import { Thumb } from '@/components/thumb';
import { Pip } from '@/components/pip';
import { designSays } from './screens/[id]/status';

export const dynamic = 'force-dynamic';

const STATUS: Record<string, { said: string; style: string }> = {
  done: { said: 'Done', style: 'bg-white text-built' },
  running: { said: 'Building', style: 'bg-spark text-white' },
  queued: { said: 'Waiting', style: 'bg-ink-700 text-fog' },
  cancel_requested: { said: 'Stopping', style: 'bg-ink-700 text-fog' },
  stopped: { said: 'Stopped', style: 'bg-figma text-white' },
  failed: { said: 'Failed', style: 'bg-figma text-white' },
  cancelled: { said: 'Cancelled', style: 'bg-ink-700 text-mist' },
};

const OPEN = ['queued', 'running', 'cancel_requested'];

const day = (d: Date) =>
  d.toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short' });

/** A new person sees the steps to the first screen. Everyone else sees their screens. */
export default async function Home() {
  const user = await requireUser();
  const m = machine();
  const [{ projects, ...problems }, screens, steps] = await Promise.all([
    m.access.myProjects(user.id),
    myScreens(m.sql, user.id),
    setupSteps(user.id),
  ]);
  if (screens.length === 0) {
    return (
      <>
        <ProviderNotes {...problems} />
        <Journey name={user.name} steps={steps} />
      </>
    );
  }

  const open = screens.filter((s) => OPEN.includes(s.status));
  const over = screens.filter((s) => !OPEN.includes(s.status));
  // Someone who disconnected (or whose login ended) needs one button, not the whole first visit again.
  const missing = steps.find((s) => !s.done);
  return (
    <>
      <ProviderNotes {...problems} />
      <section className="mb-12 flex items-center justify-between gap-8">
        <div>
          <h1 className="display text-[clamp(2.1rem,4vw,3.3rem)]">
            {open.length > 0
              ? open.length === 1
                ? 'Your screen is on its way'
                : 'Your screens are on their way'
              : 'What do we build next?'}
          </h1>
          <p className="mt-4 max-w-lg text-lg text-mist">
            {open.length > 0
              ? 'You can close this page: the work goes on.'
              : 'Paste a Figma link and get a pull request.'}
          </p>
          {missing ? (
            <p className="note note-warn mt-6 flex flex-wrap items-center gap-4">
              Before the next screen:{' '}
              {missing.title.toLowerCase().replace('claude', 'Claude').replace('figma', 'Figma')}.
              <Link href={missing.href} className={button}>
                {missing.action}
              </Link>
            </p>
          ) : (
            <Link href="/screens/new" className={`${button} mt-7 px-6! py-3.5! text-base!`}>
              <Plus /> New screen
            </Link>
          )}
        </div>
        <Pip mood={open.length > 0 ? 'work' : 'awake'} className="mr-10 hidden w-36 shrink-0 md:block" />
      </section>

      {open.length > 0 && (
        <ul className="stagger mb-12 grid gap-4 lg:grid-cols-2">
          {open.map((s, i) => (
            <OpenScreen key={s.id} screen={s} i={i} />
          ))}
        </ul>
      )}

      {over.length > 0 && (
        <section className="mb-14">
          <h2 className="mb-5 text-xl font-bold tracking-tight">My screens</h2>
          <ul className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {over.map((s, i) => (
              <li key={s.id} style={{ '--i': i } as CSSProperties}>
                <Link
                  href={`/screens/${s.id}`}
                  data-glow
                  className="panel group block overflow-hidden transition-[transform,border-color] duration-500 ease-spring hover:-translate-y-1.5 hover:border-line-strong"
                >
                  <div className="relative h-44 overflow-hidden border-b border-line">
                    <Thumb
                      src={s.picture === null ? null : `/screens/${s.id}/picture/${s.picture}`}
                      status={s.status}
                    />
                    <Badge status={s.status} />
                  </div>
                  <div className="p-5">
                    <p className="truncate text-lg font-semibold tracking-tight">{s.screenName}</p>
                    <p className="mt-1 flex justify-between gap-3 text-sm text-haze">
                      <span className="truncate">{s.repo}</span>
                      <span className="shrink-0">{day(s.createdAt)}</span>
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight">My projects</h2>
          <Link href="/projects/add" className={quietButton}>
            <Plus className="h-4 w-4" /> Add project
          </Link>
        </div>
        {projects.length === 0 ? (
          !hasProblems(problems) && (
            <p className="text-mist">No projects yet. Add one of your repos to start.</p>
          )
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/projects/${p.id}`}
                  data-glow
                  className="panel flex items-center justify-between gap-3 rounded-2xl! px-5 py-4 transition-colors hover:border-line-strong"
                >
                  <span className="truncate font-semibold">{p.repo}</span>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-haze">
                    {p.permission === 'admin' && 'admin'}
                    <ProviderTag provider={p.provider} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Badge({ status }: { status: string }) {
  const s = STATUS[status] ?? { said: status, style: 'bg-ink-700 text-fog' };
  return (
    <span className={`absolute top-3 right-3 rounded-full px-2.5 py-1 text-xs font-bold ${s.style}`}>
      {s.said}
    </span>
  );
}

function OpenScreen({ screen: s, i }: { screen: ScreenRow; i: number }) {
  const stage = stageOf(s.step) ?? 0;
  const running = s.status === 'running';
  return (
    <li style={{ '--i': i } as CSSProperties}>
      <Link
        href={`/screens/${s.id}`}
        data-glow
        className={`panel block p-6 transition-transform duration-500 ease-spring hover:-translate-y-1 ${running ? 'border-spark/40!' : ''}`}
      >
        <div className="flex items-start justify-between gap-4 pr-24">
          <div className="min-w-0">
            <p className="truncate text-xl font-bold tracking-tight">{s.screenName}</p>
            <p className="mt-1 truncate text-sm text-haze">{s.repo}</p>
          </div>
        </div>
        <Badge status={s.status} />
        <div className="mt-6 flex gap-1.5" aria-hidden>
          {STAGES.map((name, n) => (
            <span
              key={name}
              className={`h-1.5 flex-1 rounded-full ${
                running && n < stage
                  ? 'bg-built'
                  : running && n === stage
                    ? 'animate-[shimmer_1.8s_linear_infinite] bg-[linear-gradient(90deg,var(--color-spark),#e6b3b8,var(--color-spark))] bg-[length:200%_100%]'
                    : 'bg-line-strong'
              }`}
            />
          ))}
        </div>
        <p className="mt-3 text-sm text-mist">
          {running
            ? `${STAGES[stage]} (step ${stage + 1} of ${STAGES.length})`
            : s.design
              ? designSays(s.design)
              : 'Open it to see what it waits for'}
        </p>
      </Link>
    </li>
  );
}
