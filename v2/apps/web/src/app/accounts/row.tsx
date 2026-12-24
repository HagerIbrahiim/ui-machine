import type { ReactNode } from 'react';
import { Check } from '@/components/icons';

/** One account: its sign, its name, its state or button, and whatever comes below. */
export function AccountRow({
  icon,
  name,
  about,
  right,
  children,
}: {
  icon: ReactNode;
  name: string;
  about?: ReactNode;
  right: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li data-glow className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-line bg-ink-950/60">
          {icon}
        </span>
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-lg font-semibold tracking-tight">{name}</p>
          {about && <div className="text-sm text-mist">{about}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">{right}</div>
      </div>
      {children}
    </li>
  );
}

export function Connected({ children }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-semibold text-built">
      <Check className="h-4 w-4" /> Connected{children}
    </span>
  );
}
