#!/usr/bin/env -S npx tsx
/**
 * The setup script's Figma sign-in: `docker compose exec -T worker node --import tsx apps/worker/src/figma-setup.ts`.
 * The running worker opens the box; this only asks for it and says what happens, one line each:
 *   CONNECTED        someone's Figma is connected already, so there is nothing to do (not with --again)
 *   SCREEN <url>     where to sign in
 *   DONE <key>       signed in. Whoever opens /connect-figma/setup?key=<key> on the website gets the login
 *   FAILED <why>
 */
import {
  cancelFigmaSetup,
  connect,
  databaseUrl,
  figmaIsConnected,
  figmaSetup,
  startFigmaSetup,
  type Sql,
} from '@uim/store';

/** The box is up in a few seconds. Longer means the worker is not running. */
const SILENT_MS = 60_000;

async function signIn(sql: Sql): Promise<string> {
  const { space, key } = await startFigmaSetup(sql);
  // Closing the setup script gives the sign-in up.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.once(signal, () => void cancelFigmaSetup(sql, space).finally(() => process.exit(1)));
  const began = Date.now();
  let shown = false;
  for (;;) {
    const login = await figmaSetup(sql, space);
    if (!login) return 'FAILED Another sign-in replaced this one.';
    if (login.state === 'signed-in') return `DONE ${key}`;
    if (login.state === 'failed') return `FAILED ${login.error}`;
    if (login.state === 'waiting' && login.screen && !shown) {
      shown = true;
      console.log(`SCREEN ${login.screen}`);
    }
    if (login.state === 'starting' && Date.now() - began > SILENT_MS) {
      await cancelFigmaSetup(sql, space);
      return 'FAILED The machine does not answer.';
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const sql = connect(databaseUrl(), { max: 1 });
try {
  const again = process.argv.includes('--again');
  console.log(!again && (await figmaIsConnected(sql)) ? 'CONNECTED' : await signIn(sql));
} catch (e) {
  console.log(`FAILED ${(e as Error).message}`);
} finally {
  await sql.end();
}
