/**
 * What the Figma box is doing: `login` waits for a person to sign in, `starting` opens the file and the plugin
 * (1-2 minutes), `off` does not answer.
 */
export type FigmaState = 'ready' | 'login' | 'starting' | 'off';

/** Asks the Figma box. Never throws: a box that is down is a state too. */
export async function figmaState(boxUrl: string, get: typeof fetch = fetch): Promise<FigmaState> {
  try {
    const res = await get(new URL('/status', boxUrl), {
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return 'off';
    const s = (await res.json()) as { ready?: boolean; needsLogin?: boolean };
    return s.ready ? 'ready' : s.needsLogin ? 'login' : 'starting';
  } catch {
    return 'off';
  }
}
