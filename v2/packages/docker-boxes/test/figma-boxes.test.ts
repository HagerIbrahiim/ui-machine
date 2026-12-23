import { expect, it } from 'vitest';
import { figmaFile, screenPassword, screenUrl } from '../src/figma-boxes.ts';

it('makes a new 8 letter password each time (VNC takes no more)', () => {
  const made = new Set(Array.from({ length: 50 }, screenPassword));
  expect(made.size).toBe(50);
  for (const p of made) expect(p).toMatch(/^[A-Za-z2-9]{8}$/);
});

it('keeps the password out of requests, and the website cookie away from the box', () => {
  const u = new URL(screenUrl('4100', 'abc'));
  expect(u.hash).toBe('#password=abc');
  expect(u.search).not.toContain('abc');
  expect(u.hostname).toBe('127.0.0.1');
});

it('opens the file, not the frame the link points to', () => {
  expect(figmaFile('https://www.figma.com/design/K1/My-App?node-id=1-2&t=x#3')).toBe(
    'https://www.figma.com/design/K1/My-App',
  );
});
