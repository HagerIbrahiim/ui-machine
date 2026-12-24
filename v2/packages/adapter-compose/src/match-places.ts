/**
 * Finds the layers nobody tagged: the icons, circles and coloured boxes inside a part the app already has.
 * Where a layer belongs follows from the design's own layout; what is drawn there comes from the boxes Compose laid out.
 */
import { PHONE_CHROME, type OwnDelta, type RawBox, type RawDump, type RawNode, type Screen, type ScreenNode } from './raw-to-measured.ts';

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Laid = ScreenNode & {
  layout?: { display?: string; flexDirection?: string; gap?: unknown; padding?: unknown; justifyContent?: string; alignItems?: string };
  strokes?: unknown;
  effects?: unknown[];
};

const num = (v: unknown): number => (typeof v === 'number' ? v : 0);

/** Where every visible layer is inside the frame. Figma gives most layers only a size: the rest follows from the rows and columns. */
export function designPlaces(screen: Screen): Map<string, Rect> {
  const out = new Map<string, Rect>();
  for (const frame of screen.nodes as Laid[]) {
    const page = { x: frame.box?.x ?? 0, y: frame.box?.y ?? 0 };
    const place = (n: Laid, x: number, y: number): void => {
      const here: Rect = { x, y, width: n.box?.w ?? 0, height: n.box?.h ?? 0 };
      out.set(n.id, here);
      const kids = ((n.children ?? []) as Laid[]).filter((k) => !k.hidden && k.box);
      const flow = kids.filter((k) => !k.absolute);
      const row = n.layout?.flexDirection !== 'column';
      const pad = Array.isArray(n.layout?.padding) ? n.layout.padding.map(num) : [0, 0, 0, 0];
      const [top = 0, right = 0, bottom = 0, left = 0] = pad;
      const inner = { x: x + left, y: y + top, w: here.width - left - right, h: here.height - top - bottom };
      const length = (k: Laid) => (row ? k.box!.w : k.box!.h);
      let gap = num(n.layout?.gap);
      const free = (row ? inner.w : inner.h) - flow.reduce((s, k) => s + length(k), 0) - gap * Math.max(0, flow.length - 1);
      const justify = n.layout?.justifyContent;
      if (justify === 'space-between' && flow.length > 1) gap += free / (flow.length - 1);
      let at = (row ? inner.x : inner.y) + (justify === 'center' ? free / 2 : justify === 'flex-end' ? free : 0);
      const align = n.layout?.alignItems;
      const across = (space: number) => (align === 'center' ? space / 2 : align === 'flex-end' ? space : 0);
      for (const k of kids) {
        if (k.box!.x !== undefined && k.box!.y !== undefined) place(k, k.box!.x - page.x, k.box!.y - page.y);
        else if (n.layout?.display === 'flex' && !k.absolute)
          place(k, row ? at : inner.x + across(inner.w - k.box!.w), row ? inner.y + across(inner.h - k.box!.h) : at);
        if (!k.absolute) at += length(k) + gap;
      }
    };
    place(frame, 0, 0);
  }
  return out;
}

/** What a layer without words can be off and still be the same one: further away is another place. */
const NEAR = 12;
const EDGE = 2;
/** How many of the closest words tell where a layer is. */
const LABELS = 4;

const inside = (p: Rect, b: Rect) => {
  const x = p.x + p.width / 2;
  const y = p.y + p.height / 2;
  return x >= b.x - EDGE && x <= b.x + b.width + EDGE && y >= b.y - EDGE && y <= b.y + b.height + EDGE;
};
const middle = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const isPainted = (n: Laid) => !!(n.fills?.length || n.strokes || n.effects?.length);

/** Layers someone sees: words, pictures, and boxes with a colour, a line or a shadow. A plain row or column is not one. */
export function visibleLayers(screen: Screen): Laid[] {
  const out: Laid[] = [];
  const walk = (n: Laid): void => {
    if (n.hidden || PHONE_CHROME.test(n.name ?? '')) return;
    if (n.type === 'TEXT' || n.asset || isPainted(n) || !n.children?.length) out.push(n);
    // An icon is one drawing.
    if (!n.asset) for (const k of (n.children ?? []) as Laid[]) walk(k);
  };
  screen.nodes.forEach((n) => walk(n as Laid));
  return out;
}

