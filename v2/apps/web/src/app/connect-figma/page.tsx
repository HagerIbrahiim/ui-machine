import { redirect } from 'next/navigation';
import { isUuid, pluginRequest } from '@uim/store';
import { allowFigmaPlugin } from '@/lib/actions';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';
import { Card, button } from '@/lib/ui';

export const dynamic = 'force-dynamic';

/** Opened by the Figma plugin: the person allows it to send designs to their account. */
export default async function ConnectFigma({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; done?: string }>;
}) {
  const { id, done } = await searchParams;
  const user = await currentUser();
  if (!user) redirect(isUuid(id) ? `/connect-figma/login?id=${id}` : '/login');
  if (done)
    return (
      <Card title="Figma is connected">
        <p className="text-sm text-slate-600">
          Go back to Figma: select a frame and press <b>Send</b>. You can close this tab.
        </p>
      </Card>
    );
  const request = await pluginRequest(machine().sql, id ?? '');
  if (!request || request.allowed)
    return (
      <Card title="This page is over">
        <p className="text-sm text-slate-600">
          In Figma, open the UI Machine plugin and press <b>Connect</b> again.
        </p>
      </Card>
    );
  return (
    <Card title="Connect Figma?">
      <p className="text-sm text-slate-600">
        The plugin in your Figma may then send designs to your account, {user.name}. It never sees your Figma
        password, and nobody else can use it.
      </p>
      <p className="mt-4 text-sm text-slate-600">Allow it only if Figma shows the same number:</p>
      <p className="my-2 font-mono text-3xl font-semibold tracking-widest">{request.code}</p>
      <form action={allowFigmaPlugin.bind(null, request.id)} className="mt-4">
        <button className={button}>Allow</button>
      </form>
    </Card>
  );
}
