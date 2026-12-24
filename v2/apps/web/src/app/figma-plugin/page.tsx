import Link from 'next/link';
import { hasPlugin } from '@uim/store';
import { machine } from '@/lib/server';
import { requireUser } from '@/lib/session';
import { Shot } from '@/lib/shot';
import { Card, button } from '@/lib/ui';
import { ConnectSteps } from './steps';

export const dynamic = 'force-dynamic';

export default async function FigmaPlugin() {
  const user = await requireUser();
  if (!(await hasPlugin(machine().sql, user.id))) return <ConnectSteps />;
  return (
    <Card title="✓ Figma is connected">
      <p className="text-sm">You do not connect again. For each screen:</p>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
        <li>
          Open the design&rsquo;s file in the Figma desktop app, and open the plugin from the menu below. Keep
          its window open.
        </li>
        <li>
          Click the frame and press <b>Ctrl+L</b>. That copies its link.
        </li>
        <li>Paste the link on the New screen page, and press Build.</li>
      </ol>
      <Link href="/screens/new" className={`${button} mt-4 inline-block`}>
        Paste a frame link
      </Link>
      <Shot name="run" alt="Figma menu, Plugins, Development, UI Machine" />
      <p className="mt-4 text-xs text-slate-500">
        On another computer?{' '}
        <a href="/figma-plugin/download" className="text-blue-700 hover:underline">
          Download the plugin
        </a>{' '}
        there, add it to Figma, and press Connect in it.
      </p>
    </Card>
  );
}
