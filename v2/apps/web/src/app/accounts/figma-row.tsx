'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { cancelFigma, connectFigma, disconnectFigmaPlugin, disconnectOwnFigma } from '@/lib/actions';
import type { FigmaView } from '@/lib/figma';
import { button } from '@/lib/ui';

const quiet = 'text-sm text-slate-500 hover:text-red-700';

/**
 * Figma on the Accounts page. The plugin is the main way: designs are sent from the person's own Figma. The other
 * way reads frame links, for a website on the person's own PC.
 */
export function FigmaRow({ figma, plugin }: { figma: FigmaView; plugin: boolean }) {
  return (
    <li className="py-3">
      <div className="flex items-center justify-between">
        <span className="font-medium">Figma</span>
        <span className="flex items-center gap-3 text-sm">
          {plugin ? (
            <>
              <span className="text-green-700">Connected</span>
              <Link href="/figma-plugin" className="text-blue-700 hover:underline">
                Plugin
              </Link>
              <form action={disconnectFigmaPlugin}>
                <button className={quiet}>Disconnect</button>
              </form>
            </>
          ) : (
            <Link href="/figma-plugin" className={button}>
              Connect
            </Link>
          )}
        </span>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {plugin
          ? 'In Figma: select a frame, open the UI Machine plugin, press Send.'
          : 'A small plugin in your own Figma sends your designs here.'}
      </p>
      <details className="mt-2 text-sm" open={!!figma.login || figma.connected}>
        <summary className="cursor-pointer text-slate-500">
          Paste frame links instead (only on this PC)
        </summary>
        <FigmaLinks figma={figma} />
      </details>
    </li>
  );
}

/**
 * Signing in for frame links. Connect opens a small window with the person's own Figma app, where they sign in on
 * Figma's own page. The window closes by itself once Figma is signed in.
 */
function FigmaLinks({ figma }: { figma: FigmaView }) {
  const router = useRouter();
  const { login } = figma;
  const open = !!login && login.state !== 'failed';
  const screen = login?.state === 'waiting' ? login.screen : null;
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
    <div className="py-2">
      <div className="flex items-center justify-between">
        <span>Figma sign-in</span>
        <span className="flex items-center gap-3 text-sm">
          {figma.connected && !figma.refused && <span className="text-green-700">Connected</span>}
          {figma.refused && <span className="text-red-700">Figma signed you out</span>}
          {!open && (!figma.connected || figma.refused) && (
            <form action={connectFigma} onSubmit={() => openPopup()}>
              <button className={button}>{figma.connected ? 'Connect again' : 'Connect'}</button>
            </form>
          )}
          {!open && figma.connected && (
            <form action={disconnectOwnFigma}>
              <button className={quiet}>Disconnect</button>
            </form>
          )}
        </span>
      </div>

      {!figma.connected && !open && (
        <p className="mt-1 text-sm text-slate-600">
          Your designs are read with your own Figma account. Use files you can edit, or your own copy.
        </p>
      )}
      {login?.state === 'failed' && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {login.error}
        </p>
      )}

      {open && (
        <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
          {login.state === 'starting' && <p role="status">Opening Figma…</p>}
          {login.state === 'saving' && <p role="status">Signed in. Saving your login…</p>}
          {screen && (
            <>
              <p>
                In the Figma window, press <b>Log in with browser</b> and sign in. The window closes by
                itself.
              </p>
              <p className="mt-2 text-slate-600">
                No window?{' '}
                <a
                  href={screen}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => {
                    if (openPopup(screen)) e.preventDefault(); // blocked: the link opens a normal tab
                  }}
                  className="font-medium text-blue-700 hover:underline"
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
    </div>
  );
}
