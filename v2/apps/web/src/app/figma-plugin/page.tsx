import Link from 'next/link';
import { hasPlugin } from '@uim/store';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { button } from '@/lib/ui';
import { SetupBar } from '@/components/journey';
import { ConnectSteps } from './steps';

export const dynamic = 'force-dynamic';

export default async function FigmaPlugin({ searchParams }: { searchParams: Promise<{ allowed?: string }> }) {
  const user = await requireUser();
  const { allowed } = await searchParams;
  const connected = await hasPlugin(machine().sql, user.id);
  return (
    <>
      <SetupBar userId={user.id} here="figma" />
      <ConnectSteps connected={connected} allowed={allowed === '1'}>
        <h3 className="mb-2 text-xl font-bold tracking-tight">Now, for each screen</h3>
        <ol className="list-decimal space-y-2 pl-5 leading-relaxed marker:text-spark">
          <li>
            Keep the plugin&rsquo;s window open in the design&rsquo;s file. If you closed it, open it again:
            step 4 shows how.
          </li>
          <li>
            Click the frame in Figma and press <b>Ctrl+L</b>. That copies its link.
          </li>
          <li>Paste the link on the New screen page, and press Build.</li>
        </ol>
        <Link href="/screens/new" className={`${button} mt-6`}>
          New screen
        </Link>
      </ConnectSteps>
    </>
  );
}
