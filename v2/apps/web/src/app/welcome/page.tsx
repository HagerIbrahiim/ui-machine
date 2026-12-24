import { redirect } from 'next/navigation';
import { Landing } from '@/components/landing/landing';
import { currentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** The front page again, for people who are already logged in. */
export default async function Welcome() {
  if (!(await currentUser())) redirect('/login');
  return <Landing signIn={null} />;
}
