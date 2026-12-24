import css from './pip.module.css';

export type Mood = 'awake' | 'work' | 'happy' | 'sleep';

/** Pip, a small phone with a face: how things are going, at a glance. */
export function Pip({ mood = 'awake', className = '' }: { mood?: Mood; className?: string }) {
  const shut = mood === 'happy' || mood === 'sleep';
  return (
    <span className={`relative block ${className}`} aria-hidden>
      <svg viewBox="0 0 120 150" className={`${css.pip} ${css[mood]} block w-full overflow-visible`}>
        <ellipse cx="60" cy="143" rx="30" ry="4" className={css.shade} />
        <g className={css.body}>
          <rect
            x="26"
            y="18"
            width="68"
            height="112"
            rx="20"
            fill="#fff"
            stroke="#e3c6ca"
            strokeWidth="2.5"
          />
          <rect x="33" y="25" width="54" height="98" rx="14" fill="#fbefee" />
          <rect x="50" y="30" width="20" height="5" rx="2.5" fill="#2a1419" />
          <g fill="none" stroke="#2a1419" strokeWidth="3.4" strokeLinecap="round">
            {shut ? (
              <path d={mood === 'happy' ? 'M43 66q4-6 8 0M69 66q4-6 8 0' : 'M43 64q4 5 8 0M69 64q4 5 8 0'} />
            ) : (
              <g className={css.eyes} fill="#2a1419" stroke="none">
                <circle cx="47" cy="64" r="3.8" />
                <circle cx="73" cy="64" r="3.8" />
              </g>
            )}
            <path
              d={mood === 'sleep' ? 'M57 77h6' : mood === 'happy' ? 'M52 74q8 10 16 0' : 'M55 75q5 5 10 0'}
            />
          </g>
          <circle cx="41" cy="75" r="4.6" fill="#f0bcc3" />
          <circle cx="79" cy="75" r="4.6" fill="#f0bcc3" />
          <rect x="41" y="96" width="38" height="13" rx="6.5" fill="#8a2139" />
          <g className={css.lines} fill="#8a2139">
            <rect x="44" y="101" width="8" height="3" rx="1.5" />
            <rect x="56" y="101" width="8" height="3" rx="1.5" />
            <rect x="68" y="101" width="8" height="3" rx="1.5" />
          </g>
        </g>
      </svg>
    </span>
  );
}
