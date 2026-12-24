import Link from 'next/link';
import type { CSSProperties } from 'react';
import { hasProblems } from '@uim/auth';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { setupSteps } from '@/lib/setup';
import { ProviderNotes, ProviderTag, button } from '@/lib/ui';
import { Arrow } from '@/components/icons';
import { SetupBar } from '@/components/journey';
import { Pip } from '@/components/pip';
import { NewScreenForm } from './form';

export const dynamic = 'force-dynamic';

export default async function NewScreen({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const user = await requireUser();
  const m = machine();
  const { projects, ...problems } = await m.access.myProjects(user.id);
  const asked = Number((await searchParams).project);
  const project = projects.find((p) => p.id === asked) ?? (projects.length === 1 ? projects[0] : undefined);

  if (projects.length === 0 && hasProblems(problems)) {
    return (
      <>
        <h1 className="display mb-6 text-4xl">New screen</h1>
        <ProviderNotes {...problems} />
      </>
    );
  }
  // Something is missing: say only what comes first. The bar above shows the rest.
  const missing = (await setupSteps(user.id)).find((s) => !s.done && s.id !== 'screen');
  if (missing) {
    return (
      <>
        <SetupBar userId={user.id} here="screen" />
        <section data-glow className="panel mx-auto mt-24 max-w-xl px-8 pt-24 pb-10 text-center">
          <Pip className="absolute! -top-20 left-1/2 w-28 -translate-x-1/2" />
          <h1 className="display mb-3 text-3xl">First: {missing.title}</h1>
          <p className="mb-7 text-mist">{missing.why}</p>
          <Link href={missing.href} className={`${button} px-6! py-3! text-base!`}>
            {missing.action} <Arrow />
          </Link>
        </section>
      </>
    );
  }

  if (!project) {
    return (
      <>
        <SetupBar userId={user.id} here="screen" />
        <h1 className="display mb-3 text-4xl">New screen</h1>
        <ProviderNotes {...problems} />
        <p className="mb-8 text-lg text-mist">Which app is it for?</p>
        <ul className="stagger grid gap-4 sm:grid-cols-2">
          {projects.map((p, i) => (
            <li key={p.id} style={{ '--i': i } as CSSProperties}>
              <Link
                href={`/screens/new?project=${p.id}`}
                data-glow
                className="panel group flex items-center gap-4 p-6 transition-[transform,border-color] duration-500 ease-spring hover:-translate-y-1 hover:border-spark/50"
              >
                <span className="min-w-0 flex-1">
                  <span className="mb-2 block truncate text-lg font-semibold tracking-tight">{p.repo}</span>
                  <ProviderTag provider={p.provider} />
                </span>
                <Arrow className="h-6 w-6 shrink-0 text-haze transition-all duration-500 ease-spring group-hover:translate-x-1.5 group-hover:text-spark" />
              </Link>
            </li>
          ))}
        </ul>
      </>
    );
  }

  // Live from GitHub/Bitbucket (Bitbucket: the 100 newest); any other branch can still be typed. No branch is
  // picked for the user: the pull request goes back into the base, and the default branch is often one
  // nobody may open pull requests into (e.g. master).
  const branches = await m.access.branches(user.id, project.id);
  return (
    <>
      <SetupBar userId={user.id} here="screen" />
      <div className="mb-8">
        <h1 className="display mb-3 text-4xl">New screen</h1>
        <p className="flex flex-wrap items-center gap-3 text-mist">
          for <span className="font-semibold text-fog">{project.repo}</span>
          <ProviderTag provider={project.provider} />
          {projects.length > 1 && (
            <Link href="/screens/new" className="link text-sm">
              Other project
            </Link>
          )}
        </p>
      </div>
      <NewScreenForm projectId={project.id} branches={branches} />
    </>
  );
}
