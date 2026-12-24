'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Branch, Check, Star } from '../icons';

const mono = 'font-mono text-[13px] leading-7';

/** The machine's real steps, in the order a job runs them. */
const STEPS: Array<{ title: string; text: string; picture: ReactNode }> = [
  {
    title: 'It reads the design',
    text: 'The plugin in your own Figma hands over the frame you linked: every size, colour, text and picture.',
    picture: (
      <div className="relative h-60 w-64">
        <div className="absolute inset-0 rounded-lg bg-[#fff8f6] shadow-2xl ring-2 ring-[#d99aa4]">
          <div className="m-5 h-6 w-28 rounded bg-[#2a1419]" />
          <div className="mx-5 h-24 rounded-2xl bg-[#8f2740]" />
          <div className="mx-5 mt-5 h-10 rounded-xl bg-[#dba0a9]" />
        </div>
        <div className="absolute inset-x-[-18px] h-0.5 animate-[scan_4s_ease-in-out_infinite] bg-spark shadow-[0_0_26px_6px_rgb(200_100_120/0.4)]" />
        <span className={`${mono} absolute top-16 -right-18 text-spark`}>r = 16</span>
        <span className={`${mono} absolute top-3 -left-20 text-spark`}>22 / 700</span>
        <span className={`${mono} absolute -right-20 bottom-6 text-spark`}>#DBA0A9</span>
      </div>
    ),
  },
  {
    title: 'It learns your app',
    text: 'It opens your repo, builds it once before any change, and finds your theme, components and rules.',
    picture: (
      <ul className={`${mono} w-80`}>
        {[
          ['app/', false],
          ['  theme/colors', true],
          ['  theme/type', true],
          ['  components/PrimaryButton', true],
          ['  components/TopBar', true],
          ['  data/', false],
          ['.ui-machine/', false],
          ['  rules', true],
        ].map(([name, used], i) => (
          <li
            key={i}
            className={`flex items-center justify-between rounded-md px-3 whitespace-pre ${used ? 'text-fog' : 'text-haze'}`}
          >
            {name}
            {used && <Star className="h-3.5 w-3.5 text-spark" />}
          </li>
        ))}
      </ul>
    ),
  },
  {
    title: 'Claude writes the screen',
    text: 'One screen with all its states, made from your own pieces instead of new ones.',
    picture: (
      <pre className={`${mono} text-mist`}>
        <span className="text-haze">screen</span> <span className="text-spark">Rewards</span>(state) {'{'}
        {'\n  '}
        <span className="text-built">TopBar</span>(state.title)
        {'\n  '}
        <span className="text-built">MemberCard</span>(points = state.points)
        {'\n  '}
        <span className="text-built">PrimaryButton</span>(strings.redeem)
        <span className="ml-1 inline-block h-4 w-2 animate-[blink_1s_steps(1)_infinite] bg-spark align-middle" />
        {'\n}'}
      </pre>
    ),
  },
  {
    title: 'It checks its own work',
    text: 'The screen is drawn and measured against the frame, corrected, then measured once more without Claude.',
    picture: (
      <div className="flex items-center gap-7">
        {(['Figma', 'App'] as const).map((n) => (
          <div key={n} className="text-center">
            <div
              className={`h-52 w-32 rounded-2xl bg-[#fff8f6] p-3 ring-2 ${n === 'Figma' ? 'ring-[#d99aa4]' : 'ring-built'}`}
            >
              <div className="h-4 w-16 rounded bg-[#2a1419]" />
              <div className="mt-3 h-20 rounded-xl bg-[#8f2740]" />
              <div className="mt-3 h-2 rounded bg-[#2a1419]/20" />
              <div className="mt-3 h-8 rounded-lg bg-[#dba0a9]" />
            </div>
            <p className={`mt-3 text-xs font-semibold ${n === 'Figma' ? 'text-spark' : 'text-built'}`}>{n}</p>
          </div>
        ))}
        <span
          className="absolute flex h-14 w-14 items-center justify-center rounded-full bg-spark text-white shadow-[0_0_50px_rgb(138_33_57/0.35)]"
          style={{ left: 'calc(50% - 28px)', top: 'calc(50% - 42px)' }}
        >
          <Check className="h-7 w-7" />
        </span>
      </div>
    ),
  },
  {
    title: 'You get a pull request',
    text: 'With the design and the app side by side for every state, and whatever Claude decided on its own.',
    picture: (
      <div className="w-80 rounded-2xl border border-line-strong bg-ink-950/70 p-5 text-sm">
        <p className="flex items-center gap-2 font-semibold">
          <Branch className="h-5 w-5 text-built" /> Rewards screen
        </p>
        <p className="mt-2 font-mono text-xs text-haze">ui-machine/rewards → release/18</p>
        <div className="mt-5 grid grid-cols-3 gap-2.5">
          {['Gold', 'Silver', 'Empty'].map((s) => (
            <div key={s} className="rounded-lg bg-[#fff8f6] p-2 text-[10px] font-semibold text-[#2a1419]">
              <div className="mb-1.5 h-12 rounded bg-[#8f2740]" />
              {s}
            </div>
          ))}
        </div>
        <p className="mt-5 flex items-center gap-2 text-built">
          <Check className="h-4 w-4" /> 3 of 3 states match Figma
        </p>
      </div>
    ),
  },
];

