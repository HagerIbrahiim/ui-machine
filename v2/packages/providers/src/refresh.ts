import { OAuth2RequestError, UnexpectedErrorResponseBodyError, UnexpectedResponseError } from 'arctic';
import { ANSWER_MS, ProviderAuthError, ProviderUnavailableError, type ProviderId } from './types.ts';

/** True when the provider itself said no. Anything else (offline, 5xx, too slow) says nothing about the login. */
function isRefusal(e: unknown): boolean {
  if (e instanceof OAuth2RequestError) return true;
  return (
    (e instanceof UnexpectedResponseError || e instanceof UnexpectedErrorResponseBodyError) &&
    (e.status === 400 || e.status === 401)
  );
}

/**
 * Runs a token refresh of the login library, which has no time limit and its own error types.
 * Refused → ProviderAuthError; no usable answer → ProviderUnavailableError.
 */
export async function refreshOrExplain<T>(provider: ProviderId, refresh: () => Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${ANSWER_MS / 1000} s`)), ANSWER_MS);
  });
  try {
    return await Promise.race([refresh(), tooSlow]);
  } catch (e) {
    const reason = (e as Error).message;
    if (!isRefusal(e)) throw new ProviderUnavailableError(provider, reason, { cause: e });
    // The page only says "connect again"; the log keeps why (for example a wrong client secret).
    console.warn(`${provider} refused to refresh a login: ${reason}`);
    throw new ProviderAuthError(provider);
  } finally {
    clearTimeout(timer);
  }
}
