import type { StateMeasure } from './types.ts';

/** Below this share of measured layers "no differences" says nothing: nobody looked. */
export const MIN_MEASURED = 0.7;

/**
 * Why a screen is not finished. The machine decides this, not the one who built it: what is left here goes back to
 * be fixed. Small differences (medium and low) are only listed: a font is a little wider, a photo loads later.
 */
export function faultsOf(states: readonly StateMeasure[], review: readonly string[] = []): string[] {
  const out: string[] = [];
  for (const s of states) {
    for (const d of s.deltas)
      if (d.severity === 'high')
        out.push(`${s.state}: ${d.name ?? d.nodeId} (${d.nodeId}), ${d.field}: Figma ${JSON.stringify(d.expected)}, app ${JSON.stringify(d.actual)}`);
    const blind = s.notMeasured?.length ?? 0;
    if (s.layers && 1 - blind / s.layers < MIN_MEASURED)
      out.push(
        `${s.state}: only ${s.layers - blind} of ${s.layers} layers could be measured. Tag these. A drawing the app shows as one image needs one tag, on the image, for its whole group in Figma: ${s.notMeasured!.slice(0, 12).join(', ')}`,
      );
  }
  return [...out, ...review];
}
