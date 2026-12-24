import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import type { ProviderId } from '@uim/providers';
import { ProviderMark } from '@/components/icons';
import { connectWithToken } from '@/lib/actions';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';
import { ErrorNote, button, input, quietButton } from '@/lib/ui';

export const dynamic = 'force-dynamic';

/** Log in, or connect an account, with a token from the person's own account. No app is needed for it. */
export default async function TokenPage({
  params,
  searchParams,
}: {
  params: Promise<{ provider: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const provider = machine().providers[(await params).provider as ProviderId];
  if (!provider?.personalToken) notFound();
  const { error } = await searchParams;
  const user = await currentUser();
  const { label, personalToken } = provider;
  return (
    <section data-glow className="panel mx-auto max-w-2xl p-6 sm:p-10">
      <ProviderMark provider={provider.id} className="mb-5 h-8 w-8" />
      <h1 className="display mb-3 text-3xl">Connect {label} with your token</h1>
      <p className="mb-8 text-mist">
        A token is a password made only for UI Machine. You make it once in your own account, and you can
        delete it there at any time. It takes about two minutes.
      </p>
      <ErrorNote error={error} />
      <ol className="grid gap-7">
        <Step n={1} title="Open your tokens page">
          <p>
            Press <b className="text-fog">Create API token with scopes</b> there. The other button makes a
            token that does not work here.
          </p>
          <a
            href={personalToken.createUrl}
            target="_blank"
            rel="noreferrer"
            className={`${quietButton} mt-3`}
          >
            Open my tokens
          </a>
        </Step>
        <Step n={2} title={`Name it, then choose ${label}`}>
          <p>
            Write <b className="text-fog">UI Machine</b> as the name and pick a date up to one year away. On
            that date you make a new one. Then choose <b className="text-fog">{label}</b> as the app.
          </p>
        </Step>
        <Step n={3} title={`Tick these ${personalToken.scopes.length} boxes`}>
          <p>Search for each one. They let UI Machine read your repos and open pull requests as you.</p>
          <ul className="mt-3 grid gap-2 font-mono text-sm text-fog sm:grid-cols-2">
            {personalToken.scopes.map((s) => (
              <li key={s} className="rounded-lg border border-line-strong bg-ink-950/50 px-3 py-1.5">
                {s}
              </li>
            ))}
          </ul>
        </Step>
        <Step n={4} title="Copy the token and paste it here">
          <p>{label} shows it only once. It is kept encrypted here and never shown again.</p>
          <form action={connectWithToken.bind(null, provider.id)} className="mt-3 flex flex-wrap gap-2">
            <input
              name="token"
              type="password"
              placeholder="Paste the token"
              aria-label={`${label} token`}
              autoComplete="off"
              spellCheck={false}
              required
              className={`${input} min-w-0 flex-1 basis-60 font-mono`}
            />
            <button className={button}>Connect</button>
          </form>
        </Step>
      </ol>
      <a href={user ? '/accounts' : '/login'} className="link mt-8 inline-block text-sm">
        Back
      </a>
    </section>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line-strong text-sm font-bold text-spark">
        {n}
      </span>
      <div className="min-w-0 flex-1 text-mist">
        <h2 className="mb-1 text-lg font-semibold tracking-tight text-fog">{title}</h2>
        {children}
      </div>
    </li>
  );
}
