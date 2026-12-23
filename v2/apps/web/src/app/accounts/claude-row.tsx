'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { cancelClaude, connectClaude, disconnectOwnClaude, sendCode } from '@/lib/actions';
import type { ClaudeView } from '@/lib/claude';
import { readClaudeCode } from '@/lib/claude-code';
import { button, input } from '@/lib/ui';

const quiet = 'text-sm text-slate-500 hover:text-red-700';

/**
 * Claude on the Accounts page. Anthropic's page cannot come back to ours by itself: it shows a code. So Connect
 * opens it in a small window, and pasting the code anywhere on this page finishes the sign-in. Claude's page cuts
 * its link to the page that opened it, so only the person can close that window.
 */
export function ClaudeRow({ claude }: { claude: ClaudeView }) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const { login } = claude;
  const open = !!login && login.state !== 'failed';
  const popup = useRef<Window | null>(null);
  const [sending, startSending] = useTransition();
  const url = login?.state === 'waiting' ? login.url : null;

  // Opened in the click itself, or the browser blocks it. The link comes a few seconds later.
  const openPopup = (address = '') => {
    const left = Math.max(0, window.screenX + (window.outerWidth - 560) / 2);
    popup.current = window.open(address, 'uim-claude', `popup,width=560,height=760,left=${left},top=80`);
    if (popup.current && !address) {
      popup.current.document.title = 'Claude';
      popup.current.document.body.textContent = 'Opening Claude…';
    }
    return popup.current;
  };

  useEffect(() => {
    if (!url || !popup.current || popup.current.closed) return;
    popup.current.opener = null; // Claude's page gets no way back into this one
    popup.current.location.replace(url);
  }, [url]);

  // No link came: do not leave an empty window behind.
  const failed = login?.state === 'failed';
  useEffect(() => {
    if (failed) popup.current?.close();
  }, [failed]);

  useEffect(() => {
    if (!url) return;
    const onPaste = (e: ClipboardEvent) => {
      const pasted = readClaudeCode(e.clipboardData?.getData('text') ?? '');
      if (!pasted?.includes('#')) return; // not a whole code: a normal paste
      e.preventDefault();
      const form = new FormData();
      form.set('code', pasted);
      startSending(() => sendCode(form));
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [url]);

  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => router.refresh(), 1000);
    return () => clearInterval(t);
  }, [open, router]);

  return (
    <li className="py-3">
      <div className="flex items-center justify-between">
        <span className="font-medium">Claude</span>
        <span className="flex items-center gap-3 text-sm">
          {claude.connected && !claude.refused && (
            <span className="text-green-700">
              Connected{claude.loginExpiresAt && ` (until ${claude.loginExpiresAt})`}
            </span>
          )}
          {claude.refused && <span className="text-red-700">Claude refused the login</span>}
          {!open && (!claude.connected || claude.refused || claude.endsSoon) && (
            <form action={connectClaude} onSubmit={() => openPopup()}>
              <button className={button}>{claude.connected ? 'Connect again' : 'Connect'}</button>
            </form>
          )}
          {!open && claude.connected && (
            <form action={disconnectOwnClaude}>
              <button className={quiet}>Disconnect</button>
            </form>
          )}
        </span>
      </div>

      {!claude.connected && !open && (
        <p className="mt-1 text-sm text-slate-600">
          Your screens are built with your own Claude subscription, and count in its usage.
        </p>
      )}
      {claude.endsSoon && !claude.refused && !open && (
        <p className="mt-1 text-sm text-amber-700">
          Your Claude login ends soon. Connect again to keep going.
        </p>
      )}
      {claude.pausedUntil && (
        <p className="mt-1 text-sm text-amber-700">
          Your Claude usage limit is reached. Your screens wait until {claude.pausedUntil}.
        </p>
      )}
      {login?.state === 'failed' && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {login.error}
        </p>
      )}

      {open && (
        <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
          {login.state === 'starting' && <p role="status">Opening Claude…</p>}
          {(login.state === 'checking' || sending) && <p role="status">Connecting…</p>}
          {url && !sending && (
            <>
              <p>
                In the Claude window, accept and copy the code. Then close that window and press <b>Ctrl+V</b>{' '}
                here.
              </p>
              <form action={sendCode} onSubmit={() => setCode('')} className="mt-3 flex gap-2">
                <input
                  name="code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Paste the code here"
                  aria-label="Code from Claude"
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus
                  className={`${input} min-w-0 flex-1 bg-white font-mono`}
                  required
                />
                {code && <button className={button}>Finish</button>}
              </form>
              <p className="mt-2 text-slate-600">
                No window?{' '}
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => {
                    const w = openPopup(url);
                    if (!w) return; // blocked: the link opens a normal tab
                    w.opener = null;
                    e.preventDefault();
                  }}
                  className="font-medium text-blue-700 hover:underline"
                >
                  Open Claude
                </a>
              </p>
            </>
          )}
          <form action={cancelClaude} onSubmit={() => popup.current?.close()} className="mt-3">
            <button className={quiet}>Cancel</button>
          </form>
        </div>
      )}
    </li>
  );
}
