import type { ReactNode } from 'react';
import Link from 'next/link';
import './globals.css';
import { logout } from '@/lib/actions';
import { currentUser } from '@/lib/session';

export const metadata = { title: 'UI Machine' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  return (
    <html lang="en">
      <body>
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-3">
            <Link href="/" className="font-semibold">
              UI Machine
            </Link>
            {user && (
              <nav className="flex items-center gap-4 text-sm">
                <Link href="/screens/new">New screen</Link>
                <Link href="/projects/add">Add project</Link>
                <Link href="/accounts">Accounts</Link>
                <span className="text-slate-500">{user.name}</span>
                <form action={logout}>
                  <button className="text-slate-500 hover:text-slate-900">Log out</button>
                </form>
              </nav>
            )}
          </div>
        </header>
        <main className="mx-auto max-w-4xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
