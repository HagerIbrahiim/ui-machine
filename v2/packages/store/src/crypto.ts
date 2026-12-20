import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;

export interface Sealed {
  keyId: string;
  iv: Buffer;
  ciphertext: Buffer;
  tag: Buffer;
}

/**
 * The encryption keys, from one setting such as `k2:<base64>,k1:<base64>`. The first key encrypts; every key
 * can decrypt, so a new key can be added and old values re-encrypted later without downtime.
 * The setting lives apart from the database: a stolen database alone reveals nothing.
 */
export class KeyRing {
  private readonly keys = new Map<string, Buffer>();
  readonly currentId: string;

  constructor(setting: string) {
    const parts = setting
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length === 0) throw new Error('UIM_SECRETS_KEY is empty');
    for (const part of parts) {
      const m = /^([A-Za-z0-9_-]+):(.+)$/.exec(part);
      if (!m) throw new Error('UIM_SECRETS_KEY must look like "k1:<base64 of 32 bytes>"');
      const key = Buffer.from(m[2]!, 'base64');
      if (key.length !== KEY_BYTES)
        throw new Error(`key ${m[1]} must be 32 bytes (base64), got ${key.length}`);
      if (this.keys.has(m[1]!)) throw new Error(`key ${m[1]} is listed twice`);
      this.keys.set(m[1]!, key);
    }
    this.currentId = parts[0]!.split(':')[0]!;
  }

  static generate(id = 'k1'): string {
    return `${id}:${randomBytes(KEY_BYTES).toString('base64')}`;
  }

  /** `context` (e.g. project and name) is bound to the value: a sealed value moved to another row fails. */
  seal(plaintext: string, context: string): Sealed {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.keys.get(this.currentId)!, iv);
    cipher.setAAD(Buffer.from(context));
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return { keyId: this.currentId, iv, ciphertext, tag: cipher.getAuthTag() };
  }

  open(sealed: Sealed, context: string): string {
    const key = this.keys.get(sealed.keyId);
    if (!key) throw new Error(`no key "${sealed.keyId}" in UIM_SECRETS_KEY`);
    const decipher = createDecipheriv(ALGORITHM, key, sealed.iv);
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(sealed.tag);
    return Buffer.concat([decipher.update(sealed.ciphertext), decipher.final()]).toString('utf8');
  }
}
