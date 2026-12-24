import Link from 'next/link';
import { hasPlugin } from '@uim/store';
import { hasClaude } from '@/lib/claude';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { Card, ProviderNotes, ProviderTag, button, hasProblems } from '@/lib/ui';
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
      <Card title="New screen">
        <ProviderNotes {...problems} />
      </Card>
    );
  }
  if (projects.length === 0) {
    return (
      <Card title="New screen">
        <p className="mb-3 text-sm text-slate-600">
          Add the project first: the screen&rsquo;s code goes there.
        </p>
        <Link href="/projects/add" className={button}>
          Add project
        </Link>
      </Card>
    );
  }

  const [claude, figma] = await Promise.all([hasClaude(user.id), hasPlugin(m.sql, user.id)]);
  if (!claude) {
    return (
      <Card title="New screen">
        <p className="mb-3 text-sm text-slate-600">
          Connect Claude first: your screens are built with your own account.
        </p>
        <Link href="/accounts" className={button}>
          Connect Claude
        </Link>
      </Card>
    );
  }
  if (!figma) {
    return (
      <Card title="New screen">
        <p className="mb-3 text-sm text-slate-600">
          Connect Figma first. You do it once, then you only paste frame links here.
        </p>
        <Link href="/figma-plugin" className={button}>
          Connect Figma
        </Link>
      </Card>
    );
  }

  if (!project) {
    return (
      <Card title="New screen: pick the project">
        <ProviderNotes {...problems} />
        <ul className="divide-y divide-slate-100">
          {projects.map((p) => (
            <li key={p.id} className="py-2">
              <Link
                href={`/screens/new?project=${p.id}`}
                className="flex items-center justify-between hover:underline"
              >
                <span className="font-medium">{p.repo}</span>
                <ProviderTag provider={p.provider} />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    );
  }

  // Live from GitHub/Bitbucket (Bitbucket: the 100 newest); any other branch can still be typed. No branch is
  // picked for the user: the pull request goes back into the base, and the default branch is often one
  // nobody may open pull requests into (e.g. master).
  const branches = await m.access.branches(user.id, project.id);
  return (
    <Card
      title="New screen"
      action={
        projects.length > 1 && (
          <Link href="/screens/new" className="text-sm font-medium text-blue-700 hover:underline">
            Other project
          </Link>
        )
      }
    >
      <p className="mb-5 flex items-center gap-2 text-sm text-slate-600">
        Project: <span className="font-medium text-slate-900">{project.repo}</span>
        <ProviderTag provider={project.provider} />
      </p>
      <NewScreenForm projectId={project.id} branches={branches} />
    </Card>
  );
}
