import { Branch, Check } from '@/components/icons';
import { Pip, type Mood } from '@/components/pip';

export interface PreviewState {
  name: string;
  ok: boolean;
  isDefault: boolean;
}

const SHOWN = 4;

/** What the form adds up to: the states as a hand of cards, the way of the code, and what is still missing. */
export function Preview({
  screen,
  base,
  states,
  checks,
  mood,
}: {
  screen: string;
  base: string;
  states: PreviewState[];
  checks: Array<{ label: string; ok: boolean }>;
  mood: Mood;
}) {
  // The state shown first lies on top.
  const cards = [...states].sort((a, b) => Number(b.isDefault) - Number(a.isDefault)).slice(0, SHOWN);
  const more = states.length - cards.length;
  return (
    <>
      <div
        className="relative h-72 overflow-hidden rounded-t-[1.35rem] border-b border-line bg-ink-950/45"
        aria-hidden
      >
        {cards.map((c, i) => (
          <div
            key={i}
            className={`absolute top-9 left-[56%] h-56 w-34 rounded-2xl border-2 p-3 transition-all duration-700 ease-spring ${
              c.ok
                ? 'border-[#d99aa4] bg-[#fff8f6] shadow-2xl'
                : 'border-dashed border-line-strong bg-ink-900'
            }`}
            style={{
              zIndex: SHOWN - i,
              transform: `translate(calc(-50% + ${i * 30}px), ${i * 7}px) rotate(${i * 7 - 3}deg)`,
              transformOrigin: '50% 110%',
            }}
          >
            <p className={`truncate text-xs font-bold ${c.ok ? 'text-[#2a1419]' : 'text-haze'}`}>
              {c.name || 'State'}
            </p>
            <div className={`mt-3 h-20 rounded-xl ${c.ok ? 'bg-[#8f2740]' : 'bg-ink-800'}`} />
            <div className={`mt-3 h-2 rounded ${c.ok ? 'bg-[#2a1419]/25' : 'bg-ink-800'}`} />
            <div className={`mt-2 h-2 w-2/3 rounded ${c.ok ? 'bg-[#2a1419]/25' : 'bg-ink-800'}`} />
            <div className={`mt-4 h-8 rounded-lg ${c.ok ? 'bg-[#dba0a9]' : 'bg-ink-800'}`} />
          </div>
        ))}
        {more > 0 && (
          <span className="absolute top-4 right-4 text-xs font-semibold text-mist">+{more} more</span>
        )}
        <Pip mood={mood} className="absolute! bottom-1 left-4 z-10 w-20" />
      </div>
      <div className="space-y-5 p-6">
        <div>
          <p className={`truncate text-xl font-bold tracking-tight ${screen ? '' : 'text-haze'}`}>
            {screen || 'Your screen'}
          </p>
          <p className="mt-1.5 flex min-w-0 items-center gap-2 font-mono text-xs text-haze">
            <Branch className="h-4 w-4 shrink-0" />
            <span className="truncate">{base ? `new branch → ${base}` : 'new branch → base branch'}</span>
          </p>
        </div>
        <ul className="space-y-2 text-sm">
          {checks.map((c) => (
            <li
              key={c.label}
              className={`flex items-center gap-2.5 transition-colors duration-500 ${c.ok ? 'text-fog' : 'text-haze'}`}
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full transition-all duration-500 ease-spring ${
                  c.ok ? 'bg-built text-white' : 'scale-90 border border-line-strong'
                }`}
              >
                {c.ok && <Check className="h-3 w-3" />}
              </span>
              {c.label}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
