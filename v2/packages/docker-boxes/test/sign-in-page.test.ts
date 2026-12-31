import { expect, it } from 'vitest';
// The page is plain JavaScript, served by the Figma box as it is.
// @ts-expect-error no types
import { COVER, viewFor } from '../../../images/figma/screen/view.js';

const walk = (...states: Array<string | null>) =>
  states.reduce<string[]>((seen, s) => [...seen, viewFor(s, seen.at(-1) ?? 'opening')], []);

it('takes a person through a sign-in, and calls it done when the box is removed after saving', () => {
  expect(
    walk('opening Figma', 'LOGIN NEEDED: sign in', 'LOGIN NEEDED: signing in', 'saving the login', null),
  ).toEqual(['opening', 'sign-in', 'signing-in', 'saving', 'done']);
});

it('asks to try again after a link that did not work, and covers nothing then', () => {
  expect(walk('LOGIN NEEDED: signing in', 'LOGIN NEEDED: try again')).toEqual(['signing-in', 'again']);
  expect(COVER.again).toBeNull();
});

it('does not call a cancelled sign-in done, and ignores the file while it is written', () => {
  expect(walk('LOGIN NEEDED: sign in', '', null)).toEqual(['sign-in', 'sign-in', 'gone']);
});
