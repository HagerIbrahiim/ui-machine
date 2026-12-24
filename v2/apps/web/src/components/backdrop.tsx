'use client';

import { useEffect, useRef } from 'react';
import { burst, drawShape, type Shape } from './fx';

const SHAPES: Shape[] = [
  'dot',
  'heart',
  'plus',
  'ring',
  'star',
  'dot',
  'tile',
  'braces',
  'dot',
  'star',
  'tag',
  'ring',
];

/**
 * What lies behind every page: a soft blush, and small things that drift over it and step aside for the pointer.
 * Also the light that follows the pointer on `[data-glow]` boxes, and the little burst of a pressed button.
 */
export function Backdrop() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const box = (e.target as Element | null)?.closest?.<HTMLElement>('[data-glow]');
      if (!box) return;
      const b = box.getBoundingClientRect();
      box.style.setProperty('--mx', `${e.clientX - b.left}px`);
      box.style.setProperty('--my', `${e.clientY - b.top}px`);
    };
    const press = (e: PointerEvent) => {
      const button = (e.target as Element | null)?.closest?.('.btn-spark');
      if (button && !(button as HTMLButtonElement).disabled) burst({ x: e.clientX, y: e.clientY });
    };
    addEventListener('pointermove', move, { passive: true });
    addEventListener('pointerdown', press, { passive: true });
    return () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerdown', press);
    };
  }, []);

  useEffect(() => {
    const canvas = ref.current!;
    const g = canvas.getContext('2d')!;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mouse = { x: -999, y: -999 };
    let frame = 0;
    let before = 0;
    let things: ReturnType<typeof make>[] = [];
    const make = (i: number) => ({
      x: Math.random() * innerWidth,
      y: Math.random() * innerHeight,
      push: { x: 0, y: 0 },
      depth: 0.35 + Math.random() * 0.65,
      phase: Math.random() * 6.283,
      shape: SHAPES[i % SHAPES.length]!,
    });
    const fit = () => {
      const dpr = Math.min(2, devicePixelRatio);
      canvas.width = innerWidth * dpr;
      canvas.height = innerHeight * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.min(70, Math.round((innerWidth * innerHeight) / 21000));
      things = Array.from({ length: n }, (_, i) => things[i] ?? make(i));
      if (calm) paint(0);
    };
    const paint = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, now - before) / 1000);
      before = now;
      g.clearRect(0, 0, innerWidth, innerHeight);
      const t = now / 1000;
      for (const o of things) {
        o.y -= dt * 13 * o.depth;
        if (o.y < -30) {
          o.y = innerHeight + 30;
          o.x = Math.random() * innerWidth;
        }
        o.x = Math.min(innerWidth, o.x);
        const x = o.x + Math.sin(t * 0.35 + o.phase) * 26 * o.depth;
        const dx = x + o.push.x - mouse.x;
        const dy = o.y + o.push.y - mouse.y;
        const near = Math.hypot(dx, dy);
        const want = near < 130 ? ((130 - near) / 130) * 58 : 0;
        o.push.x += ((dx / (near || 1)) * want - o.push.x) * 0.07;
        o.push.y += ((dy / (near || 1)) * want - o.push.y) * 0.07;
        g.save();
        g.translate(x + o.push.x, o.y + o.push.y);
        g.rotate(Math.sin(t * 0.5 + o.phase) * 0.35);
        g.globalAlpha = (0.13 + 0.25 * o.depth) * (0.75 + 0.25 * Math.sin(t * 0.9 + o.phase * 2));
        g.fillStyle = g.strokeStyle = o.depth > 0.72 ? '#a8435a' : '#d08c98';
        g.lineWidth = 1.8;
        g.lineCap = 'round';
        drawShape(g, o.shape, 4.5 + 6 * o.depth);
        g.restore();
      }
      if (!calm) frame = requestAnimationFrame(paint);
    };
    const move = (e: PointerEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    };
    fit();
    if (!calm) frame = requestAnimationFrame(paint);
    addEventListener('resize', fit);
    addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('resize', fit);
      removeEventListener('pointermove', move);
    };
  }, []);

  return (
    <div aria-hidden className="blush pointer-events-none fixed inset-0 -z-10">
      <canvas ref={ref} className="h-full w-full" />
    </div>
  );
}
