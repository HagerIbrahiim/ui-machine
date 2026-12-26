import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { samePicture } from '../src/pictures.ts';

/** A white picture of 100 x 100 with grey squares on it. */
const picture = (...squares: Array<{ at: number; size: number; grey: number }>) =>
  sharp({ create: { width: 100, height: 100, channels: 3, background: '#ffffff' } })
    .composite(
      squares.map(({ at, size, grey }) => ({
        input: { create: { width: size, height: size, channels: 3 as const, background: { r: grey, g: grey, b: grey } } },
        left: at,
        top: at,
      })),
    )
    .png()
    .toBuffer();

describe('samePicture', () => {
  it('allows a soft edge that is drawn a little differently', async () => {
    expect(await samePicture(await picture({ at: 10, size: 5, grey: 200 }), await picture({ at: 10, size: 5, grey: 230 }))).toBe(true);
  });

  it('sees one dark pixel, a pale colour over a big part, and another size', async () => {
    const white = await picture();
    expect(await samePicture(white, await picture({ at: 10, size: 1, grey: 0 }))).toBe(false);
    expect(await samePicture(white, await picture({ at: 0, size: 60, grey: 248 }))).toBe(false);
    expect(await samePicture(white, await sharp(white).resize(100, 101).png().toBuffer())).toBe(false);
  });
});
