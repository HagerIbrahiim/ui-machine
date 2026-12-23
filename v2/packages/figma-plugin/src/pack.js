/**
 * Figma gives the same picture many times: alone, inside an SVG, and again in every state of a screen. Here each
 * picture is kept once in `pictures`, and `picture: n` or `{{uim-picture:n}}` stands in its place.
 * The worker puts them back: packages/design-twin/src/sent.ts.
 */
export function pack(sent) {
  const pictures = [];
  const seen = new Map();
  const keep = (base64) => {
    if (!seen.has(base64)) seen.set(base64, pictures.push(base64) - 1);
    return seen.get(base64);
  };
  const START = ';base64,';
  const SMALL = 1000; // shorter ones stay where they are

  function packText(text) {
    let out = '';
    let from = 0;
    for (let at = text.indexOf(START); at >= 0; at = text.indexOf(START, from)) {
      const start = at + START.length;
      const end = text.indexOf('"', start);
      if (end < 0) break;
      out += text.slice(from, start);
      out += end - start < SMALL ? text.slice(start, end) : `{{uim-picture:${keep(text.slice(start, end))}}}`;
      from = end;
    }
    return out + text.slice(from);
  }

  function packAsset(asset) {
    const { base64, ...rest } = asset;
    if (typeof base64 === 'string') return { ...rest, picture: keep(base64) };
    return typeof asset.text === 'string' ? { ...asset, text: packText(asset.text) } : asset;
  }

  const frames = sent.frames.map((f) => ({ ...f, assets: (f.assets || []).map(packAsset) }));
  return { ...sent, frames, pictures };
}
