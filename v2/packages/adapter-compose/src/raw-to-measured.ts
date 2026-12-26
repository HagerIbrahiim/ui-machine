import { createHash } from 'node:crypto';

/**
 * Turns the harness dump (<key>.raw.json) into Design Twin's measured.json, the format every adapter
 * returns. A value the harness cannot read stays null with a reason. It is never guessed.
 */

export interface RawNode {
  /** The Figma id in the layer's testTag. Empty for a text without a tag. */
  nodeId: string;
  /** Set when the layer was found by its words or its place, not by its tag. */
  matchedBy?: 'text' | 'place';
  x: number;
  y: number;
  width: number;
  height: number;
  /** One image with nothing laid out inside it. Missing in older dumps. */
  picture?: boolean;
  /** False when a parent or the edge of the screen cuts all of it off. */
  visible?: boolean;
  bgSample?: string;
  text?: string;
  textStyle?: {
    /** Null when the code gives it in em. */
    fontSize: number | null;
    lineHeight: number | null;
    fontWeight: number;
    letterSpacing: number;
    color: string | null;
    /** Android's own font, because the code named none. Missing in older dumps. */
    systemFont?: boolean;
    lineCount?: number;
  };
  textBox?: { x: number; w: number };
  /** Full height of the laid-out text, before any parent cuts it. */
  textHeight?: number;
  /** Letters are really cut off. Missing in older dumps. */
  cut?: boolean;
}

export interface RawBox {
  x: number;
  y: number;
  width: number;
  height: number;
  bgSample?: string;
}

export interface RawDump {
  frame: { w: number; h: number };
  density: number;
  layoutDirection?: string;
  locale?: string;
  nodes: RawNode[];
  /** Texts without a tag. Missing in older dumps. */
  texts?: RawNode[];
  /** Every box Compose laid out, also those without a tag, parents before children. Missing in older dumps. */
  boxes?: RawBox[];
}

interface ExpectedNode {
  nodeId: string;
  type?: string;
  backgroundColor?: unknown;
  fills?: unknown;
  background?: unknown;
}

export interface Expected {
  nodes: ExpectedNode[];
  instances?: Array<{ nodeId: string; setName?: string; name?: string }>;
}

export interface ScreenNode {
  id: string;
  name?: string;
  type?: string;
  text?: string;
  hidden?: boolean;
  absolute?: boolean;
  asset?: unknown;
  /** `x` and `y` (on the Figma page) only on the frame itself. */
  box?: { w: number; h: number; x?: number; y?: number };
  /** Where the letters are on the Figma page. */
  renderBox?: { x: number; y: number; w: number; h: number };
  layout?: { display?: string };
  font?: { family?: string; lineHeight?: { value?: number } };
  fills?: Array<{ type?: string }>;
  children?: ScreenNode[];
}

export interface Screen {
  nodes: ScreenNode[];
}

/** Layers drawn by the phone (status bar, home indicator), not by the app. */
export const PHONE_CHROME = /status ?bar|home indicator/i;

const r2 = (v: number) => Math.round(v * 100) / 100;

