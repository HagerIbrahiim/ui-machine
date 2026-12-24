import Link from 'next/link';
import { disconnectFigmaPlugin } from '@/lib/actions';
import { button } from '@/lib/ui';

/** Figma on the Accounts page: the plugin in the person's own Figma reads the links they paste. */
export function FigmaRow({ connected }: { connected: boolean }) {
  return (
    <li className="py-3">
      <div className="flex items-center justify-between">
        <span className="font-medium">Figma</span>
        {connected ? (
          <span className="flex items-center gap-3 text-sm">
            <span className="text-green-700">Connected</span>
            <Link href="/figma-plugin" className="text-blue-700 hover:underline">
              How to use it
            </Link>
            <form action={disconnectFigmaPlugin}>
              <button className="text-slate-500 hover:text-red-700">Disconnect</button>
            </form>
          </span>
        ) : (
          <Link href="/figma-plugin" className={button}>
            Connect
          </Link>
        )}
      </div>
      {!connected && (
        <p className="mt-1 text-sm text-slate-600">
          Free, and once only. The next page shows each step with a picture.
        </p>
      )}
    </li>
  );
}
