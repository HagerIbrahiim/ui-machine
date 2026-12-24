import { linkedAccounts } from '@uim/auth';
import { addProject } from '@/lib/actions';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { SetupBar } from '@/components/journey';
import { Card, ErrorNote, ProviderNotes, ProviderTag, input, quietButton } from '@/lib/ui';

export const dynamic = 'force-dynamic';

export default async function AddProject({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; error?: string }>;
}) {
  const user = await requireUser();
  const { q = '', error } = await searchParams;
  const m = machine();
  const [{ repos, ...problems }, { projects: existing }] = await Promise.all([
    m.access.myRepos(user.id),
    m.access.myProjects(user.id),
  ]);
  const added = new Set(existing.map((p) => `${p.provider}:${p.repo}`));
  const query = q.trim().toLowerCase();
  const linked = await linkedAccounts(m.sql, user.id);
  const github = m.providers.github;
  const noGithubRepos =
    !!github?.installUrl &&
    !problems.reconnect.includes('github') &&
    !problems.unavailable.includes('github') &&
    linked.some((a) => a.provider === 'github') &&
    !repos.some((r) => r.provider === 'github');
  const shown = repos.filter((r) => !query || r.fullName.toLowerCase().includes(query)).slice(0, 100);
  return (
    <>
      <SetupBar userId={user.id} here="project" />
      <Card title="Add project">
        <ErrorNote error={error} />
        <ProviderNotes {...problems} />
        {noGithubRepos && (
          <p className="note note-warn mb-5">
            No GitHub repos yet: the UI Machine app is not installed where your repos are.{' '}
            <a href={github!.installUrl} className="font-medium underline" target="_blank" rel="noreferrer">
              Install it on your account or organisation
            </a>{' '}
            (an organisation admin does this once), then reload this page.
          </p>
        )}
        <form className="mb-4 flex gap-2">
          <input
            name="q"
            defaultValue={q}
            placeholder="Search your repos"
            className={`${input} flex-1`}
            autoFocus
          />
        </form>
        <p className="mb-4 text-sm text-haze">
          {repos.length} repos from your connected accounts. A project added once is ready for every teammate
          with access to the repo.
        </p>
        <ul className="-mx-3">
          {shown.map((r) => (
            <li
              key={`${r.provider}:${r.fullName}`}
              className="flex items-center justify-between gap-4 rounded-xl px-3 py-2.5 transition-colors hover:bg-ink-700/35"
            >
              <span className="flex min-w-0 flex-col items-start gap-1 font-medium sm:flex-row sm:items-center sm:gap-3">
                <ProviderTag provider={r.provider} />
                <span className="min-w-0 wrap-anywhere">{r.fullName}</span>
              </span>
              {added.has(`${r.provider}:${r.fullName}`) ? (
                <span className="shrink-0 text-sm font-medium text-built">Added</span>
              ) : (
                <form action={addProject}>
                  <input type="hidden" name="provider" value={r.provider} />
                  <input type="hidden" name="repo" value={r.fullName} />
                  <button className={`${quietButton} py-1.5!`}>Add</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
