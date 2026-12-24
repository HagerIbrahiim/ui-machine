'use client';

import { useState } from 'react';

/** The first picture of a built screen. Old pictures are deleted from the machine: then a drawing stands in. */
export function Thumb({ src, status }: { src: string | null; status: string }) {
  const [gone, setGone] = useState(false);
  if (src && !gone)
    return (
      <img
        // A picture that failed before React was here fires no error event any more.
        ref={(img) => {
          if (img?.complete && img.naturalWidth === 0) setGone(true);
        }}
        src={src}
        alt=""
        loading="lazy"
        onError={() => setGone(true)}
        className="h-full w-full object-cover object-top transition-transform duration-700 ease-out-soft group-hover:scale-105"
      />
    );
  const live = status === 'running' || status === 'queued';
  const line = live
    ? 'bg-[linear-gradient(90deg,var(--color-ink-700),#d99aa4,var(--color-ink-700))] bg-[length:200%_100%] animate-[shimmer_2.4s_linear_infinite]'
    : 'bg-ink-700';
  return (
    <div className="flex h-full items-end justify-center bg-ink-950/60 pt-6">
      <div className="h-full w-32 space-y-2 rounded-t-2xl border border-b-0 border-line-strong bg-ink-900 p-3 transition-transform duration-500 ease-spring group-hover:-translate-y-1.5">
        <div className={`h-3 w-14 rounded ${line}`} />
        <div className={`h-14 rounded-lg ${line}`} />
        <div className={`h-2 rounded ${line}`} />
        <div className={`h-7 rounded-md ${line}`} />
      </div>
    </div>
  );
}
