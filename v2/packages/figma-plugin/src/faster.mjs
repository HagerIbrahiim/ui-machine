/**
 * Changes in Design Twin's export code that keep Figma from standing still for minutes. Used by our plugin
 * (build.mjs) and by the Figma box (images/figma/plugin.mjs). `uimShort` is in export.js, which goes before it.
 */
export function faster(code) {
  const out = code
    // Both are very slow on big pictures.
    .replace('function toBase64(bytes) {', '$& return figma.base64Encode(bytes);')
    .replace('function contentHash(a) {', '$& a = uimShort(a);')
    // Links that designers attach to a frame: nothing here uses them, and Figma never answers while it is covered.
    .replace('async function devResources(node) {', '$& return undefined;');
  const expected = [/figma\.base64Encode/, /uimShort\(/, /devResources\(node\) \{ return undefined;/];
  if (!expected.every((e) => e.test(out))) throw new Error("Design Twin's exports have changed");
  return out;
}