/** Scrolling tells the story: the words pass by, the picture stays and changes with them. */
export function Story() {
  const [at, setAt] = useState(0);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    // The step that crosses the middle of the window is the current one.
    const watch = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && setAt(Number((e.target as HTMLElement).dataset.n))),
      { rootMargin: '-48% 0px -48% 0px' },
    );
    list.current!.querySelectorAll('li[data-n]').forEach((li) => watch.observe(li));
    return () => watch.disconnect();
  }, []);

  return (
    <section className="mx-auto max-w-[1240px] px-6 pt-24">
      <h2 className="display reveal max-w-2xl text-[clamp(2rem,3.6vw,3.2rem)]">
        What happens when you press Build
      </h2>
      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_1.25fr]">
        <ol ref={list} className="relative min-w-0">
          <span className="absolute top-0 bottom-0 left-[19px] hidden w-px bg-line-strong lg:block" />
          <span
            className="absolute top-0 left-[18px] hidden w-[3px] rounded bg-spark transition-[height] duration-700 ease-out-soft lg:block"
            style={{ height: `${((at + 0.5) / STEPS.length) * 100}%` }}
          />
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              data-n={i}
              className={`flex flex-col justify-center py-10 transition-opacity duration-500 lg:min-h-[56vh] lg:pl-16 ${
                i === at ? '' : 'lg:opacity-35'
              }`}
            >
              <span
                className={`absolute left-0 hidden h-10 w-10 items-center justify-center rounded-full border text-sm font-bold transition-all duration-500 ease-spring lg:flex ${
                  i <= at ? 'border-spark bg-spark text-white' : 'border-line-strong bg-ink-900 text-haze'
                } ${i === at ? 'scale-125' : ''}`}
              >
                {i + 1}
              </span>
              <h3 className="text-2xl font-bold tracking-tight">{s.title}</h3>
              <p className="mt-3 max-w-md leading-relaxed text-mist">{s.text}</p>
              <div className="panel relative mt-6 flex min-h-80 items-center justify-center overflow-hidden p-6 lg:hidden">
                <div className="scale-[0.62] sm:scale-90">{s.picture}</div>
              </div>
            </li>
          ))}
        </ol>
        <div className="hidden lg:block">
          <div className="panel sticky top-[16vh] h-[68vh] max-h-[620px] overflow-hidden" aria-hidden>
            {STEPS.map((s, i) => (
              <div
                key={s.title}
                className="absolute inset-0 flex items-center justify-center transition-all duration-700 ease-out-soft"
                style={{
                  opacity: i === at ? 1 : 0,
                  transform: `translateY(${(i - at) * 60}px) scale(${i === at ? 1.32 : 1}) rotate(${(i - at) * 3}deg)`,
                  visibility: Math.abs(i - at) > 1 ? 'hidden' : 'visible',
                }}
              >
                {s.picture}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
