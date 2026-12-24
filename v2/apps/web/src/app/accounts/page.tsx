import { linkedAccounts } from '@uim/auth';
import { hasPlugin } from '@uim/store';
import { disconnectAccount } from '@/lib/actions';
import { claudeView } from '@/lib/claude';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { Card, ErrorNote, button, connectUrl } from '@/lib/ui';
import { ClaudeRow } from './claude-row';
import { FigmaRow } from './figma-row';

export const dynamic = 'force-dynamic';

export default async function Accounts({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const { error } = await searchParams;
  const m = machine();
  const [linked, claude, plugin] = await Promise.all([
    linkedAccounts(m.sql, user.id),
    claudeView(user.id),
    hasPlugin(m.sql, user.id),
  ]);
  return (
    <Card title="Connected accounts">
      <ErrorNote error={error} />
      <p className="mb-4 text-sm text-slate-600">
        Log in with GitHub or Bitbucket; both open this same UI Machine account.
      </p>
      <ul className="divide-y divide-slate-100">
        {Object.values(m.providers).map((p) => {
          const a = linked.find((l) => l.provider === p.id);
          return (
            <li key={p.id} className="flex items-center justify-between py-3">
              <span className="font-medium">{p.label}</span>
              {a ? (
                <span className="flex items-center gap-3 text-sm">
                  <span className="text-green-700">Connected ({a.username})</span>
                  {p.installUrl && (
                    <a
                      href={p.installUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-700 hover:underline"
                    >
                      Install on an organisation
                    </a>
                  )}
                  <a href={connectUrl(p.id)} className="text-blue-700 hover:underline">
                    Connect again
                  </a>
                  {linked.length > 1 && (
                    <form action={disconnectAccount}>
                      <input type="hidden" name="provider" value={p.id} />
                      <button className="text-slate-500 hover:text-red-700">Disconnect</button>
                    </form>
                  )}
                </span>
              ) : (
                <a href={connectUrl(p.id)} className={button}>
                  Connect
                </a>
              )}
            </li>
          );
        })}
        <ClaudeRow claude={claude} />
        <FigmaRow connected={plugin} />
        <li className="flex items-center justify-between py-3 text-slate-400">
          <span>Slack</span>
          <span className="text-sm">later</span>
        </li>
      </ul>
    </Card>
  );
}
