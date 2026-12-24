'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const PLACES = [
  { href: '/', label: 'My screens', here: (p: string) => p === '/' || /^\/screens\/(?!new)/.test(p) },
  { href: '/projects/add', label: 'Projects', here: (p: string) => p.startsWith('/projects') },
  {
    href: '/accounts',
    label: 'Accounts',
    here: (p: string) => p === '/accounts' || p === '/figma-plugin' || p === '/connect-figma',
  },
];

export function NavLinks() {
  const path = usePathname();
  return (
    <nav className="flex rounded-full border border-line bg-ink-950/50 p-1 text-sm font-medium">
      {PLACES.map((l) => {
        const here = l.here(path);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={here ? 'page' : undefined}
            className={`rounded-full px-3 py-1.5 whitespace-nowrap transition-colors duration-300 sm:px-4 ${
              here ? 'bg-ink-700 text-fog' : 'text-mist hover:text-fog'
            }`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
