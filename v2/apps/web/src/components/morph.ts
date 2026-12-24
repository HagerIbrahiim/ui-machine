/**
 * The front page's scene: a phone screen comes apart into grains, the grains settle as its code, and the code
 * becomes the running app. Plain WebGL, about 200,000 points, drawn only while the scene can be seen.
 */
const W = 310;
const H = 640;
const SCALE = 3;
const REST = 2.6;
const FLY = 2.5;
const CYCLE = REST + FLY;
const TOUCH: [number, number] = [60, -40];

const INK = '#2a1419';
const SOFT = '#6f5d60';
const WINE = '#8a2139';

type Pen = CanvasRenderingContext2D;
type Picture = { canvas: HTMLCanvasElement; w: number; h: number };

function picture(w: number, h: number, draw: (g: Pen) => void): Picture {
  const canvas = document.createElement('canvas');
  canvas.width = w * SCALE;
  canvas.height = h * SCALE;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.scale(SCALE, SCALE);
  draw(g);
  return { canvas, w, h };
}

const box = (
  g: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
};

const slope = (g: Pen, at: [number, number, number, number], stops: Array<[number, string]>) => {
  const l = g.createLinearGradient(...at);
  stops.forEach(([p, c]) => l.addColorStop(p, c));
  return l;
};

function phone(sans: string) {
  return picture(W, H, (g) => {
    const text = (s: string, x: number, y: number, weight: number, size: number, fill: string) => {
      g.font = `${weight} ${size}px ${sans}`;
      g.fillStyle = fill;
      g.fillText(s, x, y);
    };
    box(g, 0, 0, W, H, 46, '#dcc9ca');
    box(g, 1.5, 1.5, W - 3, H - 3, 44.5, '#ffffff');
    box(
      g,
      9,
      9,
      W - 18,
      H - 18,
      37,
      slope(
        g,
        [0, 0, W, H],
        [
          [0, '#fffefd'],
          [1, '#faf3f1'],
        ],
      ),
    );
    text('9:41', 34, 40, 640, 12, INK);
    box(g, W / 2 - 36, 20, 72, 22, 11, INK);
    box(g, W - 56, 30, 22, 11, 3, INK);
    text('Rewards', 28, 100, 640, 29, INK);
    box(g, W - 62, 76, 32, 32, 16, '#ecd5d6');
    box(
      g,
      24,
      126,
      W - 48,
      176,
      26,
      slope(
        g,
        [28, 125, W - 28, 305],
        [
          [0, '#5e1428'],
          [0.32, '#9b3049'],
          [0.5, '#e2a9b1'],
          [0.66, '#8f2740'],
          [1, '#4d1020'],
        ],
      ),
    );
    text('Gold member', 44, 158, 600, 12, '#fdeff0');
    text('2,450', 42, 262, 560, 50, '#ffffff');
    text('points to spend', 44, 284, 550, 12, '#fbe6e8');
    text('Next level', 28, 338, 550, 13, SOFT);
    text('70%', W - 54, 338, 620, 13, INK);
    box(g, 24, 350, W - 48, 7, 4, '#eadfdd');
    box(g, 24, 350, (W - 48) * 0.7, 7, 4, WINE);
    [
      ['Free coffee', '300', 384],
      ['Two tickets', '900', 454],
    ].forEach(([name, points, top], i) => {
      const y = top as number;
      box(g, 24, y, W - 48, 60, 18, '#f5ebe9');
      box(
        g,
        34,
        y + 10,
        40,
        40,
        13,
        slope(
          g,
          [34, y, 74, y + 50],
          [
            [0, '#d99aa4'],
            [1, '#a84a5f'],
          ],
        ),
      );
      g.save();
      g.translate(54, y + 30);
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.lineJoin = 'round';
      g.beginPath();
      if (i === 0) {
        g.roundRect(-9, -6, 14, 14, [1, 1, 6, 6]);
        g.moveTo(5, -3);
        g.quadraticCurveTo(11, -3, 11, 0);
        g.quadraticCurveTo(11, 3, 5, 3);
      } else {
        g.roundRect(-11, -7, 22, 14, 3);
        for (const d of [-7, -1.5, 4]) {
          g.moveTo(4, d);
          g.lineTo(4, d + 3);
        }
      }
      g.stroke();
      g.restore();
      text(name as string, 88, y + 36, 580, 14, INK);
      text(points as string, W - 64, y + 36, 550, 13, SOFT);
    });
    box(g, 24, 542, W - 48, 56, 20, INK);
    g.textAlign = 'center';
    text('Redeem points', W / 2, 575, 640, 15, '#fff');
  });
}

