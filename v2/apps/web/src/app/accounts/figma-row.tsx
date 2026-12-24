import Link from 'next/link';
import { FigmaMark } from '@/components/icons';
import { disconnectFigmaPlugin } from '@/lib/actions';
import { button } from '@/lib/ui';
import { AccountRow, Connected } from './row';

/** Figma on the Accounts page: the plugin in the person's own Figma reads the links they paste. */
export function FigmaRow({ connected }: { connected: boolean }) {
  return (
    <AccountRow
      icon={<FigmaMark className="h-6 w-6" />}
      name="Figma"
      about={
        connected
          ? 'Reads the frames you link.'
          : 'Free, and once only. The next page shows each step with a picture.'
      }
      right={
        connected ? (
          <>
            <Connected />
            <Link href="/figma-plugin" className="link">
              How to use it
            </Link>
            <form action={disconnectFigmaPlugin}>
              <button className="link-danger">Disconnect</button>
            </form>
          </>
        ) : (
          <Link href="/figma-plugin" className={button}>
            Connect
          </Link>
        )
      }
    />
  );
}
