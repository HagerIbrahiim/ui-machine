import 'server-only';
import { Access, providersFromEnv, type Providers } from '@uim/auth';
import { KeyRing, SecretStore, connect, databaseUrl, secretsKeySetting, type Sql } from '@uim/store';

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
  const providers = providersFromEnv(publicUrl);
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
