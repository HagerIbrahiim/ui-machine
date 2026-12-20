import { readFileSync } from 'node:fs';

/**
 * A setting that may be secret: read from `<NAME>_FILE` (a mounted file, the safe way) or from `<NAME>`.
 */
export function secretSetting(name: string): string | undefined {
  const file = process.env[`${name}_FILE`];
  if (file) return readFileSync(file, 'utf8').trim();
  return process.env[name] || undefined;
}

/** `UIM_DATABASE_URL`, with the password from `UIM_DATABASE_PASSWORD(_FILE)` when the URL has none. */
export function databaseUrl(): string {
  const raw = process.env.UIM_DATABASE_URL;
  if (!raw) throw new Error('environment variable UIM_DATABASE_URL is not set');
  const url = new URL(raw);
  const password = secretSetting('UIM_DATABASE_PASSWORD');
  if (password && !url.password) url.password = encodeURIComponent(password);
  return url.toString();
}

export function secretsKeySetting(): string {
  const key = secretSetting('UIM_SECRETS_KEY');
  if (!key)
    throw new Error('set UIM_SECRETS_KEY_FILE (or UIM_SECRETS_KEY): the key that encrypts project values');
  return key;
}
