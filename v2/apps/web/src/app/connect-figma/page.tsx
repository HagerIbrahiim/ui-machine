import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { isUuid, pluginRequest } from '@uim/store';
import { allowFigmaPlugin } from '@/lib/actions';
import { machine } from '@/lib/server';
import { currentUser } from '@/lib/session';
import { button } from '@/lib/ui';
import { Pip, type Mood } from '@/components/pip';

export const dynamic = 'force-dynamic';

/** Opened by the Figma plugin: the person allows it to read the links they paste. */
export default async function ConnectFigma({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  const user = await currentUser();
  if (!user) redirect(isUuid(id) ? `/connect-figma/login?id=${id}` : '/login');
  const request = await pluginRequest(machine().sql, id ?? '');
  if (!request || request.allowed)
    return (
      <Ask title="This page is over" mood="sleep">
        <p className="text-mist">
          In Figma, open the UI Machine plugin and press <b className="text-fog">Connect</b> again.
        </p>
      </Ask>
    );
  return (
    <Ask title="Connect Figma?" mood="awake">
      <p className="text-mist">
        The plugin in your Figma may then read the frames whose links you paste here, {user.name}. It never
        sees your Figma password, and nobody else can use it.
      </p>
      <p className="mt-7 text-mist">Allow it only if Figma shows the same number:</p>
      <p className="my-4 flex justify-center gap-2.5 font-mono text-4xl font-bold" aria-label={request.code}>
        {[...request.code].map((digit, i) => (
          <span
            key={i}
            aria-hidden
            className="flex h-18 w-14 items-center justify-center rounded-2xl border border-spark/50 bg-ink-950/70 text-spark"
          >
            {digit}
          </span>
        ))}
      </p>
      <form action={allowFigmaPlugin.bind(null, request.id)} className="mt-7">
        <button className={`${button} px-10! py-3.5! text-base!`}>Allow</button>
      </form>
    </Ask>
  );
}

function Ask({ title, mood, children }: { title: string; mood: Mood; children: ReactNode }) {
  return (
    <section data-glow className="panel mx-auto mt-28 max-w-xl px-8 pt-24 pb-10 text-center">
      <Pip mood={mood} className="absolute! -top-20 left-1/2 w-28 -translate-x-1/2" />
      <h1 className="display mb-4 text-3xl">{title}</h1>
      {children}
    </section>
  );
}
