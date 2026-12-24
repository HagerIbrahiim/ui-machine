import type { ReactNode } from 'react';
import type { ProviderProblems } from '@uim/auth';

export const tag = (provider: string) =>
  provider === 'github' ? 'GitHub' : provider === 'bitbucket' ? 'Bitbucket' : provider;

export function ProviderTag({ provider }: { provider: string }) {
  const style = provider === 'github' ? 'bg-slate-800 text-white' : 'bg-blue-600 text-white';
  return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${style}`}>{tag(provider)}</span>;
}

export function ErrorNote({ error }: { error?: string | string[] }) {
  if (!error) return null;
  return (
    <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      {String(error)}
    </p>
  );
}

/** Where a user connects a provider account, or renews its login. */
export const connectUrl = (provider: string) => `/auth/${provider}/start?intent=link`;

export const hasProblems = (p: ProviderProblems) => p.reconnect.length + p.unavailable.length > 0;

/** Why repos or projects may be missing from the page, and what to do about it. */
export function ProviderNotes({ reconnect, unavailable }: ProviderProblems) {
  const style = 'mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900';
  return (
    <>
      {reconnect.map((p) => (
        <p key={p} className={style}>
          Your {tag(p)} login has ended, so its projects are not shown.{' '}
          <a href={connectUrl(p)} className="font-medium underline">
            Connect {tag(p)} again
          </a>
        </p>
      ))}
      {unavailable.map((p) => (
        <p key={p} className={style}>
          {tag(p)} is not answering, so some projects may be missing here. Nothing was deleted: reload the
          page in a minute.
        </p>
      ))}
    </>
  );
}

export function Card({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="mb-6 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export const button = 'rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700';
export const input =
  'rounded-md border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none';
