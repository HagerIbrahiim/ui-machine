import type { ProjectSecrets, SecretsBox } from '@uim/core';
import type { KeyRing } from './crypto.ts';
import type { Sql } from './db.ts';
import { findProject } from './projects.ts';

export type SecretKind = 'secret' | 'plain';

export interface SecretInfo {
  name: string;
  kind: SecretKind;
  updatedBy: string;
  updatedAt: Date;
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const context = (projectId: number, name: string) => `uim-secret:${projectId}:${name}`;

/**
 * Write-only store of a project's build values. There is no method that returns a value to a person:
 * only `forBuild` decrypts, and only the worker calls it, to start the build box.
 */
export class SecretStore {
  constructor(
    private readonly sql: Sql,
    private readonly keys: KeyRing,
  ) {}

  async set(projectId: number, name: string, value: string, kind: SecretKind, by: string): Promise<void> {
    if (!NAME.test(name))
      throw new Error(`"${name}" is not a valid name (letters, digits, _; not starting with a digit)`);
    if (!value) throw new Error('the value is empty');
    const s = this.keys.seal(value, context(projectId, name));
    await this.sql.begin(async (tx) => {
      await tx`
        INSERT INTO project_secrets (project_id, name, kind, key_id, iv, ciphertext, tag, updated_by)
        VALUES (${projectId}, ${name}, ${kind}, ${s.keyId}, ${s.iv}, ${s.ciphertext}, ${s.tag}, ${by})
        ON CONFLICT (project_id, name) DO UPDATE SET
          kind = EXCLUDED.kind, key_id = EXCLUDED.key_id, iv = EXCLUDED.iv, ciphertext = EXCLUDED.ciphertext,
          tag = EXCLUDED.tag, updated_by = EXCLUDED.updated_by, updated_at = now()`;
      await tx`INSERT INTO secret_history (project_id, name, action, kind, by_user) VALUES (${projectId}, ${name}, 'set', ${kind}, ${by})`;
    });
  }

  async delete(projectId: number, name: string, by: string): Promise<boolean> {
    return this.sql.begin(async (tx) => {
      const gone = await tx`DELETE FROM project_secrets WHERE project_id = ${projectId} AND name = ${name}`;
      if (gone.count === 0) return false;
      await tx`INSERT INTO secret_history (project_id, name, action, by_user) VALUES (${projectId}, ${name}, 'delete', ${by})`;
      return true;
    });
  }

  /** Names, kinds, who and when. Never values. */
  async list(projectId: number): Promise<SecretInfo[]> {
    return this.sql<SecretInfo[]>`
      SELECT name, kind, updated_by AS "updatedBy", updated_at AS "updatedAt"
      FROM project_secrets WHERE project_id = ${projectId} ORDER BY name`;
  }

  async history(
    projectId: number,
  ): Promise<Array<{ name: string; action: string; kind: string | null; by: string; at: Date }>> {
    return this.sql`
      SELECT name, action, kind, by_user AS by, at FROM secret_history WHERE project_id = ${projectId} ORDER BY id`;
  }

  /** For the build box only. */
  async forBuild(projectId: number): Promise<ProjectSecrets> {
    const rows = await this.sql<
      Array<{ name: string; kind: SecretKind; key_id: string; iv: Buffer; ciphertext: Buffer; tag: Buffer }>
    >`
      SELECT name, kind, key_id, iv, ciphertext, tag FROM project_secrets WHERE project_id = ${projectId} ORDER BY name`;
    const env: Record<string, string> = {};
    for (const r of rows) {
      env[r.name] = this.keys.open(
        { keyId: r.key_id, iv: r.iv, ciphertext: r.ciphertext, tag: r.tag },
        context(projectId, r.name),
      );
    }
    return { env, masked: rows.filter((r) => r.kind === 'secret').map((r) => r.name) };
  }
}

/** The core's SecretsBox, backed by the encrypted store. A project with no values builds with none. */
export class StoreSecretsBox implements SecretsBox {
  constructor(
    private readonly sql: Sql,
    private readonly store: SecretStore,
    private readonly provider: string,
  ) {}

  async forProject(repo: string): Promise<ProjectSecrets> {
    const project = await findProject(this.sql, this.provider, repo);
    return project ? this.store.forBuild(project.id) : { env: {}, masked: [] };
  }
}
