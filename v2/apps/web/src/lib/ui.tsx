import type { ReactNode } from 'react';
import type { ProviderProblems } from '@uim/auth';
import { ProviderMark } from '@/components/icons';

export const tag = (provider: string) =>
  provider === 'github' ? 'GitHub' : provider === 'bitbucket' ? 'Bitbucket' : provider;

export function ProviderTag({ provider }: { provider: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong px-2 py-0.5 text-xs font-medium text-mist">
      <ProviderMark provider={provider} className="h-3 w-3" />
      {tag(provider)}
    </span>
  );
}

export function ErrorNote({ error }: { error?: string | string[] }) {
  if (!error) return null;
  return (
    <p role="alert" className="note note-bad mb-5 animate-[pop_.4s_var(--ease-spring)]">
      {String(error)}
    </p>
  );
}

/** Where a user connects a provider account, or renews its login. */
export const connectUrl = (provider: string) => `/auth/${provider}/start?intent=link`;
export const tokenUrl = (provider: string) => `/auth/${provider}/token`;

export const hasProblems = (p: ProviderProblems) => p.reconnect.length + p.unavailable.length > 0;

/** Why repos or projects may be missing from the page, and what to do about it. */
export function ProviderNotes({ reconnect, unavailable }: ProviderProblems) {
  return (
    <>
      {reconnect.map((p) => (
        <p key={p} className="note note-warn mb-5">
          Your {tag(p)} login has ended, so its projects are not shown.{' '}
          <a href={connectUrl(p)} className="link">
            Connect {tag(p)} again
          </a>
        </p>
      ))}
      {unavailable.map((p) => (
        <p key={p} className="note note-warn mb-5">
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
    <section data-glow className="panel mb-6 p-6 sm:p-8">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** The one thing to do next. */
export const button = 'btn btn-spark';
/** Anything else. */
export const quietButton = 'btn btn-quiet';
export const input = 'field';
