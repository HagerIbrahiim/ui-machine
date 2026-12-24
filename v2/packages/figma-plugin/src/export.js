/* global figma */
// Figma leaves an export waiting while other windows cover it, unless the export starts from a message. So each
// export of Design Twin's code starts from an answer of our window, and one that still waits is started again.
/* eslint-disable @typescript-eslint/no-unused-vars -- build.mjs joins these files, and the others use them */
const uimWaiting = new Set();

/** node.exportAsync(options), also while Figma is covered. build.mjs puts it in Design Twin's code. */
function uimExport(node, options) {
  return new Promise((resolve, reject) => {
    const one = { wait: 0, next: 0, start: null };
    const end = (then) => (value) => uimWaiting.delete(one) && then(value);
    one.start = () => {
      one.wait = Math.min(one.wait * 2 || 500, 8000);
      one.next = Date.now() + one.wait;
      node.exportAsync(options).then(end(resolve), end(reject));
    };
    uimWaiting.add(one);
    figma.ui.postMessage({ type: 'uim-tick' });
  });
}

/** Our window answers each uim-tick, and sends its own while Figma is covered. */
function uimTick() {
  for (const one of [...uimWaiting]) if (Date.now() >= one.next) one.start();
}

/**
 * Design Twin compares assets letter by letter, which takes minutes for big pictures: the plugin's code runs slowly.
 * Here a few letters from all over a picture stand for it, with its length and its end, where a PNG has a checksum.
 */
function uimShort(asset) {
  if (asset.text == null) return asset.base64 == null ? asset : { ...asset, base64: uimSample(asset.base64) };
  const { text } = asset;
  let out = '';
  let from = 0;
  for (let at = text.indexOf(';base64,'); at >= 0; at = text.indexOf(';base64,', from)) {
    const end = text.indexOf('"', at);
    if (end < 0) break;
    out += text.slice(from, at) + uimSample(text.slice(at, end));
    from = end;
  }
  return { ...asset, text: out + text.slice(from) };
}

function uimSample(picture) {
  const step = Math.ceil(picture.length / 500);
  if (step < 8) return picture;
  let out = `${picture.length}:`;
  for (let i = 0; i < picture.length; i += step) out += picture.slice(i, i + 4);
  return out + picture.slice(-64);
}
