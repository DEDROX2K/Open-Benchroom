import { ICONS } from './icons.js';
// Light and dark (user, 2026-12-26). Light is the app's own look, as written in the stylesheets. Dark is made from
// those same stylesheets while the app runs: every grey, white and near-black swaps its lightness (the ground becomes
// #161619, what sits on top #25252A, the blocks #313138: the website's dark), colours stay themselves, pale tints become
// deep ones. The rules are changed where they are, so the cascade is exactly as before and new CSS follows by itself.

const KEY = 'benchroom.theme';   // 'light' | 'dark'; nothing kept: follow the computer
const system = matchMedia('(prefers-color-scheme: dark)');
export const chosen = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const theme = () => chosen() || (system.matches ? 'dark' : 'light');

// ---------- one colour ----------
// lightness in the light -> lightness in the dark, for greys
const CURVE = [[0, 1], [.09, .93], [.43, .66], [.55, .56], [.70, .42], [.78, .30], [.85, .21], [.905, .17], [.933, .09], [.975, .135], [1, .155]];
const along = l => { let i = 1; while (CURVE[i][0] < l) i++; const [a, x] = CURVE[i - 1], [b, y] = CURVE[i]; return x + (y - x) * (l - a) / (b - a || 1); };
const hsl = (h, s, l, a) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${(l * 100).toFixed(1)}% / ${a})`;

function parts(c) {
  let r, g, b, a = 1;
  if (c[0] === '#') {
    let x = c.slice(1);
    if (x.length < 6) x = [...x].map(d => d + d).join('');
    [r, g, b] = [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16));
    if (x.length === 8) a = parseInt(x.slice(6), 16) / 255;
  } else if (c === 'white') r = g = b = 255;
  else if (c === 'black') r = g = b = 0;
  else {
    const n = c.match(/[\d.]+%?/g) || [];
    [r, g, b] = n.slice(0, 3).map(parseFloat);
    if (n[3] !== undefined) a = n[3].endsWith('%') ? parseFloat(n[3]) / 100 : parseFloat(n[3]);
  }
  const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, l = (max + min) / 2, d = max - min;
  const h = !d ? 0 : 60 * (max === r / 255 ? ((g - b) / 255 / d + 6) % 6 : max === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4);
  return { h, s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l, d, a };
}
const grey = p => p.d < .11;
const vivid = p => p.d >= .24 && p.l > .25 && p.l < .8;

/** The dark twin of a colour. `text`: it is ink. `onColour`: it sits on a vivid fill, so ink stays as it was. */
export function darken(c, { text = false, onColour = false } = {}) {
  const p = parts(c);
  if (Number.isNaN(p.l)) return c;
  if (onColour && text) return c;
  if (p.a === .5 && p.l === 0) return c;                       // the veil behind anything on top: black at half, in both themes
  if (grey(p)) { const l = along(p.l); return hsl(240, l > .6 ? .06 : .08, l, p.a); }
  if (p.l > .8) return hsl(p.h, p.s * .45, .19, p.a);           // a pale tint
  if (text && p.l < .35) return hsl(p.h, p.s * .8, .72, p.a);   // deep coloured ink
  return c;
}

// ---------- stylesheets ----------
const COLOUR = /url\((?:"[^"]*"|'[^']*'|[^)]*)\)|#[0-9a-f]{3,8}\b|rgba?\([^()]*\)|(?<![\w-])(?:white|black)(?![\w-])/gi;
const PAINTED = /^(--|color$|background|border|outline|fill$|stroke|caret-color|accent-color|column-rule|text-decoration|scrollbar-color|color-scheme)/;
const kept = new Map();   // style -> the light text, to go back

// split on ; outside brackets and quotes (data: pictures have their own)
function declarations(text) {
  const out = []; let depth = 0, quote = '', from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === quote && text[i - 1] !== '\\') quote = ''; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ';' && !depth) { out.push(text.slice(from, i)); from = i + 1; }
  }
  out.push(text.slice(from));
  return out.map(d => d.trim()).filter(Boolean);
}
function darkRule(style) {
  if (kept.has(style)) return;
  const list = declarations(style.cssText).map(d => { const at = d.indexOf(':'); return [d.slice(0, at).trim(), d.slice(at + 1).trim()]; });
  const onColour = list.some(([k, v]) => /^background(-color)?$/.test(k) && (v.match(COLOUR) || []).some(c => !c.startsWith('url') && vivid(parts(c))));
  let changed = false;
  const next = list.map(([k, v]) => {
    if (!PAINTED.test(k)) return `${k}: ${v}`;
    // ink, including the tokens for ink on a pale fill (which turns deep)
    const text = /^(color|fill|stroke|caret-color|text-decoration|--.*on-.*container)/.test(k);
    const value = k === 'color-scheme' ? v.replace(/light/g, 'dark') : v.replace(COLOUR, c => (c.startsWith('url') ? c : darken(c, { text, onColour })));
    changed ||= value !== v;
    return `${k}: ${value}`;
  });
  if (!changed) return;
  kept.set(style, style.cssText);
  style.cssText = next.join('; ');
}
function walk(rules) {
  for (const rule of rules) {
    if (rule.styleSheet) { try { walk(rule.styleSheet.cssRules); } catch { /* another site's sheet */ } }
    if (rule.media?.mediaText?.includes('print')) continue;   // printing stays white
    if (rule.style) darkRule(rule.style);
    if (rule.cssRules) walk(rule.cssRules);
  }
}
const sheets = new Set();   // sheets that belong to shadow roots
/** A stylesheet the page can't see by itself (a shadow root's) joins the theme. */
export function themeSheet(sheet) { sheets.add(sheet); if (theme() === 'dark') walk(sheet.cssRules); return sheet; }

function paintAll() {
  for (const s of [...document.styleSheets, ...sheets]) {
    if (s.ownerNode?.dataset.themeOwn !== undefined) continue;   // it writes its own dark (color-panel.js)
    try { walk(s.cssRules); } catch { /* fonts from another site */ }
  }
}
function unpaint() {
  for (const [style, text] of kept) style.cssText = text;
  kept.clear();
}

let watching = null;
function apply() {
  const dark = theme() === 'dark', root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  if (dark) {
    paintAll();
    // stylesheets that arrive later (modules, lazy views, their own <style>)
    watching ||= new MutationObserver(found => {
      for (const n of found.flatMap(m => [...m.addedNodes])) {
        if (n.nodeName === 'LINK' && n.rel === 'stylesheet') n.addEventListener('load', () => theme() === 'dark' && paintAll(), { once: true });
        else if (n.nodeName === 'STYLE' || n.parentNode?.nodeName === 'STYLE') paintAll();
      }
    });
    watching.observe(document.documentElement, { childList: true, subtree: true });
  } else { watching?.disconnect(); watching = null; unpaint(); }
  // first.js held the ground dark until now; if stylesheets are still coming, it holds until they are in
  const drop = () => document.getElementById('first-ground')?.remove();
  if (!dark || document.readyState === 'complete') drop(); else addEventListener('load', drop, { once: true });
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#161619' : '#EDEDEF');
  dispatchEvent(new CustomEvent('benchroom:theme', { detail: theme() }));
}

export function setTheme(next) {
  try { if (next) localStorage.setItem(KEY, next); else localStorage.removeItem(KEY); } catch { /* private window */ }
  apply();
}
export function installTheme() {
  // drawings in dark ink are drawn in light ink in the dark; this rule names no colour, so the theme leaves it alone
  const art = document.createElement('style');
  art.textContent = 'html[data-theme="dark"] :is(.cmb-figure img, .ci-figure, .tc-figure, .ms-organ, .lg-art, .si-art, .ls-figure img, .brand-mark, .wordmark img, img[src$=".svg"]) { filter: invert(.92) hue-rotate(180deg); } html[data-theme="dark"] .cmb-eye { filter: brightness(.92); } html[data-theme="dark"] .ci-spot { mix-blend-mode: normal; }'; // the last: eyelids turned down to the figure's off-white
  document.head.append(art);
  apply();
  addEventListener('load', () => theme() === 'dark' && paintAll());
  system.addEventListener('change', () => !chosen() && apply());
  addEventListener('storage', e => e.key === KEY && apply());
}

/** The switch in the top bar. */
export function themeButton() {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'icon-btn theme-btn';
  const show = () => {
    const dark = theme() === 'dark', label = dark ? 'Light mode' : 'Dark mode';
    const name = dark ? 'theme-light' : 'theme-dark';
    b.innerHTML = ICONS[name].replace('<svg', `<svg class="ic px14" data-i="${name}"`);
    b.title = label; b.setAttribute('aria-label', label);
  };
  b.addEventListener('click', () => { setTheme(theme() === 'dark' ? 'light' : 'dark'); });
  addEventListener('benchroom:theme', show);
  show();
  return b;
}
