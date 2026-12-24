import { linkedAccounts } from '@uim/auth';
import { hasPlugin } from '@uim/store';
import { disconnectAccount } from '@/lib/actions';
import { claudeView } from '@/lib/claude';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { ErrorNote, connectUrl, quietButton, tokenUrl } from '@/lib/ui';
import { ProviderMark } from '@/components/icons';
import { SetupBar } from '@/components/journey';
import { ClaudeRow } from './claude-row';
import { FigmaRow } from './figma-row';
import { AccountRow, Connected } from './row';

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
    <>
      <SetupBar userId={user.id} here="claude" />
      <h1 className="display mb-8 text-4xl">Accounts</h1>
      <ErrorNote error={error} />
      <section className="mb-12">
        <h2 className="mb-4 font-semibold text-mist">What builds your screens</h2>
        <ul className="grid gap-4">
          <ClaudeRow claude={claude} />
          <FigmaRow connected={plugin} />
        </ul>
      </section>
      <section>
        <h2 className="mb-1 font-semibold text-mist">Where your code lives</h2>
        <p className="mb-4 text-sm text-haze">
          Log in with GitHub or Bitbucket; both open this same UI Machine account.
        </p>
        <ul className="grid gap-4">
          {Object.values(m.providers).map((p) => {
            const a = linked.find((l) => l.provider === p.id);
            return (
              <AccountRow
                key={p.id}
                icon={<ProviderMark provider={p.id} className="h-6 w-6" />}
                name={p.label}
                about={a?.username}
                right={
                  a ? (
                    <>
                      <Connected />
                      {p.installUrl && (
                        <a href={p.installUrl} target="_blank" rel="noreferrer" className="link">
                          Install on an organisation
                        </a>
                      )}
                      <a href={connectUrl(p.id)} className="link">
                        Connect again
                      </a>
                      {p.oauth && p.personalToken && <TokenLink provider={p.id} />}
                      {linked.length > 1 && (
                        <form action={disconnectAccount}>
                          <input type="hidden" name="provider" value={p.id} />
                          <button className="link-danger">Disconnect</button>
                        </form>
                      )}
                    </>
                  ) : (
                    <>
                      {p.oauth && p.personalToken && <TokenLink provider={p.id} />}
                      <a href={connectUrl(p.id)} className={quietButton}>
                        Connect
                      </a>
                    </>
                  )
                }
              />
            );
          })}
        </ul>
        <p className="mt-5 text-sm text-haze">Slack comes later.</p>
      </section>
    </>
  );
}

/** Beside the normal way in: a token from the person's own account. */
function TokenLink({ provider }: { provider: string }) {
  return (
    <a href={tokenUrl(provider)} className="link">
      Use a token
    </a>
  );
}
