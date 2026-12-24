import type { ReactNode } from 'react';
import Link from 'next/link';
import './globals.css';
import { Backdrop } from '@/components/backdrop';
import { Plus, Star } from '@/components/icons';
import { NavLinks } from '@/components/nav';
import { logout } from '@/lib/actions';
import { currentUser } from '@/lib/session';
import { button } from '@/lib/ui';

export const metadata = { title: 'UI Machine' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  return (
    <html lang="en">
      <body>
        <Backdrop />
        {user && (
          <header className="sticky top-0 z-40 border-b border-line bg-ink-950/75 backdrop-blur-xl">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-6 py-3">
              <Link href="/" className="group flex items-center gap-2 font-bold tracking-tight">
                <Star className="h-5 w-5 text-spark transition-transform duration-700 ease-spring group-hover:rotate-180" />
                UI Machine
              </Link>
              <NavLinks />
              <div className="ml-auto flex items-center gap-4 text-sm">
                <Link href="/welcome" className="hidden text-mist transition-colors hover:text-fog md:block">
                  How it works
                </Link>
                <span className="hidden text-haze md:block">{user.name}</span>
                <form action={logout}>
                  <button className="text-mist transition-colors hover:text-fog">Log out</button>
                </form>
                <Link href="/screens/new" className={button}>
                  <Plus className="h-4 w-4" /> New screen
                </Link>
              </div>
            </div>
          </header>
        )}
        <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>
      </body>
    </html>
  );
}
