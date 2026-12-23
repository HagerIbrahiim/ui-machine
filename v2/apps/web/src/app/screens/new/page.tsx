import Link from 'next/link';
import { designOf, hasPlugin, lastProjectForFile } from '@uim/store';
import { hasClaude } from '@/lib/claude';
import { hasFigma } from '@/lib/figma';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { Card, ProviderTag, button } from '@/lib/ui';
import { NewScreenForm } from './form';

export const dynamic = 'force-dynamic';

export default async function NewScreen({
  searchParams,
}: {
  searchParams: Promise<{ project?: string; design?: string }>;
}) {
  const user = await requireUser();
  const m = machine();
  const projects = await m.access.myProjects(user.id);
  const asked = await searchParams;
  const design = asked.design ? await designOf(m.sql, user.id, asked.design) : null;
  // A design from a file built before goes to the same project as last time, unless another one is picked.
  const wanted =
    asked.project === undefined && design
      ? await lastProjectForFile(m.sql, user.id, design.fileKey)
      : Number(asked.project);
  const project = projects.find((p) => p.id === wanted) ?? (projects.length === 1 ? projects[0] : undefined);
  const withDesign = design ? `&design=${design.id}` : '';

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

  const [claude, figma] = await Promise.all([hasClaude(user.id), hasFigma(user.id)]);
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

  if (asked.design && !design) {
    return (
      <Card title="New screen">
        <p className="text-sm text-slate-600">
          This design is not here. Select the frame in Figma and press <b>Send</b> in the UI Machine plugin.
        </p>
      </Card>
    );
  }

  // Without a sent design, the frame is read by its link, which needs the person's Figma sign-in.
  if (!design && !figma) {
    const plugin = await hasPlugin(m.sql, user.id);
    return (
      <Card title="New screen">
        <p className="mb-3 text-sm text-slate-600">
          {plugin
            ? 'Start in Figma: select the frame, open the UI Machine plugin, and press Send. This page then opens with your design.'
            : 'Connect Figma first. You do it once, then you send designs here with one button.'}
        </p>
        {!plugin && (
          <Link href="/figma-plugin" className={button}>
            Connect Figma
          </Link>
        )}
      </Card>
    );
  }

  if (!project) {
    return (
      <Card title="New screen: pick the project">
        <ul className="divide-y divide-slate-100">
          {projects.map((p) => (
            <li key={p.id} className="py-2">
              <Link
                href={`/screens/new?project=${p.id}${withDesign}`}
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
          <Link
            href={`/screens/new?project=${withDesign}`}
            className="text-sm font-medium text-blue-700 hover:underline"
          >
            Other project
          </Link>
        )
      }
    >
      <p className="mb-5 flex items-center gap-2 text-sm text-slate-600">
        Project: <span className="font-medium text-slate-900">{project.repo}</span>
        <ProviderTag provider={project.provider} />
      </p>
      <NewScreenForm projectId={project.id} branches={branches} design={design} />
    </Card>
  );
}
