import Link from 'next/link';
import type { CSSProperties } from 'react';
import { button } from '@/lib/ui';
import { setupSteps, type SetupId, type SetupStep } from '@/lib/setup';
import { Arrow, Check } from './icons';
import { Pip } from './pip';

/** The first visit: what to do, in order, with one button for the step that is next. */
export function Journey({ name, steps }: { name: string; steps: SetupStep[] }) {
  const next = steps.findIndex((s) => !s.done);
  const left = steps.length - 1 - steps.slice(0, -1).filter((s) => s.done).length;
  return (
    <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.35fr]">
      <div className="text-center lg:text-left">
        <Pip mood={left === 0 ? 'happy' : 'awake'} className="mx-auto w-32 lg:mx-0 lg:w-40" />
        <h1 className="display mt-10 text-[clamp(2rem,3.6vw,3.1rem)]">
          {left === 0 ? 'Everything is ready' : `Hi ${name.split(' ')[0]}, let’s get you ready`}
        </h1>
        <p className="mt-4 text-lg text-mist">
          {left === 0
            ? 'Now the fun part: your first screen.'
            : left === 1
              ? 'One thing to connect, then you build your first screen.'
              : `${left} things to connect, once only. Then you just paste links.`}
        </p>
      </div>
      <ol className="stagger">
        {steps.map((s, i) => {
          const now = i === next;
          return (
            <li key={s.id} style={{ '--i': i } as CSSProperties} className="relative pb-4 pl-16 last:pb-0">
              {i < steps.length - 1 && (
                <span
                  className={`absolute top-8 bottom-[-1.75rem] left-[21px] w-0.5 ${s.done ? 'bg-built' : 'bg-line-strong'}`}
                />
              )}
              <Dot
                step={s}
                n={i + 1}
                now={now}
                className={`absolute left-0 h-11 w-11 ${now ? 'top-6' : 'top-2'}`}
              />
              {now ? (
                <div data-glow className="panel border-spark/45! p-7">
                  <h2 className="text-2xl font-bold tracking-tight">{s.title}</h2>
                  <p className="mt-2 max-w-md text-mist">{s.why}</p>
                  <Link href={s.href} className={`${button} mt-6 px-5! py-3! text-base!`}>
                    {s.action} <Arrow />
                  </Link>
                </div>
              ) : (
                <div className="flex min-h-15 items-center justify-between gap-4 rounded-2xl px-5">
                  <span className={`text-lg font-semibold ${s.done ? 'text-mist' : 'text-haze'}`}>
                    {s.title}
                  </span>
                  {s.done && <span className="text-sm font-medium text-built">Done</span>}
                  {!s.done && s.id !== 'screen' && (
                    <Link href={s.href} className="link text-sm">
                      Do this one first
                    </Link>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Dot({
  step,
  n,
  now,
  className = '',
}: {
  step: SetupStep;
  n: number;
  now: boolean;
  className?: string;
}) {
  return (
    <span
      className={`flex items-center justify-center rounded-full text-sm font-bold ${className} ${
        step.done
          ? 'bg-built text-white'
          : now
            ? 'bg-spark text-white'
            : 'border border-line-strong bg-ink-900 text-haze'
      }`}
    >
      {now && (
        <span className="absolute inset-0 animate-[ping-soft_2.2s_ease-out_infinite] rounded-full bg-spark/45" />
      )}
      <span className="relative">{step.done ? <Check className="h-4 w-4" /> : n}</span>
    </span>
  );
}

/**
 * The same steps as a thin bar on the pages where they are done, so nobody has to find the way back. It goes
 * away for good with the first screen.
 */
export async function SetupBar({ userId, here }: { userId: number; here: SetupId }) {
  const steps = await setupSteps(userId);
  if (steps.every((s) => s.done)) return null;
  const next = steps.find((s) => !s.done)!;
  return (
    <nav aria-label="Getting ready" className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-4">
      <ol className="flex flex-1 items-center">
        {steps.map((s, i) => (
          <li key={s.id} className={`flex items-center ${i > 0 ? 'flex-1' : ''}`}>
            {i > 0 && (
              <span className="mx-3 h-0.5 min-w-4 flex-1 overflow-hidden rounded bg-line-strong">
                <span
                  className={`block h-full bg-built transition-[width] duration-1000 ${steps[i - 1]!.done ? 'w-full' : 'w-0'}`}
                />
              </span>
            )}
            <Link
              href={s.href}
              aria-current={s.id === here ? 'step' : undefined}
              className={`flex items-center gap-2.5 text-sm font-semibold transition-colors hover:text-fog ${
                s.id === here ? 'text-fog' : 'text-haze'
              }`}
            >
              <Dot step={s} n={i + 1} now={s === next} className="relative h-7 w-7 text-xs" />
              <span className="hidden md:block">{s.title}</span>
            </Link>
          </li>
        ))}
      </ol>
      {next.id !== here && (
        <Link href={next.href} className={button}>
          Next: {next.action} <Arrow className="h-4 w-4" />
        </Link>
      )}
    </nav>
  );
}
