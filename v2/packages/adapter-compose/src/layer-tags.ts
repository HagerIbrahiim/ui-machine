/**
 * Which tag in the app's code is which layer in Figma. The app gets tags a person can read ("home_card_balance");
 * the Figma ids stay in a scratch file, because they mean nothing in the app and are others in every state.
 */
import type { RawDump, Screen, ScreenNode } from './raw-to-measured.ts';

/** Written empty by `prepare`, filled in by Claude, never committed. */
export const LAYERS_FILE = 'layers.json';

/** State key ("s1") → tag → Figma id. */
export type LayerTags = Record<string, Record<string, string>>;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** The file's content, or what is wrong with it. */
export function parseLayerTags(text: string): { tags: LayerTags } | { problem: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { problem: `it is not valid JSON (${(e as Error).message})` };
  }
  const good = isObject(data) && Object.values(data).every((s) => isObject(s) && Object.values(s).every((id) => typeof id === 'string'));
  return good ? { tags: data as LayerTags } : { problem: 'it must look like {"s1": {"<tag>": "<figma id>"}}' };
}

export function designIds(screen: Screen): Set<string> {
  const ids = new Set<string>();
  const walk = (n: ScreenNode): void => {
    ids.add(n.id);
    n.children?.forEach(walk);
  };
  screen.nodes.forEach(walk);
  return ids;
}

/** The dump with Figma ids instead of the app's tags. A tag nobody listed stays: it can be one of the app's own. */
export function withFigmaIds(raw: RawDump, tags: Record<string, string> = {}): RawDump {
  return { ...raw, nodes: raw.nodes.map((n) => ({ ...n, nodeId: Object.hasOwn(tags, n.nodeId) ? tags[n.nodeId]! : n.nodeId })) };
}

/** Lines of the file that measure nothing: a tag that was not drawn, or an id the frame does not have. */
export function uselessTags(screen: Screen, raw: RawDump, tags: Record<string, string> = {}): string[] {
  const drawn = new Set(raw.nodes.map((n) => n.nodeId));
  const ids = designIds(screen);
  return Object.entries(tags).flatMap(([tag, id]) =>
    !ids.has(id) ? [`"${tag}": Figma has no layer ${id} in this state`] : !drawn.has(tag) ? [`"${tag}" (${id}): nothing with this tag is drawn`] : [],
  );
}
