/**
 * The code Anthropic's page shows, as people paste it: with spaces or line breaks around or inside it.
 * null when it cannot be one. Only these characters ever reach Claude Code's prompt.
 */
export function readClaudeCode(text: string): string | null {
  const code = text.replace(/\s+/g, '');
  return /^[A-Za-z0-9_-]{10,500}(#[A-Za-z0-9_-]{10,500})?$/.test(code) ? code : null;
}
