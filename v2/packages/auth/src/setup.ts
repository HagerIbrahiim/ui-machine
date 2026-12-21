import { bitbucketProvider, githubProvider } from '@uim/providers';
import { secretSetting } from '@uim/store';
import type { Providers } from './access.ts';

/**
 * GitHub and Bitbucket from the environment, each only when its client id and secret are set. The website
 * logs people in with them; the worker only refreshes tokens (the callback URL is then never used).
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
  if (bb.id && bb.secret) {
    providers.bitbucket = bitbucketProvider({
      clientId: bb.id,
      clientSecret: bb.secret,
      redirectUri: callback('bitbucket'),
    });
  }
  return providers;
}
