import { ProviderAuthError, type ProviderId, type RepoProvider, type Tokens } from '@uim/providers';
import type { KeyRing, Sql } from '@uim/store';

export interface LinkedAccount {
  provider: ProviderId;
  username: string;
  avatarUrl: string | null;
}

/** Why a login or a link was refused. The message is shown to the user as is. */
export class LoginRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LoginRefused';
  }
}

const context = (provider: ProviderId, providerUserId: string) => `uim-account:${provider}:${providerUserId}`;

/**
 * The end of every login. `currentUserId` is the logged-in user when this is "connect another
 * account", or null for a plain login. Accounts are linked only this way, never by matching emails.
 */
export async function completeLogin(
  sql: Sql,
  keys: KeyRing,
  provider: RepoProvider,
  tokens: Tokens,
  currentUserId: number | null,
): Promise<{ userId: number; created: boolean; linked: boolean }> {
  const who = await provider.user(tokens.accessToken);
  const sealed = keys.seal(
    JSON.stringify({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken ?? null }),
    context(provider.id, who.id),
  );
  const values = {
    username: who.username,
    avatar: who.avatarUrl,
    keyId: sealed.keyId,
    iv: sealed.iv,
    ciphertext: sealed.ciphertext,
    tag: sealed.tag,
    expires: tokens.expiresAt ?? null,
  };

  return sql.begin(async (tx) => {
    const [existing] = await tx<Array<{ userId: number }>>`
      SELECT user_id::int AS "userId" FROM accounts
      WHERE provider = ${provider.id} AND provider_user_id = ${who.id} FOR UPDATE`;

    if (existing) {
      if (currentUserId !== null && currentUserId !== existing.userId) {
        throw new LoginRefused(
          `This ${provider.label} account (${who.username}) is already connected to another UI Machine user.`,
        );
      }
      await tx`
        UPDATE accounts SET username = ${values.username}, avatar_url = ${values.avatar}, key_id = ${values.keyId},
          iv = ${values.iv}, ciphertext = ${values.ciphertext}, tag = ${values.tag},
          access_expires_at = ${values.expires}, updated_at = now()
        WHERE provider = ${provider.id} AND provider_user_id = ${who.id}`;
      return { userId: existing.userId, created: false, linked: false };
    }

    let userId = currentUserId;
    let created = false;
    if (userId === null) {
      const [u] = await tx<
        Array<{ id: number }>
      >`INSERT INTO users (name) VALUES (${who.name}) RETURNING id::int`;
      userId = u!.id;
      created = true;
    } else {
      const [other] = await tx<Array<{ username: string }>>`
        SELECT username FROM accounts WHERE user_id = ${userId} AND provider = ${provider.id}`;
      if (other) {
        throw new LoginRefused(
          `You already connected another ${provider.label} account (${other.username}). Disconnect it first.`,
        );
      }
    }
    await tx`
      INSERT INTO accounts (user_id, provider, provider_user_id, username, avatar_url, key_id, iv, ciphertext, tag, access_expires_at)
      VALUES (${userId}, ${provider.id}, ${who.id}, ${values.username}, ${values.avatar}, ${values.keyId}, ${values.iv},
              ${values.ciphertext}, ${values.tag}, ${values.expires})`;
    return { userId, created, linked: !created };
  });
}

/** Logs in, or connects an account, with a token the person made at the provider and pasted here. */
export async function loginWithPersonalToken(
  sql: Sql,
  keys: KeyRing,
  provider: RepoProvider,
  pasted: string,
  currentUserId: number | null,
): Promise<{ userId: number; created: boolean; linked: boolean }> {
  const { label, personalToken } = provider;
  if (!personalToken) throw new LoginRefused(`${label} is not connected with a token here.`);
  const token = pasted.trim();
  if (!/^[\w.=+/-]{20,1000}$/.test(token))
    throw new LoginRefused(`That is not a ${label} token. Copy the whole token and paste it again.`);
  const missing = await personalToken.missingScopes(token).catch((e: unknown) => {
    if (!(e instanceof ProviderAuthError)) throw e;
    throw new LoginRefused(
      `${label} refused this token. Check that it is whole, not expired, and made "with scopes" for ${label}.`,
    );
  });
  if (missing.length > 0)
    throw new LoginRefused(
      `This token may not do enough. Make a new one and also tick: ${missing.join(', ')}.`,
    );
  // It cannot be refreshed. When it ends, the provider refuses it and the pages ask to connect again.
  return completeLogin(sql, keys, provider, { accessToken: token }, currentUserId);
}

