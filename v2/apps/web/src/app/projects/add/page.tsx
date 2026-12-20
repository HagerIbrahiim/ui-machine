import { linkedAccounts } from '@uim/auth';
import { addProject } from '@/lib/actions';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { Card, ErrorNote, ProviderTag, input, tag } from '@/lib/ui';

export const dynamic = 'force-dynamic';

export default async function AddProject({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; error?: string }>;
}) {
  const user = await requireUser();
  const { q = '', error } = await searchParams;
  const m = machine();
  const [{ repos, reconnect }, existing] = await Promise.all([
    m.access.myRepos(user.id),
    m.access.myProjects(user.id),
  ]);
  const added = new Set(existing.map((p) => `${p.provider}:${p.repo}`));
  const query = q.trim().toLowerCase();
  const linked = await linkedAccounts(m.sql, user.id);
  const github = m.providers.github;
  const noGithubRepos =
    !!github?.installUrl &&
    linked.some((a) => a.provider === 'github') &&
    !repos.some((r) => r.provider === 'github');
  const shown = repos.filter((r) => !query || r.fullName.toLowerCase().includes(query)).slice(0, 100);
  return (
    <Card title="Add project">
      <ErrorNote error={error} />
      {reconnect.map((p) => (
        <ErrorNote
          key={p}
          error={`${tag(p)} refused the saved login. Connect it again on the Accounts page.`}
        />
      ))}
      {noGithubRepos && (
        <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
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
      <p className="mb-2 text-xs text-slate-500">
        {repos.length} repos from your connected accounts. A project added once is ready for every teammate
        with access to the repo.
      </p>
      <ul className="divide-y divide-slate-100">
        {shown.map((r) => (
          <li key={`${r.provider}:${r.fullName}`} className="flex items-center justify-between py-2 text-sm">
            <span className="flex items-center gap-2">
              <ProviderTag provider={r.provider} />
              {r.fullName}
            </span>
            {added.has(`${r.provider}:${r.fullName}`) ? (
              <span className="text-slate-400">added</span>
            ) : (
              <form action={addProject}>
                <input type="hidden" name="provider" value={r.provider} />
                <input type="hidden" name="repo" value={r.fullName} />
                <button className="font-medium text-blue-700 hover:underline">Add</button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
