'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { cancelFigma, connectFigma, disconnectFigmaPlugin, disconnectOwnFigma } from '@/lib/actions';
import type { FigmaView } from '@/lib/figma';
import { button } from '@/lib/ui';
import { FigmaMark } from '@/components/icons';
import { AccountRow, Connected } from './row';

const quiet = 'link-danger text-sm';

/**
 * Figma on the Accounts page. Connect opens a small window with a Figma app that runs on the machine, where the
 * person signs in on Figma's own page. The window closes by itself. The plugin is the other way, for people who
 * have Figma's desktop app, or who open this website from another PC than the machine's.
 */
export function FigmaRow({ figma, plugin }: { figma: FigmaView; plugin: boolean }) {
  const router = useRouter();
  const { login } = figma;
  const open = !!login && login.state !== 'failed';
  const screen = login?.state === 'waiting' ? login.screen : null;
  const works = figma.connected && !figma.refused;
  const popup = useRef<Window | null>(null);

  // Opened in the click itself, or the browser blocks it. The screen comes a few seconds later.
  const openPopup = (address = '') => {
    const left = Math.max(0, window.screenX + (window.outerWidth - 1200) / 2);
    popup.current = window.open(address, 'uim-figma', `popup,width=1200,height=790,left=${left},top=60`);
    if (popup.current && !address) {
      popup.current.document.title = 'Figma';
      popup.current.document.body.textContent = 'Opening Figma… This takes about 30 seconds.';
    }
    return popup.current;
  };

  useEffect(() => {
    if (screen && popup.current && !popup.current.closed) popup.current.location.replace(screen);
  }, [screen]);

  // Signed in, failed or cancelled: the window has nothing more to show.
  const needed = login?.state === 'starting' || login?.state === 'waiting';
  const wasNeeded = useRef(false);
  useEffect(() => {
    if (wasNeeded.current && !needed) popup.current?.close();
    wasNeeded.current = needed;
  }, [needed]);

  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => router.refresh(), 1000);
    return () => clearInterval(t);
  }, [open, router]);

  return (
    <AccountRow
      icon={<FigmaMark className="h-6 w-6" />}
      name="Figma"
      about={
        works
          ? 'Reads the frames you link. Use files you can edit, or your own copy.'
          : plugin
            ? 'Your plugin reads the frames you link.'
            : 'Sign in once, with an account that can edit the design file, or your own copy of it.'
      }
      right={
        <>
          {(works || plugin) && <Connected />}
          {figma.refused && <span className="font-semibold text-figma">Figma signed you out</span>}
          {!open && !works && (figma.refused || !plugin) && (
            <form action={connectFigma} onSubmit={() => openPopup()}>
              <button className={button}>{figma.refused ? 'Connect again' : 'Connect'}</button>
            </form>
          )}
          {!open && figma.connected && (
            <form action={disconnectOwnFigma}>
              <button className={quiet}>Disconnect</button>
            </form>
          )}
        </>
      }
    >
      {login?.state === 'failed' && (
        <p role="alert" className="note note-bad mt-4">
          {login.error}
        </p>
      )}

      {open && (
        <div className="mt-5 rounded-2xl border border-spark/40 bg-ink-950/50 p-5 text-sm">
          {login.state === 'starting' && <p role="status">Opening Figma…</p>}
          {login.state === 'saving' && (
            <p role="status">Signed in. Saving your login… This takes up to a minute.</p>
          )}
          {screen && (
            <>
              <p>
                In the Figma window, press <b>Log in with browser</b> and sign in. Then press{' '}
                <b>Open the desktop app</b>, once. The window closes by itself.
              </p>
              <p className="mt-2 text-mist">
                No window?{' '}
                <a
                  href={screen}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => {
                    if (openPopup(screen)) e.preventDefault(); // blocked: the link opens a normal tab
                  }}
                  className="link"
                >
                  Open Figma
                </a>
              </p>
            </>
          )}
          {login.state !== 'saving' && (
            <form action={cancelFigma} className="mt-3">
              <button className={quiet}>Cancel</button>
            </form>
          )}
        </div>
      )}

      {plugin ? (
        <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-mist">
          <span>{works ? 'The plugin is connected too, and not needed.' : 'No more plugin?'}</span>
          {!works && !open && !figma.refused && (
            <form action={connectFigma} onSubmit={() => openPopup()}>
              <button className="link">Sign in instead</button>
            </form>
          )}
          <Link href="/figma-plugin" className="link">
            How to use it
          </Link>
          <form action={disconnectFigmaPlugin}>
            <button className={quiet}>Disconnect the plugin</button>
          </form>
        </div>
      ) : (
        !works && (
          <p className="mt-4 text-sm text-mist">
            Is this website on another PC? Then{' '}
            <Link href="/figma-plugin" className="link">
              use the plugin
            </Link>{' '}
            in your own Figma app.
          </p>
        )
      )}
    </AccountRow>
  );
}
