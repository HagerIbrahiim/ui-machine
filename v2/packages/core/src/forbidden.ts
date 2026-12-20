import picomatch from 'picomatch';

/** Returns the changed paths that match any forbidden pattern. */
export function forbiddenChanges(changed: string[], patterns: readonly string[]): string[] {
  if (patterns.length === 0) return [];
  const isForbidden = picomatch([...patterns], { dot: true });
  return changed.filter((path) => isForbidden(path));
}
