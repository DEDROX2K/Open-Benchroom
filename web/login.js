// The sign-in page: app name and one button. Shown instead of the app whenever there is no Google token.
import { h } from './ui.js';
import * as auth from './auth.js';
import { mountAscii } from './ascii-logo.js';
import { isPhone } from './device.js';

// the moving ASCII logo above the sign-in text
const art = () => h('div.login-art', mountAscii({ cols: isPhone() ? 56 : 92 }));

const G = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';

// The poster: centred mono lines, one struck through, a stamp.
const poster = (appName, line, note = '') => h('div.poster',
  h('div.poster-name', appName.replace('Open ', '') + '’', String(new Date().getFullYear()).slice(2)),
  h('div.poster-line', line),
  note ? h('div.poster-note', note) : null);

export function renderLogin(root, { appName = 'Open Benchroom', notice = '' } = {}) {
  const desktop = auth.isDesktop();
  const msg = h('p.login-msg', { role: 'status' }, notice);
  const btn = h('button.btn.primary.login-btn', { html: `${G}<span>Continue with Google</span>` });
  const cancel = h('button.btn.ghost', { hidden: true }, 'Cancel');
  let abort = null;
  cancel.addEventListener('click', () => abort?.abort());
  btn.addEventListener('click', async () => {
    btn.disabled = true; msg.textContent = '';
    try {
      if (desktop) { abort = new AbortController(); cancel.hidden = false; msg.style.color = 'var(--ink-2)'; msg.textContent = 'Finish signing in in your browser, then come back here.'; await auth.signInViaBrowser({ signal: abort.signal }); }
      else await auth.signIn();
      location.reload();
    } catch (e) {
      btn.disabled = false; cancel.hidden = true; msg.style.color = '';
      msg.textContent = e.code === 'popup_closed' || e.code === 'cancelled' || /cancel/i.test(e.message) ? '' : e.message;
    }
  });
  root.replaceChildren(h('main.login', art(), poster(appName, desktop ? 'Sign in with Google. This opens your browser' : isPhone() ? 'Pages and tasks in one place' : 'Boards, pages and tasks in one place', 'Your files stay in a hidden folder in your own Google Drive'), btn, cancel, msg));
  btn.focus();
}

// The page the desktop app opens in the user's browser: sign in with Google, pass the token to the app, done.
export function renderHandoff(root, nonce, { appName = 'Open Benchroom' } = {}) {
  const msg = h('p.login-msg', { role: 'status' });
  const btn = h('button.btn.primary.login-btn', { html: `${G}<span>Continue with Google</span>` });
  btn.addEventListener('click', async () => {
    btn.disabled = true; msg.textContent = '';
    try {
      await auth.signIn();
      await auth.handOff(nonce);
      root.replaceChildren(h('main.login', poster(appName, `You’re signed in. Go back to ${appName}; you can close this tab.`)));
    } catch (e) { btn.disabled = false; msg.textContent = /cancel/i.test(e.message) ? '' : e.message; }
  });
  root.replaceChildren(h('main.login', art(), poster(appName, 'This signs in the desktop app on this computer.'), btn, msg));
  btn.focus();
}
