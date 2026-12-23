import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findProjectSkills, skillsPrompt } from '@uim/core';
import { tempDir } from './helpers.ts';

const TOPIC = /fake-ui/i;

function repo(skills: Record<string, string>): string {
  const dir = tempDir('uim-skills-');
  for (const [name, text] of Object.entries(skills)) {
    mkdirSync(join(dir, '.claude', 'skills', name), { recursive: true });
    writeFileSync(join(dir, '.claude', 'skills', name, 'SKILL.md'), text);
  }
  return dir;
}
const skill = (description: string, body = 'body') => `---\nname: x\ndescription: >\n  ${description}\n---\n${body}`;

describe('findProjectSkills', () => {
  it("finds the stack's skill by its description, whatever its name is", async () => {
    const last = 'the last rule';
    const dir = repo({
      'house-rules': skill('How we write Fake-UI screens', `${'line\n'.repeat(400)}${last}`),
      network: skill('API calls', 'mentions fake-ui in passing'),
    });
    const s = await findProjectSkills(dir, TOPIC);
    expect(s.included.map((k) => k.name)).toEqual(['house-rules']);
    expect(s.others).toEqual(['network']);
    // The whole text, to its last line.
    expect(skillsPrompt(s)).toContain(last);
    expect(skillsPrompt(s)).toContain('network');
  });

  it('adds the skills the project names, and stops on a name that does not exist', async () => {
    const dir = repo({ network: skill('API calls') });
    expect((await findProjectSkills(dir, TOPIC, ['network'])).included.map((k) => k.name)).toEqual(['network']);
    await expect(findProjectSkills(dir, TOPIC, ['typo'])).rejects.toThrow(/typo/);
  });

  it('names a skill that is too long instead of cutting it', async () => {
    const s = await findProjectSkills(repo({ big: skill('fake-ui', 'x'.repeat(500)) }), TOPIC, [], 100);
    expect(s).toEqual({ included: [], mustLoad: ['big'], others: [] });
    expect(skillsPrompt(s)).toMatch(/Skill tool.*big/s);
  });

  it('says nothing for a repo without skills', async () => {
    const s = await findProjectSkills(tempDir('uim-none-'), TOPIC);
    expect(s).toEqual({ included: [], mustLoad: [], others: [] });
    expect(skillsPrompt(s)).toBe('');
  });

  it('ignores a skill that links to a folder outside the repo', async () => {
    const dir = repo({});
    const outside = tempDir('uim-outside-');
    writeFileSync(join(outside, 'SKILL.md'), skill('fake-ui', 'machine secret'));
    mkdirSync(join(dir, '.claude', 'skills'), { recursive: true });
    symlinkSync(outside, join(dir, '.claude', 'skills', 'evil'), 'junction');
    expect((await findProjectSkills(dir, TOPIC)).included).toEqual([]);
  });
});
