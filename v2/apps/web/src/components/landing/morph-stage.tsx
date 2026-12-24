'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { runMorph } from '../morph';
import { Star } from '../icons';
import { Pip } from '../pip';

/** The hero: its words (`children`) and, beside them, the design that becomes code. */
export function MorphStage({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const star = useRef<HTMLDivElement>(null);
  const [plain, setPlain] = useState(false);

  useEffect(() => {
    // A new canvas each time: one that lost its WebGL context cannot be used again.
    const canvas = document.createElement('canvas');
    canvas.className = 'absolute inset-0 h-full w-full transition-opacity duration-1000 opacity-0';
    host.current!.append(canvas);
    let over = false;
    let stop = () => {};
    runMorph(canvas, slot.current!, star.current!)
      .then((s) => {
        if (over) return s();
        stop = s;
        canvas.classList.remove('opacity-0');
      })
      .catch(() => !over && setPlain(true));
    return () => {
      over = true;
      stop();
      canvas.remove();
    };
  }, []);

  return (
    <section className="relative">
      <div ref={host} aria-hidden className="pointer-events-none absolute inset-0" />
      <div className="relative mx-auto grid min-h-[calc(100svh-1px)] max-w-[1240px] grid-cols-1 items-center gap-4 px-6 pt-16 pb-10 md:grid-cols-[1.12fr_1fr] md:pt-10">
        <div className="page order-2 text-center md:order-1 md:text-left">{children}</div>
        <div
          ref={slot}
          aria-hidden
          className="order-1 flex h-[42svh] items-center justify-center md:order-2 md:h-[min(78svh,740px)]"
        >
          {plain && <Pip mood="happy" className="w-48" />}
        </div>
      </div>
      <div ref={star} aria-hidden className="pointer-events-none absolute top-0 left-0 opacity-0">
        <Star className="-mt-4 -ml-4 h-8 w-8 text-spark" />
      </div>
    </section>
  );
}
