import { redirect } from 'next/navigation';
import { Landing } from '@/components/landing/landing';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentUser()) redirect('/');
  const { error } = await searchParams;
  const providers = Object.values(machine().providers).map((p) => ({ id: p.id, label: p.label }));
  return <Landing signIn={providers} error={error} />;
}
