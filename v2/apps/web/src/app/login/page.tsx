import { redirect } from 'next/navigation';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';
import { ErrorNote } from '@/lib/ui';

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentUser()) redirect('/');
  const { error } = await searchParams;
  const providers = Object.values(machine().providers);
  return (
    <div className="mx-auto mt-16 max-w-sm text-center">
      <h1 className="mb-2 text-2xl font-semibold">UI Machine</h1>
      <p className="mb-8 text-sm text-slate-600">Figma frames in, verified UI code out, as a pull request.</p>
      <ErrorNote error={error} />
      <div className="flex flex-col gap-3">
        {providers.map((p) => (
          <a
            key={p.id}
            href={`/auth/${p.id}/start`}
            className="rounded-md border border-slate-300 bg-white px-4 py-2.5 font-medium hover:bg-slate-100"
          >
            Continue with {p.label}
          </a>
        ))}
        {providers.length === 0 && (
          <p className="text-sm text-red-700">
            No login is set up yet: add the GitHub or Bitbucket app settings.
          </p>
        )}
      </div>
      <p className="mt-8 text-xs text-slate-500">
        No password of our own. You can connect the other account later.
      </p>
    </div>
  );
}
