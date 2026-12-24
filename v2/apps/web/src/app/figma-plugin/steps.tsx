'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Shot } from '@/lib/shot';
import { Card, button } from '@/lib/ui';

const link = 'font-medium text-blue-700 hover:underline';

const STEPS: Array<{ title: string; body: ReactNode }> = [
  {
    title: 'Download the plugin',
    body: (
      <>
        <a href="/figma-plugin/download" className={`${button} inline-block`}>
          Download
        </a>
        <p className="mt-3">
          Then open your Downloads folder, right-click <b>ui-machine-figma.zip</b> → <b>Extract All</b>.
        </p>
        <p className="mt-1 text-slate-600">Keep the new folder: Figma reads the plugin from it.</p>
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
        <p className="mt-1 text-slate-600">
          No app yet?{' '}
          <a href="https://www.figma.com/downloads/" target="_blank" rel="noreferrer" className={link}>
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

/** One step at a time, each with a picture. The page sees by itself when Figma is connected. */
export function ConnectSteps() {
  const router = useRouter();
  const [at, setAt] = useState(0);
  const step = STEPS[at]!;

  useEffect(() => {
    const t = setInterval(async () => {
      const res = await fetch('/figma-plugin/status').catch(() => null);
      if (res?.ok && ((await res.json()) as { connected: boolean }).connected) router.refresh();
    }, 2000);
    return () => clearInterval(t);
  }, [router]);

  return (
    <Card title="Connect your Figma">
      <p className="mb-4 text-sm text-slate-600">
        About 3 minutes, once only. It is free. After that you only paste links.
      </p>
      <div className="flex flex-col gap-6 sm:flex-row">
        <ol className="shrink-0 space-y-1 text-sm sm:w-60">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                onClick={() => setAt(i)}
                aria-current={i === at ? 'step' : undefined}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left ${
                  i === at ? 'bg-slate-100 font-medium' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${
                    i < at ? 'bg-green-600 text-white' : i === at ? 'bg-slate-900 text-white' : 'bg-slate-200'
                  }`}
                >
                  {i < at ? '✓' : i + 1}
                </span>
                {s.title}
              </button>
            </li>
          ))}
        </ol>
        <div className="min-w-0 flex-1 text-sm">
          <h3 className="mb-2 text-base font-semibold">
            {at + 1}. {step.title}
          </h3>
          {step.body}
          <div className="mt-5 flex items-center gap-4">
            {at < STEPS.length - 1 ? (
              <button type="button" onClick={() => setAt(at + 1)} className={button}>
                Done, next step
              </button>
            ) : (
              <p role="status" className="text-slate-600">
                Waiting for Figma… This page changes by itself when you are connected.
              </p>
            )}
            {at > 0 && (
              <button
                type="button"
                onClick={() => setAt(at - 1)}
                className="text-slate-500 hover:text-slate-900"
              >
                Back
              </button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
