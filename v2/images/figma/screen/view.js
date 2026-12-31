/**
 * What the sign-in page shows. `state` is the box's own word for what it does (start.sh), or null when the box
 * does not answer. `last` is the view before. The box is removed right after the login is saved, so a box that
 * goes away then means it worked.
 */
export function viewFor(state, last) {
  if (last === 'done') return 'done';
  if (state === null) return last === 'saving' ? 'done' : last === 'opening' ? 'opening' : 'gone';
  if (state === 'SIGNED IN') return 'done';
  if (state === 'saving the login') return 'saving';
  if (state === 'LOGIN NEEDED: signing in') return 'signing-in';
  if (state === 'LOGIN NEEDED: try again') return 'again';
  if (state.startsWith('LOGIN')) return 'sign-in';
  // The file is empty for a moment while it is written.
  return state ? 'opening' : last;
}

/** What covers the screen: title and text. Null: the person needs the screen now. */
export const COVER = {
  opening: ['Opening Figma…', 'This takes about 30 seconds.'],
  'sign-in': null,
  again: null,
  'signing-in': ['Signing you in…', 'This takes about 10 seconds. You have nothing to press.'],
  saving: ['✓ Signed in', 'Saving your login. Leave this page open for about 15 seconds.'],
  done: ['✓ Done', 'Your Figma is saved. Close this page and go on in UI Machine.'],
  gone: ['This sign-in is over', 'Close this page. To try again, press Connect next to Figma in UI Machine.'],
};
