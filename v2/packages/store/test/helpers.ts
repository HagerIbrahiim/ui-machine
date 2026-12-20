import { randomBytes } from 'node:crypto';
import { afterAll } from 'vitest';
import { connect, migrate, type Sql } from '@uim/store';

export const hasDb = !!process.env.UIM_TEST_DB_URL;

/** A fresh, migrated database for one test file, dropped at the end. */
export async function freshDb(): Promise<Sql> {
  const admin = connect(process.env.UIM_TEST_DB_URL!, { max: 1 });
  const name = `t_${randomBytes(6).toString('hex')}`;
  await admin.unsafe(`CREATE DATABASE ${name}`);
  const url = new URL(process.env.UIM_TEST_DB_URL!);
  url.pathname = `/${name}`;
  const sql = connect(url.toString());
  await migrate(sql);
  afterAll(async () => {
    await sql.end();
    await admin.unsafe(`DROP DATABASE ${name} WITH (FORCE)`);
    await admin.end();
  });
  return sql;
}
