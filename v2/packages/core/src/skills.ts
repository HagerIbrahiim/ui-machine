import { readdir, readFile, realpath } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { StopError } from './errors.ts';

/** Where a repo keeps the skills its team wrote for Claude. */
export const SKILLS_DIR = '.claude/skills';
/** Longer texts do not fit safely in one command line. Skills over it are named, and Claude loads them itself. */
export const MAX_SKILLS_CHARS = 60_000;

export interface ProjectSkill {
  /** The folder name: what Claude Code calls the skill. */
  name: string;
  text: string;
}

export interface ProjectSkills {
  /** Put in Claude's instructions in full. */
  included: ProjectSkill[];
  /** Must be used, but too long to include. */
  mustLoad: string[];
  /** Every other skill of the repo: Claude decides. */
  others: string[];
}

/**
 * The repo's own skills, found by what they say about themselves, never by a name known here.
 * A skill is needed when its name or description is about the stack (`topic`), or when the project names it in
 * `.ui-machine/config.yaml`. A repo with no skills is fine.
 */
export async function findProjectSkills(
  repoDir: string,
  topic: RegExp | undefined,
  named: readonly string[] = [],
  maxChars = MAX_SKILLS_CHARS,
): Promise<ProjectSkills> {
  const all = await readSkills(repoDir);
  const missing = named.filter((n) => !all.some((s) => s.name === n));
  if (missing.length > 0)
    throw new StopError(
      `.ui-machine/config.yaml names skills that are not in ${SKILLS_DIR}: ${missing.join(', ')}.`,
    );

  const found: ProjectSkills = { included: [], mustLoad: [], others: [] };
  let room = maxChars;
  // The skills the project names come first, so they get the room.
  for (const s of [...all].sort((a, b) => Number(named.includes(b.name)) - Number(named.includes(a.name)))) {
    if (!named.includes(s.name) && !topic?.test(`${s.name}\n${frontmatter(s.text)}`)) found.others.push(s.name);
    else if (s.text.length > room) found.mustLoad.push(s.name);
    else {
      room -= s.text.length;
      found.included.push(s);
    }
  }
  return found;
}

async function readSkills(repoDir: string): Promise<ProjectSkill[]> {
  const root = await realpath(repoDir);
  const dir = join(root, SKILLS_DIR);
  const names = (await readdir(dir).catch(() => [])).sort();
  const skills: ProjectSkill[] = [];
  for (const name of names) {
    const file = await realpath(join(dir, name, 'SKILL.md')).catch(() => null);
    // A link that leads out of the repo could show Claude files of the machine itself.
    if (file?.startsWith(root + sep)) skills.push({ name, text: (await readFile(file, 'utf8')).trim() });
  }
  return skills;
}

/** The name and description at the top of a skill. Its body can mention any subject in passing. */
function frontmatter(text: string): string {
  return /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
}

/** The part of Claude's instructions about the repo's skills. Empty when the repo has none. */
export function skillsPrompt(s: ProjectSkills): string {
  const parts: string[] = [];
  if (s.mustLoad.length > 0)
    parts.push(`Load these with the Skill tool before you plan, they apply to this task: ${s.mustLoad.join(', ')}.`);
  if (s.others.length > 0)
    parts.push(
      `The repo also has these skills: ${s.others.join(', ')}. Load each one that fits this task with the Skill tool, ` +
        'which gives you all of it; never read only the first lines of its file. Note in the plan which ones you ' +
        'loaded and why.',
    );
  for (const k of s.included)
    parts.push(
      `<project-skill name="${k.name}">\n${k.text}\n</project-skill>\n` +
        `Files it points to are in ${SKILLS_DIR}/${k.name}/. Read the ones about parts this screen has.`,
    );
  if (parts.length === 0) return '';
  return `\n# The team's skills (${SKILLS_DIR})\nThese are project rules. A name in them that the code no longer has is out of date: use what the code uses and say so.\n\n${parts.join('\n\n')}\n`;
}
