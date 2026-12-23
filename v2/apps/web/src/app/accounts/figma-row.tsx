'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { FigmaView } from '@/lib/figma';
import { button } from '@/lib/ui';

/**
 * Figma on the Accounts page. The person signs in on Figma's own page, inside the Figma box, shown in a small
 * window. That window closes by itself once the box is signed in.
 */
export function FigmaRow({ figma }: { figma: FigmaView }) {
  const router = useRouter();
  const { state, screenUrl } = figma;
  const popup = useRef<Window | null>(null);
  const [blocked, setBlocked] = useState(false);

  const connect = () => {
    const left = Math.max(0, window.screenX + (window.outerWidth - 1200) / 2);
    popup.current = window.open(screenUrl, 'uim-figma', `popup,width=1200,height=800,left=${left},top=60`);
    setBlocked(!popup.current);
  };

  // Signed in: the box now opens the design file by itself.
  useEffect(() => {
    if (state !== 'starting' && state !== 'ready') return;
    popup.current?.close();
    popup.current = null;
  }, [state]);

  useEffect(() => {
    if (state === 'ready') return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [state, router]);

  return (
    <li className="py-3">
      <div className="flex items-center justify-between">
        <span className="font-medium">Figma</span>
        <span role="status" className="text-sm">
          {state === 'ready' && <span className="text-green-700">Connected</span>}
          {state === 'starting' && <span className="text-slate-600">Opening the design file…</span>}
          {state === 'off' && <span className="text-red-700">Figma is not running</span>}
          {state === 'login' && (
            <button type="button" onClick={connect} className={button}>
              Connect
            </button>
          )}
        </span>
      </div>
      {state === 'login' && (
        <p className="mt-1 text-sm text-slate-600">
          In the window, press <b>Log in with browser</b> and sign in. It closes by itself. Every screen built
          on this machine uses this Figma account.
        </p>
      )}
      {state === 'login' && blocked && (
        <p role="alert" className="mt-1 text-sm">
          Your browser blocked the window.{' '}
          <a
            href={screenUrl}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-blue-700 hover:underline"
          >
            Open Figma
          </a>
        </p>
      )}
      {state === 'starting' && (
        <p className="mt-1 text-sm text-slate-600">This takes 1-2 minutes. You can leave this page.</p>
      )}
    </li>
  );
}