/** Adds the untagged layers that are drawn. A dump of an older harness has no boxes and comes back as it was. */
export function matchPlaces(screen: Screen, raw: RawDump): RawDump {
  if (!raw.boxes) return raw;
  const places = designPlaces(screen);
  const found = new Map<string, RawNode>(raw.nodes.map((n) => [n.nodeId, n]));
  const wordsOf = new Map<string, string[]>();
  const above = new Map<string, string[]>();
  const index = (n: ScreenNode, up: string[]): string[] => {
    above.set(n.id, up);
    const own = n.type === 'TEXT' || n.text !== undefined ? [n.id] : [];
    const all = [...own, ...(n.children ?? []).flatMap((k) => index(k, [...up, n.id]))];
    wordsOf.set(n.id, all);
    return all;
  };
  screen.nodes.forEach((n) => index(n, []));
  // Every text on the screen, also one that is in no layer: a box that holds a stranger's words is another box.
  const texts: Array<{ id: string; at: Rect }> = [
    ...raw.nodes.filter((n) => n.textStyle).map((n) => ({ id: n.nodeId, at: n })),
    ...(raw.texts ?? []).filter((t) => !raw.nodes.some((n) => n.matchedBy === 'text' && n.x === t.x && n.y === t.y)).map((t) => ({ id: '', at: t })),
  ];

  /**
   * Where a layer can be. When something above it is too tall, everything below moves with it, so its place is told from
   * layers that were found: the part it is in, and the words around it. An icon is next to its label wherever the label went.
   */
  const targets = (want: Rect, holder: string | undefined): Array<{ x: number; y: number }> => {
    const c = middle(want);
    const corner = holder ? { was: places.get(holder)!, is: found.get(holder)! } : { was: { x: 0, y: 0 }, is: { x: 0, y: 0 } };
    const labels = [...found]
      .filter(([id, got]) => got.textStyle && places.has(id))
      .map(([id, got]) => ({ was: middle(places.get(id)!), is: middle(got) }))
      .sort((p, q) => Math.hypot(p.was.x - c.x, p.was.y - c.y) - Math.hypot(q.was.x - c.x, q.was.y - c.y))
      .slice(0, LABELS);
    return [corner, ...labels].map(({ was, is }) => ({ x: c.x + is.x - was.x, y: c.y + is.y - was.y }));
  };

  for (const layer of visibleLayers(screen)) {
    const want = places.get(layer.id);
    if (!want || layer.type === 'TEXT' || found.has(layer.id)) continue;
    const words = new Set(wordsOf.get(layer.id));
    const holder = [...above.get(layer.id)!].reverse().find((id) => found.has(id) && places.has(id));
    const at = targets(want, holder);
    const mine = texts.filter((t) => words.has(t.id));
    if (words.size > 0 && mine.length === 0) continue;
    let best: { box: RawBox; score: number } | null = null;
    for (const box of raw.boxes) {
      // What is cut off is outside the part it is in, but still has its words.
      if (mine.length === 0 && holder && !inside(box, found.get(holder)!)) continue;
      if (!mine.every((t) => inside(t.at, box))) continue;
      if (texts.some((t) => !words.has(t.id) && inside(t.at, box))) continue;
      const size = Math.abs(box.width - want.width) + Math.abs(box.height - want.height);
      const c = middle(box);
      const off = Math.min(...at.map((t) => Math.max(Math.abs(c.x - t.x), Math.abs(c.y - t.y))));
      // A box with the layer's own words is the layer wherever it is; without words only its place tells.
      if (mine.length === 0 && (off > NEAR || size > Math.max(16, want.width + want.height))) continue;
      const score = size + (mine.length === 0 ? off : 0);
      if (!best || score < best.score) best = { box, score };
    }
    if (best) {
      found.set(layer.id, { ...best.box, nodeId: layer.id, matchedBy: 'place' });
    }
  }
  return { ...raw, nodes: [...found.values()] };
}

/** Icons and pictures that are not where the design has them: forgotten, or on the other side. */
export function placeDeltas(screen: Screen, matched: RawDump): OwnDelta[] {
  if (!matched.boxes) return [];
  const seen = new Set(matched.nodes.map((n) => n.nodeId));
  const places = designPlaces(screen);
  return visibleLayers(screen)
    .filter((n) => n.asset && !seen.has(n.id))
    .map((n) => {
      const p = places.get(n.id);
      return {
        severity: 'high' as const,
        nodeId: n.id,
        name: n.name,
        field: 'place',
        expected: p ? `${Math.round(p.width)} x ${Math.round(p.height)} at ${Math.round(p.x)}, ${Math.round(p.y)}` : 'on the screen',
        actual: 'nothing is drawn there: it is missing or somewhere else',
      };
    });
}
