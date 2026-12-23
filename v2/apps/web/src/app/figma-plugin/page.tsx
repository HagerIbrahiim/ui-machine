import { requireUser } from '@/lib/session';
import { Card, button } from '@/lib/ui';

export default async function FigmaPlugin() {
  await requireUser();
  return (
    <Card title="Connect your Figma">
      <p className="mb-4 text-sm text-slate-600">
        A small plugin in your own Figma sends your designs here. You set it up once. It is free, and it works
        in every file you can edit.
      </p>
      <ol className="list-decimal space-y-3 pl-5 text-sm">
        <li>
          <a href="/figma-plugin/download" className={button}>
            Download the plugin
          </a>
          <p className="mt-2 text-slate-600">Then unzip it: right-click the file → Extract All.</p>
        </li>
        <li>
          Open any design file in the <b>Figma desktop app</b> (a browser cannot add plugins).
        </li>
        <li>
          Open the Figma menu → <b>Plugins → Development → Import plugin from manifest…</b> and pick{' '}
          <span className="font-mono">manifest.json</span> in the unzipped folder.
        </li>
        <li>
          Open <b>Plugins → Development → UI Machine</b> and press <b>Connect</b>. Your browser opens here:
          press <b>Allow</b>.
        </li>
      </ol>
      <p className="mt-4 text-sm text-slate-600">
        After that, for each screen: select its frame, open the plugin, press <b>Send</b>. Keep the unzipped
        folder: Figma reads the plugin from it.
      </p>
    </Card>
  );
}
