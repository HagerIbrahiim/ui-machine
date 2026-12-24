import { redirect } from 'next/navigation';
import { Landing } from '@/components/landing/landing';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentUser()) redirect('/');
  const { error } = await searchParams;
  // Bitbucket first, as the main button: it is the login the team uses most.
  const providers = Object.values(machine().providers)
    .map((p) => ({ id: p.id, label: p.label, token: !!p.oauth && !!p.personalToken }))
    .sort((a, b) => Number(b.id === 'bitbucket') - Number(a.id === 'bitbucket'));
  return <Landing signIn={providers} error={error} />;
}
