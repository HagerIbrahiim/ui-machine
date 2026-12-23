import { describe, expect, it } from 'vitest';
import { readClaudeCode } from '../src/lib/claude-code';

describe('readClaudeCode', () => {
  const code = 'AbCdEf12345_-x#A9DVQpDbQXNxoKvLRTEP';

  it('forgives spaces and line breaks from pasting', () => {
    expect(readClaudeCode(`  ${code}\r\n`)).toBe(code);
    expect(readClaudeCode(`${code.slice(0, 12)}\n${code.slice(12)}`)).toBe(code);
  });

  it('refuses what is not a code', () => {
    for (const bad of ['', 'short', 'https://claude.ai/oauth/authorize?x', `${code};ls`, `${code}\u0003`])
      expect(readClaudeCode(bad)).toBeNull();
  });
});
