const MASK = '••••';
/** Shorter values are too likely to appear by chance and would hide normal text. */
const MIN_SECRET_LENGTH = 4;
/** Any Claude login or key. Claude Code renews logins by itself, so their values are not known in advance. */
const CLAUDE_LOGIN = /sk-ant-[A-Za-z0-9_-]{6,}/g;

/**
 * Replaces every secret value in a text, also in the forms a log can show it:
 * base64, URL-encoded, and JSON-escaped. Claude logins are always hidden.
 */
export class Masker {
  private readonly needles: string[];

  constructor(secrets: Iterable<string>) {
    const forms = new Set<string>();
    for (const value of secrets) {
      if (value.length < MIN_SECRET_LENGTH) continue;
      forms.add(value);
      forms.add(Buffer.from(value).toString('base64'));
      forms.add(encodeURIComponent(value));
      forms.add(JSON.stringify(value).slice(1, -1));
    }
    // Longest first, so a value that contains another one is masked whole.
    this.needles = [...forms]
      .filter((f) => f.length >= MIN_SECRET_LENGTH)
      .sort((a, b) => b.length - a.length);
  }

  mask(text: string): string {
    let out = text;
    for (const needle of this.needles) out = out.split(needle).join(MASK);
    return out.replace(CLAUDE_LOGIN, MASK);
  }
}
