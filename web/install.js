// Installing the web app on a phone or computer: registers the service worker and offers an "Install app" button.
// Chrome and Edge give us a prompt to show; iPhone and iPad have none, so there we explain "Share, then Add to Home Screen".
let deferred = null;
const listeners = new Set();
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** 'ready' (we can prompt), 'ios' (show the steps), or '' (nothing to offer: installed already, or the browser can't) */
export const installMode = () => (isInstalled() || window.benchroomWindow ? '' : deferred ? 'ready' : isIos() ? 'ios' : '');
export const onInstallChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export async function promptInstall() {
  if (!deferred) return false;
  const p = deferred; deferred = null; p.prompt();
  const r = await p.userChoice.catch(() => null);
  listeners.forEach(f => f()); return r?.outcome === 'accepted';
}
export function setupInstall() {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; listeners.forEach(f => f()); });
  addEventListener('appinstalled', () => { deferred = null; listeners.forEach(f => f()); });
  // the worker only runs on a secure address (the hosted site); the desktop app and plain http skip it
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.benchroomWindow) navigator.serviceWorker.register('sw.js').catch(() => {});
}
