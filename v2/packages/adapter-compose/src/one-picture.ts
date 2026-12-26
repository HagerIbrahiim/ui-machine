/**
 * A drawing can be many layers in Figma and one image in the app: a pattern of a hundred lines, an illustration the
 * designer did not flatten. That is good code. Its layers are then inside the image: it is measured as one, not line by line.
 */
import type { RawDump, Screen, ScreenNode } from './raw-to-measured.ts';

const hasWords = (n: ScreenNode): boolean => !n.hidden && (n.type === 'TEXT' || n.text !== undefined || (n.children ?? []).some(hasWords));

/**
 * The design as the app drew it. Only a tag on a real picture (`picture`, told by the harness) counts: an empty box
 * with a tag, or a row that lacks one of its icons, still answers for every layer in it. So does a group with words,
 * which must never be part of a picture.
 */
export function withPictures(screen: Screen, raw: RawDump): Screen {
  const pictures = new Set(raw.nodes.filter((n) => n.picture).map((n) => n.nodeId));
  const see = (n: ScreenNode): ScreenNode =>
    !n.children?.length ? n : pictures.has(n.id) && !hasWords(n) ? { ...n, asset: n.asset ?? true, children: [] } : { ...n, children: n.children.map(see) };
  return pictures.size > 0 ? { ...screen, nodes: screen.nodes.map(see) } : screen;
}