export async function linkedAccounts(sql: Sql, userId: number): Promise<LinkedAccount[]> {
  return sql<LinkedAccount[]>`
    SELECT provider, username, avatar_url AS "avatarUrl" FROM accounts WHERE user_id = ${userId} ORDER BY provider`;
}

/** A user must keep at least one account, or they could never log in again. */
export async function disconnect(sql: Sql, userId: number, provider: ProviderId): Promise<void> {
  await sql.begin(async (tx) => {
    const [row] = await tx<
      Array<{ n: number }>
    >`SELECT count(*)::int AS n FROM accounts WHERE user_id = ${userId}`;
    const n = row?.n ?? 0;
    if (n <= 1) throw new LoginRefused('This is your only connected account, so it cannot be disconnected.');
    await tx`DELETE FROM accounts WHERE user_id = ${userId} AND provider = ${provider}`;
  });
}

/**
 * The user's token for a provider, refreshed when it would expire within `minValidMs` (default 5 minutes; a
 * job asks for its whole run). null when the user has no account there. A refused refresh marks the saved
 * login expired, so the page can ask to connect again. When the provider does not answer, nothing changes and
 * ProviderUnavailableError goes to the caller.
 *
 * The refresh runs with the account row locked: the website and the workers may need the same token at the
 * same moment, and GitHub refresh tokens work only once.
 */
export async function providerToken(
  sql: Sql,
  keys: KeyRing,
  userId: number,
  provider: RepoProvider,
  minValidMs = 5 * 60 * 1000,
): Promise<string | null> {
  const read = (q: Sql, lock: boolean) => q<
    Array<{
      providerUserId: string;
      keyId: string;
      iv: Buffer;
      ciphertext: Buffer;
      tag: Buffer;
      expiresAt: Date | null;
    }>
  >`
    SELECT provider_user_id AS "providerUserId", key_id AS "keyId", iv, ciphertext, tag, access_expires_at AS "expiresAt"
    FROM accounts WHERE user_id = ${userId} AND provider = ${provider.id} ${lock ? q`FOR UPDATE` : q``}`;
  const validLongEnough = (expiresAt: Date | null) =>
    !expiresAt || expiresAt.getTime() > Date.now() + minValidMs;
  const open = (row: {
    providerUserId: string;
    keyId: string;
    iv: Buffer;
    ciphertext: Buffer;
    tag: Buffer;
  }) =>
    JSON.parse(keys.open(row, context(provider.id, row.providerUserId))) as {
      accessToken: string;
      refreshToken: string | null;
    };

  const [first] = await read(sql, false);
  if (!first) return null;
  if (validLongEnough(first.expiresAt)) return open(first).accessToken;

  let refused = false;
  const token = await sql.begin(async (tx) => {
    const [row] = await read(tx as unknown as Sql, true);
    if (!row) return null;
    const saved = open(row);
    if (validLongEnough(row.expiresAt)) return saved.accessToken; // refreshed meanwhile by someone else
    // No app here (any more): an old OAuth login ends when its token does.
    if (!saved.refreshToken || !provider.oauth) {
      refused = true;
      return null;
    }
    let fresh: Tokens;
    try {
      fresh = await provider.oauth.refresh(saved.refreshToken);
    } catch (e) {
      if (!(e instanceof ProviderAuthError)) throw e;
      await tx`UPDATE accounts SET access_expires_at = now() WHERE user_id = ${userId} AND provider = ${provider.id}`;
      refused = true;
      return null;
    }
    const s = keys.seal(
      JSON.stringify({
        accessToken: fresh.accessToken,
        refreshToken: fresh.refreshToken ?? saved.refreshToken,
      }),
      context(provider.id, row.providerUserId),
    );
    await tx`
      UPDATE accounts SET key_id = ${s.keyId}, iv = ${s.iv}, ciphertext = ${s.ciphertext}, tag = ${s.tag},
        access_expires_at = ${fresh.expiresAt ?? null}, updated_at = now()
      WHERE user_id = ${userId} AND provider = ${provider.id}`;
    return fresh.accessToken;
  });
  if (refused) throw new ProviderAuthError(provider.id);
  return token;
}