function code(mono: string) {
  const quiet = '#8f7a7d';
  const lines: Array<Array<[string, string]>> = [
    [
      [quiet, 'screen '],
      [WINE, 'Rewards'],
    ],
    [
      [INK, '  Header'],
      [quiet, '("Rewards")'],
    ],
    [
      [INK, '  MemberCard'],
      [quiet, '('],
    ],
    [
      [quiet, '    level  = '],
      [WINE, 'member.level'],
    ],
    [
      [quiet, '    points = '],
      [WINE, 'member.points'],
    ],
    [[quiet, '  )']],
    [
      [INK, '  Progress'],
      [quiet, '(member.next)'],
    ],
    [
      [INK, '  RewardRow'],
      [quiet, '(rewards[0])'],
    ],
    [
      [INK, '  RewardRow'],
      [quiet, '(rewards[1])'],
    ],
    [
      [INK, '  Button'],
      [quiet, '("Redeem points")'],
    ],
  ];
  return picture(400, 560, (g) => {
    g.font = `600 21px ${mono}`;
    lines.forEach((line, i) => {
      let x = 26;
      for (const [fill, s] of line) {
        g.fillStyle = fill;
        g.fillText(s, x, 48 + i * 52);
        x += g.measureText(s).width;
      }
    });
  });
}

const shadow = () =>
  picture(W + 240, H + 240, (g) => {
    g.shadowColor = 'rgba(94, 20, 40, .30)';
    g.shadowBlur = 60 * SCALE;
    g.shadowOffsetY = 34 * SCALE;
    box(g, 132, 132, W - 24, H - 24, 46, '#ead9d9');
    g.shadowColor = 'transparent';
    g.globalCompositeOperation = 'destination-out';
    box(g, 122, 122, W - 4, H - 4, 44, '#000');
  });

const PROJECT = `uniform vec2 view, centre, turn; uniform float zoom;
vec4 project(vec3 p) {
  p *= zoom;
  float c = cos(turn.x), s = sin(turn.x); p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
  c = cos(turn.y); s = sin(turn.y); p = vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
  float w = 1.0 - p.z / 1700.0;
  return vec4((p.xy + centre * w) * vec2(2.0, -2.0) / view, 0.0, w);
}`;

const GRAIN = `attribute vec2 a, b; attribute vec4 ca, cb, r; uniform float t, dpr; uniform vec2 touch; varying vec4 c;
${PROJECT}
void main() {
  float late = min(length(a - touch) / 620.0, 1.0) * 0.42 + r.x * 0.10;
  float p = clamp((t - late) / 0.48, 0.0, 1.0), e = p * p * p * (p * (p * 6.0 - 15.0) + 10.0), k = sin(3.14159 * p);
  vec2 q = mix(a, b, e), away = normalize(a - touch + 0.01);
  float spin = r.y * 6.283 + e * 3.5;
  vec3 fly = vec3(away * k * (16.0 + 70.0 * r.z)
    + vec2(sin(q.y * 0.012 + t * 5.0 + r.y * 2.0), cos(q.x * 0.011 - t * 4.0 + r.z * 2.0)) * 34.0 * k
    + vec2(cos(spin), sin(spin)) * k * 34.0 * r.w, k * (40.0 + 330.0 * r.w * r.w * r.w));
  c = mix(ca, cb, smoothstep(0.35, 0.8, p));
  c.rgb = mix(c.rgb, mix(vec3(0.42, 0.08, 0.17), vec3(0.85, 0.56, 0.61), r.x), k * (0.55 + 0.4 * r.z));
  c.a *= mix(1.0, 0.22 + 0.7 * r.z * r.z, k);
  gl_Position = project(vec3(q, 0.0) + fly);
  gl_PointSize = dpr * zoom * mix(1.5, 0.75 + 1.5 * r.z * r.w, k);
  c.rgb *= c.a;
}`;
const GRAIN_COLOUR = 'precision mediump float; varying vec4 c; void main() { gl_FragColor = c; }';
const SHEET = `attribute vec2 a; uniform vec2 size; varying vec2 u; ${PROJECT}
void main() { u = a; gl_Position = project(vec3((a - 0.5) * size, 0.0)); }`;
const SHEET_COLOUR = `precision mediump float; varying vec2 u; uniform sampler2D image; uniform float alpha;
void main() { gl_FragColor = texture2D(image, u) * alpha; }`;