function hexRgb(h: string): [number, number, number] {
  const s = h.replace('#', '').slice(-6);
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

function rgb(h: string): string {
  const [r, g, b] = hexRgb(h);
  return `rgb(${r},${g},${b})`;
}

/** ARGB "#aarrggbb" from the harness → rgb(); Figma "#rrggbbaa" for expected colours. */
function argbToRgb(h: string): string {
  const s = h.replace('#', '');
  return rgb(s.length === 8 ? s.slice(2) : s);
}

/** Design Twin's measured.json. */
interface Measured extends Record<string, unknown> {
  measuredAt: string;
  viewport: string;
  nodes: Array<{ nodeId: string; matchedBy: string; styles: Record<string, unknown>; unmeasured: Record<string, string> }>;
  notMeasured: Array<{ nodeId: string; why: string }>;
}

export function rawToMeasured(opts: {
  expected: Expected;
  expectedBytes: Buffer;
  screen: Screen;
  raw: RawDump;
  now?: Date;
}): Measured {
  const { expected, screen, raw } = opts;
  const byTag = new Map(raw.nodes.map((n) => [n.nodeId, n]));
  const chrome = new Set<string>();
  const parents = new Map<string, string[]>();
  const byId = new Map<string, ScreenNode>();
  const flexKids = new Map<string, string[]>();

  const scan = (n: ScreenNode, inChrome: boolean, up: string[]) => {
    parents.set(n.id, up);
    byId.set(n.id, n);
    const isChrome = inChrome || PHONE_CHROME.test(n.name ?? '');
    if (isChrome) chrome.add(n.id);
    const kids = n.children ?? [];
    if (n.layout?.display === 'flex' && kids.length > 1) {
      flexKids.set(
        n.id,
        kids.filter((k) => !k.hidden && !k.absolute).map((k) => k.id),
      );
    }
    for (const k of kids) scan(k, isChrome, [...up, n.id]);
  };
  for (const n of screen.nodes) scan(n, false, []);

  /** A see-through fill on a gradient or a picture: what is behind it has no single colour, so nothing can be compared. */
  const onUnevenGround = (e: ExpectedNode): boolean => {
    const want = e.backgroundColor;
    if (typeof want !== 'string' || !/^#[0-9a-f]{8}$/i.test(want) || want.slice(-2).toLowerCase() === 'ff') return false;
    const painted = [...(parents.get(e.nodeId) ?? [])].reverse().find((p) => byId.get(p)?.fills?.length);
    return !!painted && byId.get(painted)!.fills!.some((f) => f.type !== 'solid');
  };

  /** The colour on screen. A see-through fill mixes with what is behind it: if the mix fits the design's
   * colour + alpha, report that colour; otherwise report what is on screen. */
  const background = (e: ExpectedNode, rn: RawNode): string => {
    const want = e.backgroundColor;
    if (typeof want === 'string' && /^#[0-9a-f]{8}$/i.test(want) && want.slice(-2).toLowerCase() !== 'ff') {
      const a = parseInt(want.slice(-2), 16) / 255;
      const behindId = [...(parents.get(e.nodeId) ?? [])].reverse().find((p) => byTag.get(p)?.bgSample);
      const behind = hexRgb(behindId ? byTag.get(behindId)!.bgSample! : '#ffffff');
      const front = hexRgb(want.slice(0, 7));
      const got = hexRgb(rn.bgSample!);
      const mix = front.map((f, i) => f * a + behind[i]! * (1 - a));
      if (Math.max(...mix.map((m, i) => Math.abs(m - got[i]!))) <= 2) {
        return `rgba(${front[0]},${front[1]},${front[2]},${a.toFixed(3)})`;
      }
    }
    return rgb(rn.bgSample!);
  };

  const nodes: Measured['nodes'] = [];
  const notMeasured: Measured['notMeasured'] = [];

  for (const e of expected.nodes) {
    const rn = byTag.get(e.nodeId);
    if (!rn) {
      notMeasured.push({
        nodeId: e.nodeId,
        why: chrome.has(e.nodeId)
          ? 'drawn by the phone, not by the app'
          : 'not found: no tag, and nothing drawn at its place',
      });
      continue;
    }
    const s: Record<string, unknown> = Object.fromEntries(
      [
        'fontFamily',
        'fontSize',
        'fontWeight',
        'lineHeight',
        'letterSpacing',
        'color',
        'backgroundColor',
        'fill',
        'borderColor',
        'borderWidth',
        'borderRadius',
        'gap',
        'width',
        'height',
        'x',
        'y',
        'opacity',
        'borderWidths',
        'padding',
        'gapVisual',
        'text',
        'tag',
        'textBox',
        'display',
        'assetIdentity',
      ].map((k) => [k, null]),
    );
    const u: Record<string, string> = {
      fontFamily: 'the font name is not readable; fontDeltas checks that it is the app\'s font',
      fill: 'icon paint not in the raw dump',
      borderColor: 'raw dump has no stroke colour',
      borderWidth: 'raw dump has no stroke width',
      borderRadius: 'raw dump has no corner radius',
      gap: 'raw dump has no gap (see gapVisual where derived)',
      opacity: 'raw dump cannot read layer opacity',
      borderWidths: 'raw dump has no stroke sides',
      padding: 'raw dump has no padding; child-vs-parent insets ambiguous',
      tag: 'not applicable on Compose',
      display: 'not applicable on Compose',
      assetIdentity: 'not in the raw dump',
    };
    Object.assign(s, { width: r2(rn.width), height: r2(rn.height), x: r2(rn.x), y: r2(rn.y) });
    if (e.type !== 'TEXT' && rn.bgSample && ('backgroundColor' in e || 'fills' in e || 'background' in e)) {
      if (onUnevenGround(e)) u.backgroundColor = 'see-through, on a gradient or picture: check it in the picture';
      else s.backgroundColor = background(e, rn);
    }
    const ts = rn.textStyle;
    if (ts) {
      Object.assign(s, {
        fontSize: ts.fontSize,
        fontWeight: ts.fontWeight,
        lineHeight: ts.lineHeight,
        letterSpacing: ts.letterSpacing,
        color: ts.color ? argbToRgb(ts.color) : null,
        text: rn.text ?? null,
      });
      if (ts.fontSize === null) u.fontSize = 'the code gives the size in em, relative to a size the dump does not have';
      if (rn.textBox) s.textBox = { x: r2(rn.textBox.x), w: r2(rn.textBox.w) };
    } else {
      for (const k of ['fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'color'])
        u[k] = 'not a text node';
      u.text = 'node has no text';
      u.textBox = 'not a text node';
    }
    u.gapVisual ??= 'not derived (fewer than two laid-out children or ambiguous)';
    nodes.push({
      nodeId: e.nodeId,
      matchedBy: rn.matchedBy ?? 'tag',
      styles: s,
      unmeasured: Object.fromEntries(Object.entries(u).filter(([k]) => s[k] === null)),
    });
  }

  // The visible gap between laid-out children, along the direction they are stacked.
  for (const n of nodes) {
    const kids = (flexKids.get(n.nodeId) ?? []).map((k) => byTag.get(k)).filter((k): k is RawNode => !!k);
    if (kids.length < 2) continue;
    const spanY = Math.max(...kids.map((k) => k.y)) - Math.min(...kids.map((k) => k.y));
    const spanX = Math.max(...kids.map((k) => k.x)) - Math.min(...kids.map((k) => k.x));
    const vertical = spanY > spanX;
    const sorted = [...kids].sort((a, b) => (vertical ? a.y - b.y : a.x - b.x));
    const gaps = sorted.slice(1).map((b, i) => {
      const a = sorted[i]!;
      return vertical ? b.y - (a.y + a.height) : b.x - (a.x + a.width);
    });
    n.styles.gapVisual = r2(Math.min(...gaps));
    delete n.unmeasured.gapVisual;
  }

  const components = (expected.instances ?? []).map((i) => ({
    nodeId: i.nodeId,
    setName: i.setName ?? i.name,
    present: byTag.has(i.nodeId) || raw.nodes.some((t) => t.nodeId.startsWith(`I${i.nodeId}`)),
  }));

  return {
    measuredAt: (opts.now ?? new Date()).toISOString().replace(/\.\d+Z$/, 'Z'),
    mode: 'rendered',
    renderer: 'robolectric-native-graphics',
    viewport:
      `${raw.frame.w}x${raw.frame.h}dp @${raw.density} ${(raw.layoutDirection ?? 'ltr').toUpperCase()} ${raw.locale ?? ''}`.trim(),
    expectationSha256: createHash('sha256').update(opts.expectedBytes).digest('hex'),
    artifacts: [],
    nodes,
    notMeasured,
    components,
    interactions: [],
    notes: ['measured by UI Machine from its own render'],
  };
}

/** Layers the phone draws itself (clock, battery, home bar) that the screen built anyway. */
export function builtPhoneChrome(screen: Screen, raw: RawDump): string[] {
  const tags = new Set(raw.nodes.map((n) => n.nodeId));
  const found: string[] = [];
  const walk = (n: ScreenNode): void => {
    if (!PHONE_CHROME.test(n.name ?? '')) return (n.children ?? []).forEach(walk);
    const built = (m: ScreenNode): boolean => tags.has(m.id) || (m.children ?? []).some(built);
    if (built(n)) found.push(n.name!);
  };
  screen.nodes.forEach(walk);
  return found;
}

/** A difference the adapter finds itself, next to those of the comparison tool. */
export interface OwnDelta {
  severity: 'high' | 'medium';
  nodeId: string;
  name?: string;
  field: string;
  expected: unknown;
  actual: unknown;
}

/** A wide icon in a square box is drawn at its own shape: only its longest side tells its size. */
const fits = (got: RawNode, want: { w: number; h: number }, room: number): boolean =>
  got.matchedBy === 'place' && Math.abs(Math.max(got.width, got.height) - Math.max(want.w, want.h)) <= room;

/** The comparison tool does not compare icon sizes, so the adapter does. */
export function iconSizeDeltas(
  screen: Screen,
  raw: RawDump,
): OwnDelta[] {
  const byTag = new Map(raw.nodes.map((n) => [n.nodeId, n]));
  const out: OwnDelta[] = [];
  const walk = (n: ScreenNode) => {
    if (n.hidden || PHONE_CHROME.test(n.name ?? '')) return;
    if (n.asset && n.box) {
      const got = byTag.get(n.id);
      const want = `${n.box.w} x ${n.box.h}`;
      // An icon inside an app part often sits in a box of its own size, with empty room around the drawing.
      const room = got?.matchedBy === 'place' ? 4 : 1;
      if (!got) {
        // With every drawn box known, `placeDeltas` says whether it is there.
        if (!raw.boxes) out.push({
          severity: 'medium',
          nodeId: n.id,
          name: n.name,
          field: 'iconSize',
          expected: want,
          actual: 'not measured: compare it with the design in the picture',
        });
      } else if (Math.max(Math.abs(got.width - n.box.w), Math.abs(got.height - n.box.h)) > room && !fits(got, n.box, room)) {
        out.push({
          severity: 'high',
          nodeId: n.id,
          name: n.name,
          field: 'iconSize',
          expected: want,
          actual: `${r2(got.width)} x ${r2(got.height)}`,
        });
      }
    }
    n.children?.forEach(walk);
  };
  screen.nodes.forEach(walk);
  return out;
}

/**
 * Text whose own height is bigger than its visible box: the box was forced to a height the font does not
 * fit in, so letters can be cut. The box then measures right while the screen looks wrong.
 */
export function textFitDeltas(raw: RawDump): OwnDelta[] {
  return raw.nodes
    .filter((n) => n.visible !== false && n.cut !== false && n.textHeight !== undefined && n.textHeight > n.height + 1)
    .map((n) => ({
      severity: 'high' as const,
      nodeId: n.nodeId,
      name: n.text,
      field: 'textCut',
      expected: 'letters fit inside the box',
      actual: `text ${r2(n.textHeight!)} tall in a ${r2(n.height)} box`,
    }));
}

/** Fonts Android has by itself: a design that uses them is right to be drawn with the system font. */
const ANDROID_FONT = /^(roboto|noto)\b/i;

/**
 * Text drawn with Android's own font although the design uses another one: the code named no font.
 * Size and weight then measure right while the letters look different. Only for apps that have their own fonts.
 */
export function fontDeltas(screen: Screen, raw: RawDump, appHasFonts: boolean): OwnDelta[] {
  if (!appHasFonts && !raw.nodes.some((n) => n.textStyle?.systemFont === false)) return [];
  const byTag = new Map(raw.nodes.map((n) => [n.nodeId, n]));
  const out: OwnDelta[] = [];
  const walk = (n: ScreenNode) => {
    if (n.hidden || PHONE_CHROME.test(n.name ?? '')) return;
    const family = n.font?.family;
    if (family && !ANDROID_FONT.test(family) && byTag.get(n.id)?.textStyle?.systemFont) {
      out.push({
        severity: 'high',
        nodeId: n.id,
        name: n.name,
        field: 'fontFamily',
        expected: `${family} (the app's own font)`,
        actual: "Android's font: the text style has no fontFamily, start from a style of the app's theme",
      });
    }
    n.children?.forEach(walk);
  };
  screen.nodes.forEach(walk);
  return out;
}
