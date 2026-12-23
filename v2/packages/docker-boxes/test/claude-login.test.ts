import { describe, expect, it } from 'vitest';
import { loginFailure, loginLink, loginStatus } from '../src/claude-login.ts';

// Real output of Claude Code 2.1.353.
const START = "Opening browser to sign in…\nIf the browser didn't open, visit:\n";
const LINK = 'https://claude.ai/oauth/authorize?z-Xb9lt0M9nha6iJB4SkO5';

describe('claude auth login', () => {
  it('gives the link only once it is complete', () => {
    expect(loginLink(START)).toBeNull();
    expect(loginLink(`${START}${LINK.slice(0, 40)}`)).toBeNull();
    expect(loginLink(`${START}${LINK}\nPaste code here if prompted > `)).toBe(LINK);
  });

  it("never gives a link to a site that is not Anthropic's", () => {
    expect(loginLink('https://claude.ai.example.com/oauth\n')).toBeNull();
    expect(loginLink('http://claude.ai/oauth\n')).toBeNull();
  });

  it("shows Claude Code's own reason", () => {
    expect(loginFailure(`${START}Paste code here > Couldn't log in: That code wasn't accepted.\n`)).toBe(
      "That code wasn't accepted.",
    );
    expect(loginFailure('')).toContain('Press Connect');
  });

  it('reads the status', () => {
    expect(loginStatus('{"loggedIn":true,"loginExpiresAt":"2027-01-21T06:46:18.678Z"}')).toEqual({
      expiresAt: new Date('2027-01-21T06:46:18.678Z'),
    });
    expect(loginStatus('{"loggedIn":true}')).toEqual({ expiresAt: null });
    expect(loginStatus('{"loggedIn":false}')).toBeNull();
    expect(loginStatus('boom')).toBeNull();
  });
});