/** The dense points of a picture, one for each of its pixels that is not see-through. */
function points({ canvas, w, h }: Picture) {
  const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
  const at = new Float32Array(w * h * 2);
  const colour = new Uint8Array(w * h * 4);
  let n = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((y * SCALE + 1) * canvas.width + x * SCALE + 1) * 4;
      if (data[i + 3]! < 90) continue;
      at[n * 2] = x - w / 2 + 0.5;
      at[n * 2 + 1] = y - h / 2 + 0.5;
      colour.set(data.subarray(i, i + 4), n * 4);
      n++;
    }
  return { at, colour, n };
}

function program(gl: WebGLRenderingContext, vertex: string, fragment: string) {
  const p = gl.createProgram()!;
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const s = gl.createShader(kind)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'shader');
  const places = new Map<string, WebGLUniformLocation | null>();
  const uniform = (name: string) => {
    if (!places.has(name)) places.set(name, gl.getUniformLocation(p, name));
    return places.get(name)!;
  };
  const inputs = new Map<string, number>();
  const input = (name: string) => {
    if (!inputs.has(name)) inputs.set(name, gl.getAttribLocation(p, name));
    return inputs.get(name)!;
  };
  return { p, uniform, input };
}

/**
 * Runs the scene on `canvas`. The phone stands where `slot` is; `star` is the little light that sets it off.
 * Returns how to stop it.
 */
