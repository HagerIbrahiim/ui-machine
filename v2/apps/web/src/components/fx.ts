const COLOURS = ['#8a2139', '#d98f9c', '#f0bcc3', '#5e1428'];

export type Shape = 'dot' | 'ring' | 'plus' | 'star' | 'heart' | 'tile' | 'braces' | 'tag';

/** Draws one small thing around 0,0. `r` is about half its size. */
export function drawShape(g: CanvasRenderingContext2D, shape: Shape, r: number) {
  g.beginPath();
  switch (shape) {
    case 'dot':
      g.arc(0, 0, r * 0.45, 0, 7);
      return g.fill();
    case 'ring':
      g.arc(0, 0, r * 0.7, 0, 7);
      return g.stroke();
    case 'plus':
      g.moveTo(-r * 0.65, 0);
      g.lineTo(r * 0.65, 0);
      g.moveTo(0, -r * 0.65);
      g.lineTo(0, r * 0.65);
      return g.stroke();
    case 'star':
      g.moveTo(0, -r);
      for (const [cx, cy, x, y] of [
        [1, -1, 1, 0],
        [1, 1, 0, 1],
        [-1, 1, -1, 0],
        [-1, -1, 0, -1],
      ] as const)
        g.quadraticCurveTo(cx * r * 0.16, cy * r * 0.16, x * r, y * r);
      return g.fill();
    case 'heart':
      g.moveTo(0, r * 0.8);
      g.bezierCurveTo(-r * 1.5, -r * 0.15, -r * 0.7, -r * 1.1, 0, -r * 0.35);
      g.bezierCurveTo(r * 0.7, -r * 1.1, r * 1.5, -r * 0.15, 0, r * 0.8);
      return g.fill();
    case 'tile':
      g.roundRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4, r * 0.42);
      return g.stroke();
    default:
      g.font = `600 ${r * 1.7}px 'JetBrains Mono Variable', monospace`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(shape === 'braces' ? '{ }' : '</>', 0, 0);
  }
}

/** A small celebration, on a canvas of its own that goes away with it. */
export function burst(
  at: { x: number; y: number },
  { n = 16, speed = 260 }: { n?: number; speed?: number } = {},
) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, devicePixelRatio);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:60;pointer-events:none';
  document.body.append(canvas);
  const g = canvas.getContext('2d')!;
  const shapes: Shape[] = ['dot', 'star', 'heart', 'plus', 'dot'];
  const bits = Array.from({ length: n }, (_, i) => {
    const angle = Math.random() * 6.283;
    const v = speed * (0.35 + Math.random() * 0.65);
    return {
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v - speed * 0.3,
      r: 4 + Math.random() * 6,
      spin: (Math.random() - 0.5) * 6,
      life: 0.7 + Math.random() * 0.7,
      shape: shapes[i % shapes.length]!,
      colour: COLOURS[i % COLOURS.length]!,
    };
  });
  const start = performance.now();
  const paint = (now: number) => {
    const t = Math.max(0, now - start) / 1000;
    if (t > 1.4) return canvas.remove();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const b of bits) {
      const left = 1 - t / b.life;
      if (left <= 0) continue;
      const slow = (1 - Math.exp(-3 * t)) / 3;
      g.save();
      g.translate(at.x + b.vx * slow * 1.6, at.y + b.vy * slow * 1.6 + 170 * t * t);
      g.rotate(b.spin * t);
      g.globalAlpha = Math.min(1, left * 2);
      g.fillStyle = g.strokeStyle = b.colour;
      g.lineWidth = 2;
      g.lineCap = 'round';
      drawShape(g, b.shape, b.r);
      g.restore();
    }
    requestAnimationFrame(paint);
  };
  requestAnimationFrame(paint);
}
