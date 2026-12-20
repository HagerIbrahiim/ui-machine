import type { ReactNode } from 'react';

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