export async function runMorph(canvas: HTMLCanvasElement, slot: HTMLElement, star: HTMLElement) {
  const sans = "'Mona Sans Variable', sans-serif";
  const mono = "'JetBrains Mono Variable', monospace";
  await Promise.all([document.fonts.load(`600 20px ${sans}`), document.fonts.load(`600 20px ${mono}`)]);
  const gl = canvas.getContext('webgl', { antialias: true, premultipliedAlpha: true });
  if (!gl) throw new Error('no WebGL');

  const buffer = (data: BufferSource) => {
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  };
  const texture = ({ canvas: c }: Picture) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return t;
  };

  const grain = program(gl, GRAIN, GRAIN_COLOUR);
  const sheet = program(gl, SHEET, SHEET_COLOUR);
  const screen = phone(sans);
  const text = code(mono);
  const from = points(screen);
  const to = points(text);
  const N = from.n;
  // The code has fewer points than the phone, so several grains land on the same one, near where they left.
  const at = new Float32Array(N * 2);
  const colour = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    const j = Math.min(to.n - 1, Math.max(0, Math.floor((i / N + (Math.random() - 0.5) * 0.05) * to.n)));
    at.set(to.at.subarray(j * 2, j * 2 + 2), i * 2);
    colour.set(to.colour.subarray(j * 4, j * 4 + 4), i * 4);
  }
  const random = buffer(new Float32Array(N * 4).map(() => Math.random()));
  const corners = buffer(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
  const app = {
    at: buffer(from.at.subarray(0, N * 2)),
    colour: buffer(from.colour.subarray(0, N * 4)),
    image: texture(screen),
    w: W,
    h: H,
    solid: 1,
  };
  const written = {
    at: buffer(at),
    colour: buffer(colour),
    image: texture(text),
    w: text.w,
    h: text.h,
    solid: 0,
  };
  const shade = { image: texture(shadow()), w: W + 240, h: H + 240 };
  const scenes = [app, written];
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let clock = 0;
  let before = 0;
  let frame = 0;

  const paint = () => {
    const area = canvas.getBoundingClientRect();
    const place = slot.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio);
    const [w, h] = [area.width, area.height];
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const n = Math.floor(clock / CYCLE);
    const a = scenes[n % 2]!;
    const b = scenes[(n + 1) % 2]!;
    const local = clock % CYCLE;
    const t = Math.max(0, (local - REST) / FLY);
    const zoom = Math.min(1.12, place.height / (H + 20), place.width / 330);
    const cx = place.left - area.left + place.width / 2;
    const cy = place.top - area.top + place.height / 2;
    const turn = [
      -0.26 + Math.sin(clock * 0.5) * 0.07 + mouse.x * 0.35,
      0.06 + Math.cos(clock * 0.4) * 0.03 - mouse.y * 0.2,
    ];

    const use = (p: typeof grain) => {
      gl.useProgram(p.p);
      gl.uniform2f(p.uniform('view'), w, h);
      gl.uniform2f(p.uniform('centre'), cx - w / 2, cy - h / 2);
      gl.uniform2f(p.uniform('turn'), turn[0]!, turn[1]!);
      gl.uniform1f(p.uniform('zoom'), zoom);
      for (let i = 0; i < 5; i++) gl.disableVertexAttribArray(i);
    };
    const feed = (p: typeof grain, name: string, b: WebGLBuffer, size: number, bytes = false) => {
      const l = p.input(name);
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, size, bytes ? gl.UNSIGNED_BYTE : gl.FLOAT, bytes, 0, 0);
    };
    const draw = (s: { image: WebGLTexture; w: number; h: number }, alpha: number) => {
      if (alpha <= 0) return;
      use(sheet);
      feed(sheet, 'a', corners, 2);
      gl.uniform2f(sheet.uniform('size'), s.w, s.h);
      gl.uniform1f(sheet.uniform('alpha'), alpha);
      gl.bindTexture(gl.TEXTURE_2D, s.image);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    draw(shade, a.solid * Math.max(0, 1 - t * 4) + b.solid * Math.max(0, (t - 0.75) * 4));
    if (t <= 0) draw(a, 1);
    else {
      use(grain);
      feed(grain, 'a', a.at, 2);
      feed(grain, 'b', b.at, 2);
      feed(grain, 'ca', a.colour, 4, true);
      feed(grain, 'cb', b.colour, 4, true);
      feed(grain, 'r', random, 4);
      gl.uniform1f(grain.uniform('t'), t);
      gl.uniform1f(grain.uniform('dpr'), dpr);
      gl.uniform2f(grain.uniform('touch'), ...TOUCH);
      gl.drawArrays(gl.POINTS, 0, N);
      draw(b, Math.max(0, (t - 0.86) / 0.14));
    }

    // The star comes in on a small arc, lands, and bursts.
    const k = Math.min(1, Math.max(0, (local - REST + 1) / 1.02));
    const e = k * k * (3 - 2 * k);
    const x = cx + TOUCH[0] * zoom - (1 - e) * 300 * zoom;
    const y = cy + TOUCH[1] * zoom + (1 - e) * 250 * zoom - Math.sin(e * 3.14) * 90 * zoom;
    star.style.transform = `translate(${x}px, ${y}px) rotate(${e * 270}deg) scale(${k < 1 ? 0.5 + 0.5 * e : 1 + t * 14})`;
    star.style.opacity = String(calm || k <= 0 ? 0 : k < 1 ? Math.min(1, k * 4) : Math.max(0, 1 - t * 9));
  };

  const go = (now: number) => {
    clock += Math.min(0.05, Math.max(0, now - before) / 1000); // the first frame can be dated before the start
    before = now;
    mouse.x += (mouse.tx - mouse.x) * 0.06;
    mouse.y += (mouse.ty - mouse.y) * 0.06;
    paint();
    frame = requestAnimationFrame(go);
  };
  const move = (e: PointerEvent) => {
    mouse.tx = e.clientX / innerWidth - 0.5;
    mouse.ty = e.clientY / innerHeight - 0.5;
  };
  const seen = new IntersectionObserver(([e]) => {
    cancelAnimationFrame(frame);
    if (!e!.isIntersecting) return;
    before = performance.now();
    if (calm) paint();
    else frame = requestAnimationFrame(go);
  });
  const still = () => calm && paint();
  seen.observe(canvas);
  addEventListener('pointermove', move, { passive: true });
  addEventListener('resize', still);
  return () => {
    seen.disconnect();
    cancelAnimationFrame(frame);
    removeEventListener('pointermove', move);
    removeEventListener('resize', still);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
}
