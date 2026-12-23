import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { StopError } from './errors.ts';

/** `.ui-machine/config.yaml`. Every field is optional: a repo with nothing added must work. */
export const ProjectConfigSchema = z
  .object({
    stack: z.string().min(1).optional(),
    defaultModule: z.string().min(1).optional(),
    testTask: z.string().min(1).optional(),
    theme: z.string().min(1).optional(),
    locale: z.string().min(2).optional(),
    forbidden: z.array(z.string().min(1)).optional(),
    /** Skills in .claude/skills Claude must always get, by folder name. */
    skills: z.array(z.string().min(1)).optional(),
    /** Text that must not be in new code, and what the team uses instead. Checked after every render. */
    avoid: z.array(z.object({ text: z.string().min(2), use: z.string().min(1) }).strict()).optional(),
  })
  .strict();

export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;

export interface ProjectSettings {
  config: ProjectConfig;
  rules: string | null;
  designMap: string | null;
}

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

/** Missing files are fine. An invalid config stops the job with the exact problem. */
export async function loadProjectSettings(repoDir: string): Promise<ProjectSettings> {
  const dir = join(repoDir, '.ui-machine');
  const raw = await readOptional(join(dir, 'config.yaml'));
  let config: ProjectConfig = {};
  if (raw !== null) {
    let data: unknown;
    try {
      data = parse(raw) ?? {};
    } catch (e) {
      throw new StopError(`.ui-machine/config.yaml is not valid YAML: ${(e as Error).message}`);
    }
    const parsed = ProjectConfigSchema.safeParse(data);
    if (!parsed.success) {
      const problems = parsed.error.issues.map((i) => `${i.path.join('.') || '(top)'}: ${i.message}`);
      throw new StopError(`.ui-machine/config.yaml is invalid: ${problems.join('; ')}`);
    }
    config = parsed.data;
  }
  return {
    config,
    rules: await readOptional(join(dir, 'rules.md')),
    designMap: await readOptional(join(dir, 'design-map.md')),
  };
}
