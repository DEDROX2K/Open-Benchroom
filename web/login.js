// The sign-in page: the poster and one button. Shown instead of the app whenever there is no Google token.
import { h } from './ui.js';
import * as auth from './auth.js';

// The sign-in page is drawn artwork (signin-art.svg) with the real button laid over its place in the drawing
// (signin-button.svg, cut from the same file), so the type and spacing are exactly as designed.
const poster = (appName, button = null) => h('div.signin',
  h('img.signin-art', { src: 'signin-art.svg', width: 405, height: 348, alt: `${appName}. Open source forever. Your files stay in a hidden folder in your own Google Drive.` }),
  button);
const signInButton = () => h('button.signin-btn', { type: 'button', 'aria-label': 'Continue with Google' }, h('img', { src: 'signin-button.svg', alt: '' }));

export function renderLogin(root, { appName = 'Open Benchroom', notice = '' } = {}) {
  const desktop = auth.isDesktop();
  const msg = h('p.login-msg', { role: 'status' }, notice || (auth.askingForDrive() ? auth.DRIVE_NOTICE : desktop ? 'Sign in with Google. This opens your browser.' : ''));
  const btn = signInButton();
  const cancel = h('button.btn.ghost', { hidden: true }, 'Cancel');
  let abort = null;
  cancel.addEventListener('click', () => abort?.abort());
  btn.addEventListener('click', async () => {
    btn.disabled = true; msg.textContent = '';
    try {
      if (desktop) { abort = new AbortController(); cancel.hidden = false; msg.textContent = 'Finish signing in in your browser, then come back here.'; await auth.signInViaBrowser({ signal: abort.signal }); }
      else await auth.signIn();
      location.reload();
    } catch (e) {
      btn.disabled = false; cancel.hidden = true; msg.textContent = e.code === 'popup_closed' || e.code === 'cancelled' || /cancel/i.test(e.message) ? '' : e.message;
    }
  });
  root.replaceChildren(h('main.login', poster(appName, btn), cancel, msg));
  btn.focus();
}

// The page the desktop app opens in the user's browser: sign in with Google, pass the token to the app, done.
export function renderHandoff(root, nonce, { appName = 'Open Benchroom' } = {}) {
  const msg = h('p.login-msg', { role: 'status' }, 'This signs in the desktop app on this computer.');
  const btn = signInButton();
  btn.addEventListener('click', async () => {
    btn.disabled = true; msg.textContent = '';
    try {
      await auth.signIn();
      await auth.handOff(nonce);
      root.replaceChildren(h('main.login', poster(appName), h('p.login-msg', { role: 'status' }, `You’re signed in. Go back to ${appName}; you can close this tab.`)));
    } catch (e) { btn.disabled = false; msg.textContent = /cancel/i.test(e.message) ? '' : e.message; }
  });
  root.replaceChildren(h('main.login', poster(appName, btn), msg));
  btn.focus();
}
