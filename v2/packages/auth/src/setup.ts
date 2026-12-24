import { bitbucketProvider, githubProvider } from '@uim/providers';
import { secretSetting } from '@uim/store';
import type { Providers } from './access.ts';

/**
 * GitHub, only when its app's client id and secret are set. Bitbucket always: people can log in with their own
 * token, and also on Bitbucket's page when the client id and secret of an app are set. The website logs people
 * in; the worker only refreshes tokens (the callback URL is then never used).
 */
export function providersFromEnv(publicUrl: URL): Providers {
  const providers: Providers = {};
  const callback = (id: string) => new URL(`/auth/${id}/callback`, publicUrl).toString();
  const gh = { id: process.env.GITHUB_CLIENT_ID, secret: secretSetting('GITHUB_CLIENT_SECRET') };
  if (gh.id && gh.secret) {
    providers.github = githubProvider({
      clientId: gh.id,
      clientSecret: gh.secret,
      redirectUri: callback('github'),
      appSlug: process.env.GITHUB_APP_SLUG || undefined,
    });
  }
  const bb = { id: process.env.BITBUCKET_CLIENT_ID, secret: secretSetting('BITBUCKET_CLIENT_SECRET') };
  providers.bitbucket = bitbucketProvider({
    app:
      bb.id && bb.secret
        ? { clientId: bb.id, clientSecret: bb.secret, redirectUri: callback('bitbucket') }
        : undefined,
  });
  return providers;
}
