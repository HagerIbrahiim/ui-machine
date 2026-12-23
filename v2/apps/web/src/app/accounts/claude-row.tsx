'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { cancelClaude, connectClaude, disconnectOwnClaude, sendCode } from '@/lib/actions';
import type { ClaudeView } from '@/lib/claude';
import { button, input } from '@/lib/ui';

const quiet = 'text-sm text-slate-500 hover:text-red-700';

/** Claude on the Accounts page. While a sign-in is open, the page asks again every 2 seconds. */
export function ClaudeRow({ claude }: { claude: ClaudeView }) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const { login } = claude;
  const open = !!login && login.state !== 'failed';

  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => router.refresh(), 2000);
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
            <form action={connectClaude}>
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
          {login.state === 'starting' && <p role="status">Getting your sign-in link…</p>}
          {login.state === 'checking' && <p role="status">Checking the code with Claude…</p>}
          {login.state === 'waiting' && login.url && (
            <ol className="list-decimal space-y-3 pl-5">
              <li>
                <a
                  href={login.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-blue-700 hover:underline"
                >
                  Open Claude
                </a>{' '}
                and press Accept. It is Anthropic&rsquo;s own page.
              </li>
              <li>
                <label htmlFor="claude-code">Copy the code it shows, and paste it here:</label>
                <form action={sendCode} onSubmit={() => setCode('')} className="mt-2 flex gap-2">
                  <input
                    id="claude-code"
                    name="code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    className={`${input} min-w-0 flex-1 bg-white font-mono`}
                    required
                  />
                  <button className={button}>Finish</button>
                </form>
              </li>
            </ol>
          )}
          <form action={cancelClaude} className="mt-3">
            <button className={quiet}>Cancel</button>
          </form>
        </div>
      )}
    </li>
  );
}
