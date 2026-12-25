import { readFile } from 'node:fs/promises';
import { StopError, type ClaudeAuth, type ProjectSecrets, type SecretsBox } from '@uim/core';

/** `NAME=value` lines; `#` comments and blank lines ignored. */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) throw new Error('every line of the secrets file must be NAME=value');
    const name = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`"${name}" is not a valid variable name`);
    out[name] = line.slice(eq + 1).trim();
  }
  return out;
}

/** For the direct `run` only: project secrets from a file on disk. Queued jobs use the encrypted secrets box. */
export class FileSecretsBox implements SecretsBox {
  constructor(private readonly file: string | null) {}

  /** Every value from a file counts as a secret: the file has no way to say otherwise. */
  async forProject(): Promise<ProjectSecrets> {
    const env = this.file ? parseEnvFile(await readFile(this.file, 'utf8')) : {};
    return { env, masked: Object.keys(env) };
  }
}

/** The machine's own Claude token: only for jobs from the command line, and optional. */
export class FileClaudeAuth implements ClaudeAuth {
  constructor(private readonly tokenFile: string) {}

  async env(): Promise<Record<string, string>> {
    const token = (await readFile(this.tokenFile, 'utf8')).trim();
    if (!token)
      throw new StopError(
        'this machine has no Claude token of its own. Command line jobs need one (README.md).',
      );
    if (process.env.CLAUDE_AUTH === 'api-key') return { ANTHROPIC_API_KEY: token };
    return { CLAUDE_CODE_OAUTH_TOKEN: token };
  }
}
