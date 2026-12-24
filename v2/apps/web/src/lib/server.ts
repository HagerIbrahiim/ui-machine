import 'server-only';
import { Access, providersFromEnv, type Providers } from '@uim/auth';
import { KeyRing, SecretStore, connect, databaseUrl, secretsKeySetting, type Sql } from '@uim/store';

/** Everything the server needs, made once (see `kept`). */
interface Machine {
  sql: Sql;
  keys: KeyRing;
  store: SecretStore;
  providers: Providers;
  access: Access;
  publicUrl: URL;
}

/**
 * The built website holds this code twice: for pages and for route handlers. Each keeps its own machine there,
 * because an error thrown by the other copy fails every `instanceof`. Development keeps one across hot reloads,
 * or each reload would open new database connections.
 */
const kept: { uimMachine?: Machine } = process.env.NODE_ENV === 'production' ? {} : (globalThis as object);

export function machine(): Machine {
  if (kept.uimMachine) return kept.uimMachine;
  const publicUrl = new URL(process.env.UIM_PUBLIC_URL ?? 'http://localhost:3000');
  const sql = connect(databaseUrl(), { max: 10 });
  const keys = new KeyRing(secretsKeySetting());
  const providers = providersFromEnv(publicUrl);
  kept.uimMachine = {
    sql,
    keys,
    store: new SecretStore(sql, keys),
    providers,
    access: new Access(sql, keys, providers),
    publicUrl,
  };
  return kept.uimMachine;
}
