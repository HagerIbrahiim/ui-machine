'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Check } from '@/components/icons';
import { burst } from '@/components/fx';
import { Shot } from '@/lib/shot';
import { Card, button } from '@/lib/ui';

const STEPS: Array<{ title: string; body: ReactNode }> = [
  {
    title: 'Download the plugin',
    body: (
      <>
        <a href="/figma-plugin/download" className={button}>
          Download
        </a>
        <p className="mt-3">
          Then open your Downloads folder, right-click <b>ui-machine-figma.zip</b> → <b>Extract All</b>.
        </p>
        <p className="mt-1 text-mist">Keep the new folder: Figma reads the plugin from it.</p>
      </>
    ),
  },
  {
    title: 'Open a design in the Figma app',
    body: (
      <>
        <p>
          Open any design file you can edit, in the <b>Figma desktop app</b>. Figma in the browser cannot add
          this plugin.
        </p>
        <p className="mt-1 text-mist">
          No app yet?{' '}
          <a href="https://www.figma.com/downloads/" target="_blank" rel="noreferrer" className="link">
            Get it from Figma
          </a>
          , it is free.
        </p>
      </>
    ),
  },
  {
    title: 'Add the plugin to Figma',
    body: (
      <>
        <p>
          Press the Figma menu (top left) → <b>Plugins → Development → Import plugin from manifest…</b>
        </p>
        <Shot name="import" alt="Figma menu, Plugins, Development, Import plugin from manifest" />
        <p className="mt-3">
          Pick the file <b>manifest.json</b> in the folder from step 1.
        </p>
      </>
    ),
  },
  {
    title: 'Open the plugin',
    body: (
      <>
        <p>
          The same menu again: <b>Plugins → Development → UI Machine</b>
        </p>
        <Shot name="run" alt="Figma menu, Plugins, Development, UI Machine" />
      </>
    ),
  },
  {
    title: 'Press Connect, then Allow',
    body: (
      <>
        <p>
          Press <b>Connect</b> in the plugin&rsquo;s window.
        </p>
        <Shot name="connect" alt="The plugin's window with the Connect button" />
        <p className="mt-3">
          Your browser opens a page here. Check that the number is the same as in Figma, then press{' '}
          <b>Allow</b>.
        </p>
        <Shot name="allow" alt="The page with the number and the Allow button" />
      </>
    ),
  },
];

/**
 * One step at a time, each with a picture. The page sees by itself when Figma is connected: then every step is
 * done, and `children` says what comes next.
 */
export function ConnectSteps({
  connected,
  allowed,
  children,
}: {
  connected: boolean;
  /** The person just pressed Allow. The plugin hears it a few seconds later. */
  allowed: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<number | null>(null);
  const at = picked ?? (connected || allowed ? STEPS.length : 0);
  const step = STEPS[at];

  useEffect(() => {
    if (connected) return;
    const check = async () => {
      const res = await fetch('/figma-plugin/status').catch(() => null);
      if (!res?.ok || !((await res.json()) as { connected: boolean }).connected) return;
      setPicked(null);
      burst({ x: innerWidth / 2, y: innerHeight / 3 }, { n: 90, speed: 620 });
      router.refresh();
    };
    const t = setInterval(check, 2000);
    // A browser slows the timer of a tab in the background, so coming back to it checks at once.
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, [connected, router]);

  return (
    <Card title={connected ? 'Figma is connected' : 'Connect your Figma'}>
      <p className="mb-7 text-mist">
        {connected
          ? 'All steps are done. You do not do them again.'
          : 'About 3 minutes, once only. It is free. After that you only paste links.'}
      </p>
      <div className="flex flex-col gap-8 sm:flex-row">
        <ol className="shrink-0 space-y-1 text-sm sm:w-72">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                onClick={() => setPicked(i)}
                aria-current={i === at ? 'step' : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-300 ${
                  i === at ? 'bg-ink-700/70 font-semibold' : 'text-mist hover:bg-ink-700/35'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors duration-500 ${
                    connected || i < at
                      ? 'bg-built text-white'
                      : i === at
                        ? 'bg-spark text-white'
                        : 'border border-line-strong text-haze'
                  }`}
                >
                  {connected || i < at ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                {s.title}
              </button>
            </li>
          ))}
        </ol>
        <div key={at} className="min-w-0 flex-1 animate-[rise_.5s_var(--ease-out-soft)] leading-relaxed">
          {step ? (
            <>
              <h3 className="mb-4 text-2xl font-bold tracking-tight">
                {at + 1}. {step.title}
              </h3>
              {step.body}
              {!connected && (
                <div className="mt-5 flex items-center gap-4">
                  {at < STEPS.length - 1 ? (
                    <button type="button" onClick={() => setPicked(at + 1)} className={button}>
                      Done, next step
                    </button>
                  ) : (
                    <p role="status" className="text-mist">
                      Waiting for Figma… This page changes by itself when you are connected.
                    </p>
                  )}
                  {at > 0 && (
                    <button
                      type="button"
                      onClick={() => setPicked(at - 1)}
                      className="text-mist hover:text-fog"
                    >
                      Back
                    </button>
                  )}
                </div>
              )}
            </>
          ) : connected ? (
            children
          ) : (
            <p role="status">Allowed. Waiting for Figma… Keep the plugin&rsquo;s window open.</p>
          )}
        </div>
      </div>
    </Card>
  );
}
