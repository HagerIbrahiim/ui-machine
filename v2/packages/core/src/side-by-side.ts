import sharp, { type OverlayOptions } from 'sharp';

const GAP = 24;
const LABEL = 44;
const BACKGROUND = '#c8ccd2';

function label(text: string, color: string, width: number): Buffer {
  const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return Buffer.from(
    `<svg width="${width}" height="${LABEL - 4}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect width="100%" height="100%" fill="${color}"/>` +
      `<text x="10" y="27" font-family="DejaVu Sans, Arial, sans-serif" font-weight="bold" font-size="18" fill="#fff">${safe}</text></svg>`,
  );
}

/** Puts a picture with transparency on white, or a 10% colour would look solid. */
async function flat(path: string, width: number): Promise<{ buf: Buffer; w: number; h: number }> {
  const buf = await sharp(path).flatten({ background: '#ffffff' }).resize({ width }).png().toBuffer();
  const meta = await sharp(buf).metadata();
  return { buf, w: meta.width ?? width, h: meta.height ?? 0 };
}

/** Figma on one side, the app on the other (stacked when the frame is wider than tall). */
export async function sideBySide(designPng: string | null, appPng: string, outPng: string): Promise<void> {
  const appMeta = await sharp(appPng).metadata();
  const width = appMeta.width ?? 360;
  const pics = [
    ...(designPng
      ? [{ ...(await flat(designPng, width)), text: '1. DESIGN in Figma', color: '#5b21b6' }]
      : []),
    { ...(await flat(appPng, width)), text: '2. APP built by the machine', color: '#166534' },
  ];
  const wide = width > Math.max(...pics.map((p) => p.h));
  const W = wide ? width + 2 * GAP : pics.reduce((s, p) => s + p.w + GAP, GAP);
  const H = wide
    ? pics.reduce((s, p) => s + p.h + LABEL + GAP, GAP)
    : Math.max(...pics.map((p) => p.h)) + LABEL + 2 * GAP;
  const layers: OverlayOptions[] = [];
  let x = GAP;
  let y = GAP + LABEL;
  for (const p of pics) {
    layers.push(
      { input: label(p.text, p.color, p.w), left: x, top: y - LABEL },
      { input: p.buf, left: x, top: y },
    );
    if (wide) y += p.h + LABEL + GAP;
    else x += p.w + GAP;
  }
  await sharp({ create: { width: W, height: H, channels: 3, background: BACKGROUND } })
    .composite(layers)
    .png()
    .toFile(outPng);
}
