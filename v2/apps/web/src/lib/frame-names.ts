/** Small helpers for frames sent from Figma. Used in the browser and on the server. */

/** The frame's own link, as Figma makes it. */
export const frameLink = (fileKey: string, nodeId: string) =>
  `https://www.figma.com/design/${fileKey}/design?node-id=${nodeId.replace(':', '-')}`;

/** A Figma name as the form accepts it (letters, digits, spaces), or empty when nothing is left. */
export function plainName(name: string, max: number): string {
  return name
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .replace(/^[^A-Za-z]+/, '')
    .slice(0, max)
    .trim();
}
