import 'server-only';
import { Access, type Providers } from '@uim/auth';
import { bitbucketProvider, githubProvider } from '@uim/providers';
import {
  KeyRing,
  SecretStore,
  connect,
  databaseUrl,
  secretSetting,
  secretsKeySetting,
  type Sql,
} from '@uim/store';

/** Everything the server needs, made once per process (and kept across hot reloads in development). */
interface Machine {
  sql: Sql;
  keys: KeyRing;
  store: SecretStore;
  providers: Providers;
  access: Access;
  publicUrl: URL;
}

const g = globalThis as unknown as { uimMachine?: Machine };

export function machine(): Machine {
  if (g.uimMachine) return g.uimMachine;
  const publicUrl = new URL(process.env.UIM_PUBLIC_URL ?? 'http://localhost:3000');
  const sql = connect(databaseUrl(), { max: 10 });
  const keys = new KeyRing(secretsKeySetting());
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
  g.uimMachine = {
    sql,
    keys,
    store: new SecretStore(sql, keys),
    providers,
    access: new Access(sql, keys, providers),
    publicUrl,
  };
  return g.uimMachine;
}
