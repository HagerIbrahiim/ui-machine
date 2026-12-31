import RFB from './core/rfb.js';
import { COVER, viewFor } from './view.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// After the #, so it is never sent in a request.
const password = new URLSearchParams(location.hash.slice(1)).get('password') ?? '';

let view = 'opening';
let rfb = null;

function connect() {
  rfb = new RFB($('screen'), `ws://${location.host}/websockify`, { credentials: { password } });
  rfb.scaleViewport = true;
  rfb.addEventListener('disconnect', () => (rfb = null));
}

async function boxState() {
  try {
    const res = await fetch('state', { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    return res.ok ? (await res.text()).trim() : '';
  } catch {
    return null;
  }
}

function show() {
  const cover = COVER[view];
  $('cover').hidden = !cover;
  if (cover) [$('title').textContent, $('text').textContent] = cover;
  $('steps').classList.toggle('bad', view === 'again');
  if (view === 'again')
    $('steps').textContent =
      'That did not work. Press Log in with browser again, then Open the desktop app, once.';
}

let silent = 0;
while (view !== 'done' && view !== 'gone') {
  const state = await boxState();
  // One lost answer says nothing yet.
  silent = state === null ? silent + 1 : 0;
  if (state !== null || silent >= 3) view = viewFor(state, view);
  show();
  if (!rfb && state !== null && view !== 'saving') connect();
  await sleep(700);
}
