/**
 * Texts inside a component the app already has carry no Figma id: writing one there would put this screen's ids in
 * code every screen shares. They are found by their words instead, so a reused component is measured like a new one.
 */
import { PHONE_CHROME, type OwnDelta, type RawDump, type RawNode, type Screen, type ScreenNode } from './raw-to-measured.ts';

/** Differences up to this many dp are rounding, or the letters sitting a little differently in their line. */
const HEIGHT_TOLERANCE = 2;
const PLACE_TOLERANCE = 6;
/** From here everybody sees it: the rows above are too tall, and what is at the bottom gets cut. */
const PLACE_FAULT = 8;

const r2 = (v: number) => Math.round(v * 100) / 100;

/** The same words, whatever the spaces, the invisible marks for the writing direction and how thousands are separated. */
const words = (s: string) =>
  s
    .normalize('NFC')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/(?<=\p{Nd})[,\u060c\u066c](?=\p{Nd}{3}(?!\p{Nd}))/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

function group<T>(xs: readonly T[], key: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of xs) out.set(key(x), [...(out.get(key(x)) ?? []), x]);
  return out;
}

/** The visible text layers of the design that the app has to draw. */
function designTexts(screen: Screen): Array<{ layer: ScreenNode; ground: ScreenNode }> {
  const out: Array<{ layer: ScreenNode; ground: ScreenNode }> = [];
  const walk = (n: ScreenNode, ground: ScreenNode): void => {
    if (n.hidden || PHONE_CHROME.test(n.name ?? '')) return;
    if (n.type === 'TEXT' && n.text && words(n.text)) out.push({ layer: n, ground });
    n.children?.forEach((c) => walk(c, ground));
  };
  for (const n of screen.nodes) walk(n, n);
  return out;
}

/** Gives every text without a Figma id the id of the layer with the same words. Never a guess: when the design and the
 * app have the same words a different number of times, none of them is matched. */
export function matchTexts(screen: Screen, raw: RawDump): RawDump {
  const tagged = new Set(raw.nodes.map((n) => n.nodeId));
  const layers = designTexts(screen).map((t) => t.layer);
  const ids = new Set(layers.map((l) => l.id));
  const wanted = group(layers.filter((l) => !tagged.has(l.id)), (l) => words(l.text!));
  // A text can carry a tag of the app's own tests: that is not a Figma id either.
  const free = [...(raw.texts ?? []), ...raw.nodes.filter((n) => !ids.has(n.nodeId))].filter((n) => n.text);
  const drawn = group(free, (n) => words(n.text!));

  const matched: RawNode[] = [];
  for (const [text, want] of wanted) {
    const got = drawn.get(text) ?? [];
    if (got.length !== want.length) continue;
    // Both from top to bottom, then from left to right.
    const byPlace = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.abs(a.y - b.y) > PLACE_TOLERANCE ? a.y - b.y : a.x - b.x;
    if (want.length > 1 && want.some((l) => !l.renderBox)) continue;
    const layersInOrder = want.length > 1 ? [...want].sort((a, b) => byPlace(a.renderBox!, b.renderBox!)) : want;
    [...got].sort(byPlace).forEach((n, i) => {
      const layer = layersInOrder[i]!;
      // The words are the same, so an invisible mark must not be reported as another text.
      matched.push({ ...n, nodeId: layer.id, text: layer.text, matchedBy: 'text' });
    });
  }
  return { ...raw, nodes: [...raw.nodes, ...matched] };
}

/** What the compare tool does not say: heights and places of texts found by their words, and texts nobody can see.
 * A text past the edge of the frame is in its own report (`placement`). */
export function textDeltas(screen: Screen, matched: RawDump): OwnDelta[] {
  // An older harness wrote only tagged layers: a text that is not there says nothing.
  if (!matched.texts) return [];
  const byId = new Map(matched.nodes.map((n) => [n.nodeId, n]));
  const onScreen = [...matched.nodes, ...matched.texts].flatMap((n) => (n.text ? [words(n.text)] : []));
  const out: OwnDelta[] = [];
  for (const { layer, ground } of designTexts(screen)) {
    const add = (severity: OwnDelta['severity'], field: string, expected: unknown, actual: unknown) =>
      out.push({ severity, nodeId: layer.id, name: layer.name, field, expected, actual });
    const got = byId.get(layer.id);
    if (!got) {
      if (!onScreen.includes(words(layer.text!))) add('high', 'text', layer.text, 'these words are not on the screen');
      continue;
    }
    if (got.visible === false) {
      add('high', 'outside', 'visible', 'cut off completely: what is before it takes all the space');
      continue;
    }
    if (got.matchedBy !== 'text') continue;

    const oneLine = (got.textStyle?.lineCount ?? 1) === 1;
    if (oneLine && layer.box && typeof layer.font?.lineHeight?.value === 'number' && got.height > layer.box.h + HEIGHT_TOLERANCE)
      add('high', 'height', layer.box.h, r2(got.height));
    if (layer.renderBox && ground.box?.y !== undefined) {
      const want = layer.renderBox.y + layer.renderBox.h / 2 - ground.box.y;
      const middle = got.y + got.height / 2;
      const off = Math.abs(middle - want);
      if (off > PLACE_TOLERANCE) add(off > PLACE_FAULT ? 'high' : 'medium', 'y (middle)', r2(want), r2(middle));
    }
  }
  return out;
}
